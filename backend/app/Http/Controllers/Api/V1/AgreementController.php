<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Support\AgreementDates;
use App\Support\ContentFieldRules;
use App\Support\DocumentCategories;
use App\Support\NoticeSchedule;
use App\Services\AgreementService;
use App\Services\UserActingContextService;
use App\Support\MediaUrl;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AgreementController extends Controller
{
    public function __construct(private readonly AgreementService $agreements) {}

    public function options(Request $request): JsonResponse
    {
        $communityId = $this->communityId($request);

        $resident = $request->filled('resident') ? $request->string('resident')->trim()->toString() : '';
        $unit = $request->filled('unit') ? $request->string('unit')->trim()->toString() : '';
        $search = $request->filled('search') ? $request->string('search')->trim()->toString() : '';
        $split = $resident !== '' || $unit !== '';

        return response()->json($this->agreements->options(
            $communityId,
            $split ? ($resident !== '' ? $resident : null) : ($search !== '' ? $search : null),
            $split ? ($unit !== '' ? $unit : null) : ($search !== '' ? $search : null),
            $split,
        ));
    }

    public function index(Request $request): JsonResponse
    {
        $communityId = $this->communityId($request);
        $perPage = min(50, max(1, (int) $request->input('per_page', 20)));
        $query = DB::table('community_documents')
            ->where('community_id', $communityId)
            ->where('kind', 'agreement')
            ->whereNull('deleted_at');

        $overviewQuery = clone $query;
        $this->applyAgreementCategory($overviewQuery, $request);
        $overview = $this->agreementCounts($overviewQuery);

        $this->applyAgreementSearch($query, $request);
        $this->applyAgreementCategory($query, $request);
        $counts = $this->agreementCounts(clone $query);

        $status = (string) $request->input('status', 'all');
        if ($status === 'overdue') {
            $this->applyOverdue($query);
        } elseif ($status === 'expired') {
            $this->applyExpired($query);
        } elseif ($status === 'signed') {
            $this->applySigned($query);
        } elseif ($status !== '' && $status !== 'all') {
            $query->where('publication_status', $status);
        }

        $sort = in_array($request->input('sort'), ['title', 'due_at', 'updated_at', 'published_at'], true)
            ? $request->input('sort')
            : 'updated_at';
        $direction = $request->input('direction') === 'asc' ? 'asc' : 'desc';
        $page = $query->orderBy($sort, $direction)->paginate($perPage);
        $documentIds = collect($page->items())->map(fn ($doc) => (int) $doc->id)->all();
        $audienceLabels = $this->agreements->audienceLabels($documentIds);
        $data = collect($page->items())->map(function ($doc) use ($request, $audienceLabels) {
            $id = (int) $doc->id;

            return array_merge($this->summary($doc, $request), [
                'audience_label' => $audienceLabels[$id] ?? '',
            ]);
        })->values();

        return response()->json([
            'data' => $data,
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                'counts' => $counts,
                'overview' => $overview,
                'notice' => $page->total() === 0
                    ? $this->agreementSearchNotice($request, $communityId)
                    : null,
                'timezone' => NoticeSchedule::communityTimezone($communityId),
            ],
        ]);
    }

    private function applyAgreementSearch($query, Request $request): void
    {
        $search = trim((string) $request->input('search', ''));
        if ($search !== '') {
            $like = '%'.$search.'%';
            $query->where(function ($inner) use ($like) {
                $inner->where('title', 'like', $like)
                    ->orWhere('description', 'like', $like)
                    ->orWhere('category', 'like', $like);
                $this->whereAgreementMatchesResident($inner, $like, true);
                $this->whereAgreementMatchesUnit($inner, $like, true);
            });
        }
        $resident = trim((string) $request->input('resident', ''));
        if ($resident !== '') {
            $like = '%'.$resident.'%';
            $query->where(function ($inner) use ($like) {
                $this->whereAgreementMatchesResident($inner, $like, false);
                // A unit number typed in the name field still finds that resident's agreements.
                $this->whereAgreementMatchesUnit($inner, $like, true);
            });
        }
        $unit = trim((string) $request->input('unit', ''));
        if ($unit !== '') {
            $like = '%'.$unit.'%';
            $query->where(function ($inner) use ($like) {
                $this->whereAgreementMatchesUnit($inner, $like, false);
            });
        }
        if ($request->filled('due_from')) {
            $query->whereDate('due_at', '>=', $request->input('due_from'));
        }
        if ($request->filled('due_to')) {
            $query->whereDate('due_at', '<=', $request->input('due_to'));
        }
    }

    /**
     * @param  \Illuminate\Database\Query\Builder  $query
     */
    private function whereAgreementMatchesResident($query, string $like, bool $asOr): void
    {
        $constraint = function ($sub) use ($like) {
            $sub->selectRaw('1')
                ->from('community_document_assignments as a')
                ->join('users as u', 'u.id', '=', 'a.user_id')
                ->leftJoin('profiles as p', 'p.user_id', '=', 'u.id')
                ->whereColumn('a.document_id', 'community_documents.id')
                ->where(function ($match) use ($like) {
                    $match->where('u.name', 'like', $like)
                        ->orWhere('u.email', 'like', $like)
                        ->orWhere('p.display_name', 'like', $like);
                    if (Schema::hasColumn('profiles', 'first_name')) {
                        $match->orWhere('p.first_name', 'like', $like)
                            ->orWhere('p.last_name', 'like', $like)
                            ->orWhereRaw("CONCAT_WS(' ', p.first_name, p.last_name) LIKE ?", [$like]);
                    }
                });
        };
        if ($asOr) {
            $query->orWhereExists($constraint);

            return;
        }
        $query->whereExists($constraint);
    }

    /**
     * Unit numbers usually live on the resident (unit_residents or profile), not on the agreement row.
     *
     * @param  \Illuminate\Database\Query\Builder  $query
     */
    private function whereAgreementMatchesUnit($query, string $like, bool $asOr): void
    {
        $compact = '%'.preg_replace('/[^a-z0-9]/i', '', $like).'%';
        $constraint = function ($sub) use ($like, $compact) {
            $sub->selectRaw('1')
                ->from('community_document_assignments as a')
                ->whereColumn('a.document_id', 'community_documents.id')
                ->where(function ($match) use ($like, $compact) {
                    $match->where('a.unit_label', 'like', $like);
                    if ($compact !== '%%') {
                        $match->orWhereRaw(
                            "REPLACE(REPLACE(LOWER(COALESCE(a.unit_label, '')), '-', ''), ' ', '') LIKE ?",
                            [strtolower($compact)],
                        );
                    }
                    $match->orWhereExists(function ($unit) use ($like, $compact) {
                        $unit->selectRaw('1')
                            ->from('units as un')
                            ->whereColumn('un.id', 'a.unit_id')
                            ->where(function ($number) use ($like, $compact) {
                                $this->whereUnitNumberLike($number, 'un.unit_number', $like, $compact);
                            });
                    });
                    $match->orWhereExists(function ($live) use ($like, $compact) {
                        $live->selectRaw('1')
                            ->from('unit_residents as ur')
                            ->join('units as un', 'un.id', '=', 'ur.unit_id')
                            ->whereColumn('ur.user_id', 'a.user_id')
                            ->whereColumn('ur.community_id', 'community_documents.community_id')
                            ->where('ur.status', 'active')
                            ->whereNull('ur.left_at')
                            ->where(function ($number) use ($like, $compact) {
                                $this->whereUnitNumberLike($number, 'un.unit_number', $like, $compact);
                            });
                    });
                    $match->orWhereExists(function ($profile) use ($like, $compact) {
                        $profile->selectRaw('1')
                            ->from('profiles as p')
                            ->whereColumn('p.user_id', 'a.user_id')
                            ->where(function ($number) use ($like, $compact) {
                                $this->whereUnitNumberLike($number, 'p.unit_number', $like, $compact);
                            });
                    });
                });
        };
        if ($asOr) {
            $query->orWhereExists($constraint);

            return;
        }
        $query->whereExists($constraint);
    }

    /**
     * @param  \Illuminate\Database\Query\Builder  $query
     */
    private function whereUnitNumberLike($query, string $column, string $like, string $compact): void
    {
        $query->where($column, 'like', $like);
        if ($compact === '%%') {
            return;
        }
        $query->orWhereRaw(
            "REPLACE(REPLACE(LOWER(COALESCE({$column}, '')), '-', ''), ' ', '') LIKE ?",
            [strtolower($compact)],
        );
    }

    private function agreementSearchNotice(Request $request, int $communityId): ?string
    {
        $resident = trim((string) $request->input('resident', ''));
        $unit = trim((string) $request->input('unit', ''));
        if ($resident === '' && $unit === '') {
            return null;
        }

        $unitHit = $this->communityUnitMatch($communityId, $unit !== '' ? $unit : $resident);
        if ($unitHit) {
            $who = $unitHit['residents'] !== [] ? implode(', ', $unitHit['residents']) : null;
            if ($unit !== '' && $resident !== '' && strcasecmp($unit, $unitHit['unit_number']) !== 0) {
                $other = $this->communityUnitMatch($communityId, $resident);

                return $other
                    ? "{$unit} is not a unit here. {$other['unit_number']} belongs to ".implode(', ', $other['residents'] ?: ['a resident']).'.'
                    : "{$unit} is not a unit in this community.";
            }

            return $who
                ? "Unit {$unitHit['unit_number']} belongs to {$who}, but no agreement is assigned to them yet."
                : "Unit {$unitHit['unit_number']} is in this community, but no resident on an agreement is linked to it.";
        }

        if ($resident !== '' && str_contains($resident, '@')) {
            return "No agreement is assigned to {$resident}.";
        }
        if ($resident !== '') {
            return "No resident or unit matches “{$resident}” in this community.";
        }

        return "No unit matches “{$unit}” in this community.";
    }

    /**
     * @return array{unit_number: string, residents: list<string>}|null
     */
    private function communityUnitMatch(int $communityId, string $term): ?array
    {
        $term = trim($term);
        if ($term === '') {
            return null;
        }
        $like = '%'.$term.'%';
        $compact = '%'.strtolower((string) preg_replace('/[^a-z0-9]/i', '', $term)).'%';
        $unit = DB::table('units')
            ->where('community_id', $communityId)
            ->where('status', 'active')
            ->where(function ($query) use ($like, $compact) {
                $query->where('unit_number', 'like', $like);
                if ($compact !== '%%') {
                    $query->orWhereRaw(
                        "REPLACE(REPLACE(LOWER(unit_number), '-', ''), ' ', '') LIKE ?",
                        [$compact],
                    );
                }
            })
            ->orderBy('unit_number')
            ->first(['id', 'unit_number']);
        if (! $unit) {
            return null;
        }

        $residents = DB::table('unit_residents as ur')
            ->join('users as u', 'u.id', '=', 'ur.user_id')
            ->where('ur.unit_id', $unit->id)
            ->where('ur.community_id', $communityId)
            ->where('ur.status', 'active')
            ->whereNull('ur.left_at')
            ->orderBy('u.name')
            ->limit(3)
            ->pluck('u.name')
            ->filter(static fn ($name) => is_string($name) && trim($name) !== '')
            ->map(static fn ($name) => trim($name))
            ->values()
            ->all();

        return [
            'unit_number' => (string) $unit->unit_number,
            'residents' => $residents,
        ];
    }

    private function applyAgreementCategory($query, Request $request): void
    {
        if (! $request->filled('category')) {
            return;
        }
        $category = trim((string) $request->input('category'));
        if ($category === '' || strcasecmp($category, 'all') === 0) {
            return;
        }
        if (DocumentCategories::isOther($category)) {
            $presets = array_map(static fn (string $name) => mb_strtolower($name), DocumentCategories::PRESETS);
            $placeholders = implode(',', array_fill(0, count($presets), '?'));
            $query->whereRaw('LOWER(category) NOT IN ('.$placeholders.')', $presets);

            return;
        }
        $query->whereRaw('LOWER(category) = ?', [mb_strtolower($category)]);
    }

    private function applyOverdue($query): void
    {
        $query->where('publication_status', 'published')
            ->where(fn ($due) => $this->whereDeadlinePassed($due, 'due_at'))
            ->where(fn ($open) => $this->whereDeadlineOpen($open, 'expires_at'))
            ->where(fn ($open) => $this->whereHasUnsigned($open));
    }

    private function applyExpired($query): void
    {
        $query->whereIn('publication_status', ['published', 'archived'])
            ->where(fn ($expired) => $this->whereDeadlinePassed($expired, 'expires_at'));
    }

    private function whereDeadlinePassed($query, string $column): void
    {
        $today = now()->toDateString();
        $query->whereNotNull($column)
            ->where(function ($passed) use ($column, $today) {
                $passed->whereDate($column, '<', $today)
                    ->orWhere(function ($timed) use ($column, $today) {
                        $timed->whereDate($column, $today)
                            ->whereRaw('TIME('.$column.') <> ?', ['00:00:00'])
                            ->where($column, '<', now());
                    });
            });
    }

    private function whereDeadlineOpen($query, string $column): void
    {
        $today = now()->toDateString();
        $query->where(function ($open) use ($column, $today) {
            $open->whereNull($column)
                ->orWhereDate($column, '>', $today)
                ->orWhere(function ($todayOpen) use ($column, $today) {
                    $todayOpen->whereDate($column, $today)
                        ->where(function ($still) use ($column) {
                            $still->whereRaw('TIME('.$column.') = ?', ['00:00:00'])
                                ->orWhere($column, '>=', now());
                        });
                });
        });
    }

    /**
     * @return array{all: int, draft: int, published: int, archived: int, revoked: int, superseded: int, overdue: int, expired: int, pending: int, signed: int}
     */
    private function agreementCounts($query): array
    {
        return [
            'all' => (clone $query)->count(),
            'draft' => (clone $query)->where('publication_status', 'draft')->count(),
            'published' => (clone $query)->where('publication_status', 'published')->count(),
            'archived' => (clone $query)->where('publication_status', 'archived')->count(),
            'revoked' => (clone $query)->where('publication_status', 'revoked')->count(),
            'superseded' => (clone $query)->where('publication_status', 'superseded')->count(),
            'overdue' => (clone $query)->tap(fn ($overdue) => $this->applyOverdue($overdue))->count(),
            'expired' => (clone $query)->tap(fn ($expired) => $this->applyExpired($expired))->count(),
            'pending' => (clone $query)->tap(fn ($pending) => $this->applyPending($pending))->count(),
            'signed' => (clone $query)->tap(fn ($signed) => $this->applySigned($signed))->count(),
        ];
    }

    private function applyPending($query): void
    {
        $query->where('publication_status', 'published')
            ->where(fn ($open) => $this->whereDeadlineOpen($open, 'expires_at'))
            ->where(fn ($due) => $this->whereDeadlineOpen($due, 'due_at'))
            ->where(fn ($open) => $this->whereHasUnsigned($open));
    }

    private function applySigned($query): void
    {
        $query->where('publication_status', 'published')
            ->where(fn ($open) => $this->whereDeadlineOpen($open, 'expires_at'))
            ->whereExists(function ($sub) {
                $sub->selectRaw('1')
                    ->from('community_document_assignments')
                    ->whereColumn('community_document_assignments.document_id', 'community_documents.id')
                    ->where('status', 'signed');
            })
            ->whereNotExists(function ($sub) {
                $sub->selectRaw('1')
                    ->from('community_document_assignments')
                    ->whereColumn('community_document_assignments.document_id', 'community_documents.id')
                    ->whereIn('status', ['pending', 'viewed']);
            });
    }

    private function whereHasUnsigned($query): void
    {
        $query->whereExists(function ($sub) {
            $sub->selectRaw('1')
                ->from('community_document_assignments')
                ->whereColumn('community_document_assignments.document_id', 'community_documents.id')
                ->whereIn('status', ['pending', 'viewed']);
        });
    }

    public function store(Request $request): JsonResponse
    {
        $communityId = $this->communityId($request);
        $text = ContentFieldRules::rules();
        $data = $request->validate([
            'title' => $text['title'],
            'category' => 'required|string|max:100',
            'description' => $text['description'],
            'due_at' => 'nullable|date',
            'effective_at' => 'nullable|date',
            'expires_at' => 'nullable|date',
            'file' => 'required|file|max:10240',
        ], ContentFieldRules::messages());
        AgreementDates::assertSchedule($data, $communityId);
        $data = AgreementDates::normalize($data);
        $fileMeta = $this->agreements->storeFile($request->file('file'), $communityId);
        $this->ensureCategory($communityId, $data['category']);
        $id = $this->agreements->createDraft($communityId, (int) $request->user()->id, $data, $fileMeta);

        return response()->json([
            'data' => $this->summary($this->findInCommunity($id, $communityId), $request),
            'message' => 'Agreement draft saved.',
        ], 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $communityId = $this->communityId($request);
        $document = $this->findInCommunity($id, $communityId);
        abort_if(($document->kind ?? '') !== 'agreement', 404, 'Agreement not found.');
        $summary = $this->summary($document, $request);
        $summary['recipients'] = $this->agreements->recipients($id, $request);

        return response()->json(['data' => $summary]);
    }

    public function publish(Request $request, int $id): JsonResponse
    {
        $communityId = $this->communityId($request);
        $document = $this->findInCommunity($id, $communityId);
        $data = $request->validate([
            'scope' => 'required|in:all,residents,units',
            'user_ids' => 'required_if:scope,residents|array',
            'user_ids.*' => 'integer',
            'unit_ids' => 'required_if:scope,units|array',
            'unit_ids.*' => 'integer',
            'notify' => 'sometimes|boolean',
        ]);
        $result = $this->agreements->publish(
            $document,
            (int) $request->user()->id,
            $data['scope'],
            $data['user_ids'] ?? [],
            $data['unit_ids'] ?? [],
            (bool) ($data['notify'] ?? true),
        );

        return response()->json([
            'data' => $this->summary($result['document'], $request),
            'assigned' => $result['assigned'],
            'already_published' => $result['already_published'],
            'message' => $result['already_published']
                ? 'This agreement is already published.'
                : 'Agreement published.',
        ]);
    }

    public function remind(Request $request, int $id): JsonResponse
    {
        $document = $this->findInCommunity($id, $this->communityId($request));
        $data = $request->validate(['assignment_id' => 'nullable|integer']);
        $result = $this->agreements->remind($document, $data['assignment_id'] ?? null, (int) $request->user()->id);

        return response()->json([
            'message' => $result['sent'] === 1 ? 'Reminder sent.' : "Reminders sent: {$result['sent']}.",
            'sent' => $result['sent'],
            'skipped' => $result['skipped'],
        ]);
    }

    public function newVersion(Request $request, int $id): JsonResponse
    {
        $communityId = $this->communityId($request);
        $current = $this->findInCommunity($id, $communityId);
        abort_if(($current->kind ?? '') !== 'agreement', 404, 'Agreement not found.');
        abort_if($current->publication_status === 'draft', 422, 'Publish or delete the current draft before creating a new version.');
        $text = ContentFieldRules::rules(false);
        $data = $request->validate([
            'title' => $text['title'],
            'category' => 'sometimes|string|max:100',
            'description' => $text['description'],
            'due_at' => 'nullable|date',
            'effective_at' => 'nullable|date',
            'expires_at' => 'nullable|date',
            'file' => 'required|file|max:10240',
        ], ContentFieldRules::messages());
        $fileMeta = $this->agreements->storeFile($request->file('file'), $communityId);
        $fields = [
            'title' => $data['title'] ?? $current->title,
            'category' => $data['category'] ?? $current->category,
            'description' => $data['description'] ?? $current->description,
            'due_at' => $data['due_at'] ?? null,
            'effective_at' => $data['effective_at'] ?? null,
            'expires_at' => $data['expires_at'] ?? null,
            'version' => ((int) $current->version) + 1,
            'supersedes_id' => (int) $current->id,
        ];
        $this->ensureCategory($communityId, $fields['category']);
        $newId = $this->agreements->createDraft($communityId, (int) $request->user()->id, $fields, $fileMeta);

        return response()->json([
            'data' => $this->summary($this->findInCommunity($newId, $communityId), $request),
            'message' => 'New agreement version saved as a draft.',
        ], 201);
    }

    public function archive(Request $request, int $id): JsonResponse
    {
        $document = $this->findInCommunity($id, $this->communityId($request));

        return response()->json([
            'data' => $this->summary($this->agreements->archive($document, (int) $request->user()->id), $request),
            'message' => 'Agreement archived.',
        ]);
    }

    public function revoke(Request $request, int $id): JsonResponse
    {
        $document = $this->findInCommunity($id, $this->communityId($request));

        return response()->json([
            'data' => $this->summary($this->agreements->revoke($document, (int) $request->user()->id), $request),
            'message' => 'Agreement revoked. Signed copies are kept.',
        ]);
    }

    public function export(Request $request, int $id): StreamedResponse
    {
        $document = $this->findInCommunity($id, $this->communityId($request));
        $csv = $this->agreements->exportCsv($document, $request);

        return response()->streamDownload(function () use ($csv) {
            echo $csv;
        }, 'agreement-'.$id.'-signatures.csv', ['Content-Type' => 'text/csv']);
    }

    public function sign(Request $request, int $id): JsonResponse
    {
        $document = $this->residentDocument($request, $id);
        $data = $request->validate([
            'version' => 'required|integer',
            'assignment_id' => 'required|integer',
            'method' => 'required|in:draw,type',
            'consent' => 'accepted',
            'typed_name' => 'nullable|string|max:120',
            'strokes' => 'nullable|array',
            'placement' => 'nullable|array',
            'placement.page' => 'required_with:placement|integer|min:1|max:200',
            'placement.x' => 'required_with:placement|numeric|min:0|max:1',
            'placement.y' => 'required_with:placement|numeric|min:0|max:1',
            'placement.width' => 'required_with:placement|numeric|min:0.05|max:1',
            'placement.height' => 'required_with:placement|numeric|min:0.03|max:1',
        ]);
        $result = $this->agreements->sign($document, $request->user(), $data, $request);

        return response()->json([
            'data' => $result,
            'message' => $result['replayed'] ? 'This agreement was already signed.' : 'Agreement signed.',
        ], $result['replayed'] ? 200 : 201);
    }

    public function decline(Request $request, int $id): JsonResponse
    {
        $document = $this->residentDocument($request, $id);
        $data = $request->validate(['assignment_id' => 'required|integer']);
        $assignment = $this->agreements->decline($document, $request->user(), (int) $data['assignment_id']);

        return response()->json([
            'data' => ['assignment_id' => (int) $assignment->id, 'signature_status' => $assignment->status],
            'message' => 'Agreement declined.',
        ]);
    }

    public function signedLink(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $communityId = UserActingContextService::requireCurrentCommunityId($user);
        $document = DB::table('community_documents')->where('id', $id)->where('community_id', $communityId)->whereNull('deleted_at')->first();
        abort_if(! $document, 404, 'Document not found.');
        $assignmentId = (int) $request->input('assignment_id');
        $isAdmin = $this->isAdmin($user);
        $path = $this->agreements->ownedSignedPath($assignmentId, (int) $user->id, $isAdmin, $communityId);
        abort_if(! $path, 404, 'Signed agreement not found.');

        return response()->json([
            'url' => $this->agreements->temporaryFileUrl($assignmentId, $request),
            'expires_in' => 900,
        ]);
    }

    public function downloadSigned(Request $request, int $assignment): StreamedResponse
    {
        abort_unless(
            $this->agreements->validFileSignature($assignment, $request->query('expires'), $request->query('signature')),
            403,
            'This download link has expired.',
        );
        $row = DB::table('community_document_assignments')->where('id', $assignment)->where('status', 'signed')->first();
        abort_if(! $row || ! $row->signed_file_path, 404, 'Signed agreement not found.');
        $absolute = $this->agreements->absoluteSignedPath($row->signed_file_path);
        abort_unless(is_file($absolute), 404, 'Signed agreement not found.');
        $document = DB::table('community_documents')->where('id', $row->document_id)->first();
        $name = preg_replace('/[^A-Za-z0-9._-]+/', '-', (string) ($document->title ?? 'agreement')).'-signed.pdf';
        $disposition = $request->boolean('download') ? 'attachment' : 'inline';

        return response()->stream(function () use ($absolute) {
            $handle = fopen($absolute, 'rb');
            if ($handle) {
                fpassthru($handle);
                fclose($handle);
            }
        }, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => $disposition.'; filename="'.$name.'"',
            'Cache-Control' => 'private, max-age=60',
        ]);
    }

    private function summary(object $document, Request $request): array
    {
        $stats = ($document->kind ?? '') === 'agreement' ? $this->agreements->stats((int) $document->id) : null;
        $creator = DB::table('users')->where('id', $document->created_by)->value('name');
        $community = DB::table('communities')->where('id', $document->community_id)->value('name');

        return [
            'id' => (int) $document->id,
            'community_id' => (int) $document->community_id,
            'community_name' => $community,
            'title' => $document->title,
            'category' => $document->category,
            'description' => $document->description,
            'file_url' => MediaUrl::toPublic($document->file_path, $request),
            'file_name' => $document->file_name,
            'file_size' => (int) $document->file_size,
            'page_count' => $document->page_count ? (int) $document->page_count : null,
            'kind' => $document->kind,
            'publication_status' => $document->publication_status,
            'signature_required' => (bool) $document->signature_required,
            'due_at' => $document->due_at,
            'effective_at' => $document->effective_at,
            'expires_at' => $document->expires_at,
            'version' => (int) $document->version,
            'supersedes_id' => $document->supersedes_id ? (int) $document->supersedes_id : null,
            'published_at' => $document->published_at,
            'assignment_scope' => $document->assignment_scope,
            'created_by' => (int) $document->created_by,
            'created_by_name' => $creator,
            'created_at' => $document->created_at,
            'updated_at' => $document->updated_at,
            'stats' => $stats,
        ];
    }

    private function residentDocument(Request $request, int $id): object
    {
        $communityId = UserActingContextService::requireCurrentCommunityId($request->user());
        $document = DB::table('community_documents')
            ->where('id', $id)
            ->where('community_id', $communityId)
            ->whereNull('deleted_at')
            ->first();
        $signable = $document
            && (($document->kind ?? '') === 'agreement'
                || (($document->kind ?? 'document') === 'document' && (bool) ($document->signature_required ?? false)));
        abort_if(! $signable, 404, 'Agreement not found.');

        return $document;
    }

    private function findInCommunity(int $id, int $communityId): object
    {
        $document = DB::table('community_documents')
            ->where('id', $id)
            ->where('community_id', $communityId)
            ->whereNull('deleted_at')
            ->first();
        abort_if(! $document, 404, 'Agreement not found.');

        return $document;
    }

    private function communityId(Request $request): int
    {
        $user = $request->user();
        if (($user->role === 'admin' || $user->is_admin) && $request->filled('community_id')) {
            return (int) $request->community_id;
        }

        return UserActingContextService::requireCurrentCommunityId($user);
    }

    private function isAdmin($user): bool
    {
        return $user->role === 'community_admin' || $user->role === 'admin' || $user->is_admin;
    }

    private function ensureCategory(int $communityId, string $name): void
    {
        $name = trim($name);
        if ($name === '') {
            return;
        }
        $exists = DB::table('community_document_categories')
            ->where('community_id', $communityId)
            ->where('name', $name)
            ->exists();
        if ($exists) {
            return;
        }
        DB::table('community_document_categories')->insert([
            'community_id' => $communityId,
            'name' => $name,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
