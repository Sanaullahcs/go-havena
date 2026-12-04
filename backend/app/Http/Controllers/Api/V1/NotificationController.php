<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\AdminRoleService;
use App\Services\CommunityFeatureService;
use App\Services\NotificationCommunityScope;
use App\Support\CommunityFeatureCatalog;
use App\Support\NotificationModule;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class NotificationController extends Controller
{
    /** GET /notifications */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $base = DB::table('app_notifications')->where('user_id', $user->id);
        NotificationCommunityScope::apply($base, $user);
        $this->applyFeatureVisibility($base, $user);

        if ($request->boolean('property_only')) {
            $this->applyPropertyPortalScope($base);
        }

        $unread = (clone $base)->whereNull('read_at')->count();
        $unreadMessages = $this->unreadMessageNotificationCount($base);
        $totalAll = (clone $base)->count();

        $query = clone $base;

        if ($request->boolean('unread_only')) {
            $query->whereNull('read_at');
        }

        if ($request->filled('type')) {
            $type = $request->string('type')->toString();
            if ($type === 'message') {
                $this->applyMessageNotificationConstraint($query);
            } else {
                $query->where('type', $type);
            }
        }

        if ($request->filled('module')) {
            NotificationModule::applyFilter($query, $request->string('module')->toString());
        }

        $perPage = min(max((int) $request->get('per_page', 10), 1), 50);
        $page = max((int) $request->get('page', 1), 1);

        $paginator = $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage, ['*'], 'page', $page);

        $items = $this->enrichNoticeNotifications(collect($paginator->items()))
            ->map(function ($row) {
                foreach (['created_at', 'updated_at', 'read_at'] as $column) {
                    if (! isset($row->{$column}) || $row->{$column} === null || $row->{$column} === '') {
                        continue;
                    }
                    $row->{$column} = \Carbon\Carbon::parse($row->{$column})->utc()->toIso8601String();
                }

                return $row;
            });

        return response()->json([
            'data'   => $items->values(),
            'unread' => $unread,
            'unread_messages' => $unreadMessages,
            'meta'   => [
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
                'per_page'     => $paginator->perPage(),
                'current_page' => $paginator->currentPage(),
                'total_all'    => $totalAll,
                'warning'      => (clone $base)->where('type', 'warning')->count(),
                'message'      => $this->messageNotificationCount($base),
                'system'       => (clone $base)->where('type', 'system')->count(),
                ...NotificationModule::countAllModules($base),
            ],
        ]);
    }

    /** POST /notifications/{id}/read */
    public function markRead(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $query = DB::table('app_notifications')
            ->where('id', $id)
            ->where('user_id', $user->id);
        NotificationCommunityScope::apply($query, $user);
        $this->applyFeatureVisibility($query, $user);

        if (! $query->exists()) {
            return response()->json(['message' => 'Notification not found'], 404);
        }

        $query->update(['read_at' => now(), 'updated_at' => now()]);

        return response()->json(['success' => true]);
    }

    /** POST /notifications/read-all */
    public function markAllRead(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = DB::table('app_notifications')
            ->where('user_id', $user->id)
            ->whereNull('read_at');
        NotificationCommunityScope::apply($query, $user);
        $this->applyFeatureVisibility($query, $user);
        if ($request->boolean('property_only')) {
            $this->applyPropertyPortalScope($query);
        }
        $query->update(['read_at' => now()]);

        return response()->json(['success' => true]);
    }

    /**
     * Landlord web inbox: bills, occupancy, unit registration, and resident messages.
     * Community feed, notices, events, polls, and membership alerts stay on the mobile app.
     */
    private function applyPropertyPortalScope(Builder $query): void
    {
        $query->where(function (Builder $keep) {
            $keep->where('action_url', 'like', '%property-management%')
                ->orWhere('action_url', 'like', '%service-bill%')
                ->orWhere('action_url', 'like', '%/screens/my-units%')
                ->orWhere('action_url', 'like', '%/screens/messages%')
                ->orWhere('action_url', 'like', '%/admin/messages%')
                ->orWhere('type', 'message')
                ->orWhere('data->kind', 'like', 'service_bill_%')
                ->orWhere('data->kind', 'unit_registration_approved')
                ->orWhere('data->kind', 'message')
                ->orWhere('data->kind', 'new_message')
                ->orWhere('title', 'like', '%Service Bill%')
                ->orWhere('title', 'like', '%Payment%')
                ->orWhere('title', 'like', '%Unit registration%')
                ->orWhere('title', 'like', 'New Service%');
        });
    }

    /**
     * Chat alerts are stored as type "info" with data.kind = message.
     * The Messages filter and count include those rows and type = message.
     */
    private function applyMessageNotificationConstraint(Builder $query): void
    {
        $query->where(function (Builder $inner) {
            $inner->where('type', 'message')
                ->orWhere('data->kind', 'message')
                ->orWhere('data->kind', 'new_message')
                ->orWhere('action_url', 'like', '%/screens/messages/chat%')
                ->orWhere('action_url', 'like', '%/admin/messages%');
        });
    }

    private function messageNotificationCount(Builder $base): int
    {
        $query = clone $base;
        $this->applyMessageNotificationConstraint($query);

        return (int) $query->count();
    }

    /**
     * Unread alerts that already have a conversation unread count.
     * The inbox badge uses this so one message is not counted twice.
     */
    private function unreadMessageNotificationCount(Builder $base): int
    {
        return (clone $base)
            ->whereNull('read_at')
            ->where(function (Builder $query) {
                $query->where('data->kind', 'message')
                    ->orWhere('data->kind', 'new_message')
                    ->orWhere('action_url', 'like', '%/screens/messages/chat%');
            })
            ->count();
    }

    /**
     * Hide notifications whose feature is off for this user right now.
     * Rows stay stored, so turning the feature back on shows them again.
     */
    private function applyFeatureVisibility(Builder $query, mixed $user): void
    {
        if (AdminRoleService::isSystemAdmin($user)) {
            return;
        }

        $service = app(CommunityFeatureService::class);
        $flags = $service->flagsForCommunity($service->communityIdForUser($user));
        $disabled = array_keys(array_filter(
            $flags,
            static fn (bool $enabled): bool => ! $enabled,
        ));
        if ($disabled === []) {
            return;
        }

        $rows = (clone $query)->get(['id', 'title', 'body', 'action_url', 'data']);
        $noticeIds = [];
        foreach ($rows as $row) {
            $noticeId = CommunityFeatureCatalog::noticeIdFromActionUrl($row->action_url ?? null);
            if ($noticeId) {
                $noticeIds[] = $noticeId;
            }
        }

        $noticeCategories = $noticeIds === []
            ? []
            : DB::table('notices')->whereIn('id', array_values(array_unique($noticeIds)))->pluck('category', 'id')->all();

        $hiddenIds = [];
        foreach ($rows as $row) {
            $keys = CommunityFeatureCatalog::featureKeysForNotification(
                $row->action_url ?? null,
                $row->title ?? null,
                $row->body ?? null,
                $row->data ?? null,
                $noticeCategories,
            );
            if ($keys === []) {
                continue;
            }

            $allowed = false;
            foreach ($keys as $key) {
                if ($flags[$key] ?? true) {
                    $allowed = true;
                    break;
                }
            }

            if (! $allowed) {
                $hiddenIds[] = (int) $row->id;
            }
        }

        if ($hiddenIds !== []) {
            $query->whereNotIn('id', $hiddenIds);
        }
    }

    private function enrichNoticeNotifications(Collection $notifications): Collection
    {
        $noticeIds = $notifications
            ->map(fn ($row) => $this->extractNoticeId($row->action_url ?? null))
            ->filter()
            ->unique()
            ->values()
            ->all();

        if ($noticeIds === []) {
            return $notifications;
        }

        $notices = DB::table('notices')
            ->whereIn('id', $noticeIds)
            ->whereNull('deleted_at')
            ->get(['id', 'title', 'body', 'category', 'status'])
            ->keyBy('id');

        return $notifications->map(function ($row) use ($notices) {
            $noticeId = $this->extractNoticeId($row->action_url ?? null);
            if (! $noticeId) {
                return $row;
            }

            $notice = $notices->get($noticeId);
            if (! $notice) {
                return $row;
            }

            $row->notice_category = $notice->category ?? null;
            $row->notice_id = (int) $notice->id;

            // Only sync live notice content for standard notice broadcasts.
            // Custom alerts (e.g. event join/leave) keep their stored title/body.
            if (($notice->status ?? '') !== 'published') {
                return $row;
            }

            $expectedLabel = $this->noticeNotificationLabel($notice->category ?? 'general');
            if (($row->title ?? '') !== $expectedLabel) {
                return $row;
            }

            $row->title = $expectedLabel;
            $row->body  = $this->noticeNotificationSummary($notice);
            $row->type  = ($notice->category ?? '') === 'emergency' ? 'warning' : 'info';

            return $row;
        });
    }

    private function extractNoticeId(?string $actionUrl): ?int
    {
        if (! $actionUrl || ! preg_match('#/notices/(\d+)#', $actionUrl, $matches)) {
            return null;
        }

        return (int) $matches[1];
    }

    private function noticeNotificationLabel(string $category): string
    {
        return match ($category) {
            'event'     => 'New Event',
            'emergency' => 'New Alert',
            default     => 'New Notice',
        };
    }

    private function noticeNotificationSummary(object $notice): string
    {
        $summary = trim((string) ($notice->body ?: $notice->title));
        if ($summary === '') {
            $summary = (string) $notice->title;
        }

        return $summary;
    }
}
