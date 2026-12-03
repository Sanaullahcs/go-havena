<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Request;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class ActivityLogService
{
    /** @var array<string, string> */
    public const FIELD_LABELS = [
        'name' => 'Name',
        'email' => 'Email',
        'phone' => 'Phone',
        'role' => 'Role',
        'status' => 'Status',
        'account_status' => 'Status',
        'community_admin_status' => 'Admin Status',
        'display_name' => 'Display Name',
        'bio' => 'Bio',
        'unit_number' => 'Unit Number',
        'residence_type' => 'Residence Type',
        'region_id' => 'Region',
        'region' => 'Region',
        'community_id' => 'Community',
        'community' => 'Community',
        'community_assignment' => 'Community Assignment',
        'address' => 'Address',
        'description' => 'Description',
        'category' => 'Category',
        'hours' => 'Hours',
        'amenities' => 'Amenities',
        'image_url' => 'Image',
        'title' => 'Title',
        'vendor' => 'Vendor',
        'type' => 'Type',
        'discount_label' => 'Discount Label',
        'original_price' => 'Original Price',
        'discounted_price' => 'Discounted Price',
        'promo_code' => 'Promo Code',
        'location' => 'Location',
        'starts_at' => 'Start Date',
        'ends_at' => 'End Date',
        'business_id' => 'Business',
        'menu_image_url' => 'Menu Photo',
        'menu_items' => 'Menu Items',
        'is_featured' => 'Featured',
        'price' => 'Price',
        'condition' => 'Condition',
        'images' => 'Images',
        'body' => 'Body',
        'body_es' => 'Body (Spanish)',
        'body_ar' => 'Body (Arabic)',
        'name_es' => 'Name (Spanish)',
        'name_ar' => 'Name (Arabic)',
        'description_es' => 'Description (Spanish)',
        'description_ar' => 'Description (Arabic)',
        'capacity' => 'Capacity',
        'floor' => 'Floor',
        'start_time' => 'Opening Time',
        'end_time' => 'Closing Time',
        'weekends_available' => 'Weekends Available',
        'slot_duration_minutes' => 'Slot Duration',
        'icon_key' => 'Icon',
        'review_status' => 'Review Status',
        'rejection_reason' => 'Rejection Reason',
        'shared_billing_enabled' => 'Shared Billing',
        'shared_billing_amount' => 'Shared Billing Amount',
        'shared_billing_due_day' => 'Billing Due Day',
        'booking_fee' => 'Booking Fee',
        'event_date' => 'Event Date',
        'event_time' => 'Event Time',
        'event_time_end' => 'Event End Time',
        'event_capacity' => 'Event Capacity',
        'is_global' => 'Global',
        'is_pinned' => 'Pinned',
        'scheduled_at' => 'Scheduled At',
        'requires_rsvp' => 'Requires RSVP',
        'audience_type' => 'Audience',
        'severity' => 'Severity',
        'requires_acknowledgment' => 'Requires Acknowledgment',
        'area' => 'Area',
        'state' => 'State',
        'state_id' => 'State',
        'users_label' => 'Users Label',
        'sort_order' => 'Sort Order',
        'permissions' => 'Permissions',
        'file' => 'File',
        'file_path' => 'File',
        'latitude' => 'Latitude',
        'longitude' => 'Longitude',
    ];

    /**
     * @param  array<string, mixed>|null  $meta
     */
    public static function log(
        string $logType,
        string $action,
        string $description,
        ?string $entityType = null,
        ?int    $entityId   = null,
        string  $severity   = 'info',
        ?int    $userId     = null,
        ?string $userRole   = null,
        ?array  $meta       = null,
    ): void {
        try {
            $authUser = auth()->user();
            $actorUser = $authUser instanceof User ? $authUser : null;
            $actor = self::actorSnapshot($actorUser);
            $mergedMeta = self::redactSensitive(array_filter(
                array_merge($actor, $meta ?? []),
                fn ($value) => $value !== null,
            ));

            $actorUserId = isset($mergedMeta['actor_id']) ? (int) $mergedMeta['actor_id'] : ($actorUser?->id);
            $actorRole = $userRole ?: ($mergedMeta['actor_role'] ?? $actorUser?->role);
            $actorType = self::actorTypeFromRole($actorRole, $logType, $actorUserId);
            $communityId = self::resolveCommunityId($mergedMeta, $entityType, $entityId, $actorUser, $userId ?? $actorUserId);
            $subjectUserId = isset($mergedMeta['affected_user_id'])
                ? (int) $mergedMeta['affected_user_id']
                : (($entityType === 'User' && $entityId) ? (int) $entityId : null);
            $module = $mergedMeta['module'] ?? $entityType;
            $status = $mergedMeta['status'] ?? null;
            $requestId = $mergedMeta['request_id']
                ?? Request::header('X-Request-Id')
                ?? Request::header('X-Correlation-Id');

            DB::table('activity_logs')->insert([
                'log_type'         => $logType,
                'user_id'          => $userId ?? $actorUser?->id,
                'actor_user_id'    => $actorUserId,
                'actor_role'       => $actorRole ? Str::limit((string) $actorRole, 40, '') : null,
                'actor_type'       => $actorType,
                'subject_user_id'  => $subjectUserId,
                'community_id'     => $communityId,
                'module'           => $module ? Str::limit((string) $module, 80, '') : null,
                'status'           => $status ? Str::limit((string) $status, 40, '') : null,
                'request_id'       => $requestId ? Str::limit((string) $requestId, 64, '') : null,
                'action'           => $action,
                'description'      => Str::limit($description, 500, ''),
                'entity_type'      => $entityType,
                'entity_id'        => $entityId,
                'ip_address'       => Request::ip(),
                'user_agent'       => Str::limit((string) Request::userAgent(), 300, ''),
                'severity'         => $severity,
                'meta'             => $mergedMeta !== [] ? json_encode($mergedMeta) : null,
                'created_at'       => now(),
                'updated_at'       => now(),
            ]);
        } catch (\Throwable $e) {
            // Logging must never break the main flow
        }
    }

    /**
     * @param  array<string, mixed>|null  $meta
     */
    public static function user(
        string $action,
        string $description,
        ?string $entityType = null,
        ?int $entityId = null,
        string $severity = 'info',
        ?int $userId = null,
        ?array $meta = null,
    ): void {
        static::log('user', $action, $description, $entityType, $entityId, $severity, $userId, null, $meta);
    }

    /**
     * @param  array<string, mixed>|null  $meta
     */
    public static function system(
        string $action,
        string $description,
        string $severity = 'info',
        ?string $entityType = null,
        ?int $entityId = null,
        ?array $meta = null,
    ): void {
        static::log('system', $action, $description, $entityType, $entityId, $severity, null, null, $meta);
    }

    /**
     * Record an update with field-level previous/new values.
     *
     * @param  array<string, mixed>  $before
     * @param  array<string, mixed>  $after
     * @param  array<string, string>  $labels
     * @param  array<string, mixed>  $extraMeta
     */
    public static function recordUpdate(
        string $action,
        string $entityType,
        int $entityId,
        array $before,
        array $after,
        array $labels = [],
        ?string $affectedName = null,
        ?int $affectedUserId = null,
        array $extraMeta = [],
        string $severity = 'info',
        ?string $description = null,
    ): bool {
        $changes = self::diff($before, $after, $labels);
        if ($changes === []) {
            return false;
        }

        $actor = self::actorSnapshot();
        $target = $affectedName ?: ($extraMeta['related_item'] ?? $entityType.' #'.$entityId);
        $headline = $description ?: self::headline($action, $actor['performed_by'] ?? 'User', $target, $changes);

        $meta = array_merge($extraMeta, [
            'changes' => $changes,
            'affected_user_id' => $affectedUserId,
            'affected_user_name' => $affectedName,
            'related_item' => $extraMeta['related_item'] ?? $target,
            'module' => $entityType,
        ]);

        $statusChange = collect($changes)->first(
            fn (array $change) => in_array($change['key'], ['status', 'review_status', 'community_admin_status'], true),
        );
        if ($statusChange) {
            $meta['status'] = $statusChange['next'];
        }

        self::user($action, $headline, $entityType, $entityId, $severity, null, $meta);

        return true;
    }

    /**
     * @param  array<int, array{field: string, key?: string, previous: mixed, next: mixed}>  $changes
     * @param  array<string, mixed>  $extraMeta
     */
    public static function recordChanges(
        string $action,
        string $entityType,
        int $entityId,
        array $changes,
        ?string $affectedName = null,
        ?int $affectedUserId = null,
        array $extraMeta = [],
        string $severity = 'info',
        ?string $description = null,
    ): bool {
        $normalized = [];
        foreach ($changes as $change) {
            $key = (string) ($change['key'] ?? Str::slug((string) ($change['field'] ?? 'field'), '_'));
            $previous = self::displayValue($change['previous'] ?? null);
            $next = self::displayValue($change['next'] ?? null);
            if ($previous === $next) {
                continue;
            }
            $normalized[] = [
                'field' => (string) ($change['field'] ?? self::labelFor($key)),
                'key' => $key,
                'previous' => $previous,
                'next' => $next,
            ];
        }

        if ($normalized === []) {
            return false;
        }

        $before = [];
        $after = [];
        $labels = [];
        foreach ($normalized as $change) {
            $before[$change['key']] = $change['previous'];
            $after[$change['key']] = $change['next'];
            $labels[$change['key']] = $change['field'];
        }

        return self::recordUpdate(
            $action,
            $entityType,
            $entityId,
            $before,
            $after,
            $labels,
            $affectedName,
            $affectedUserId,
            $extraMeta,
            $severity,
            $description,
        );
    }

    /**
     * @param  array<string, mixed>  $extraMeta
     */
    public static function recordStatusChange(
        string $action,
        string $entityType,
        int $entityId,
        mixed $previous,
        mixed $next,
        string $field = 'Status',
        ?string $affectedName = null,
        ?int $affectedUserId = null,
        array $extraMeta = [],
        string $severity = 'info',
        ?string $description = null,
    ): bool {
        return self::recordChanges(
            $action,
            $entityType,
            $entityId,
            [[
                'field' => $field,
                'key' => 'status',
                'previous' => $previous,
                'next' => $next,
            ]],
            $affectedName,
            $affectedUserId,
            $extraMeta,
            $severity,
            $description,
        );
    }

    /**
     * @param  object|array<string, mixed>  $record
     * @param  array<int, string>  $fields
     * @return array<string, mixed>
     */
    public static function snapshot(object|array $record, array $fields): array
    {
        $source = is_array($record) ? $record : (array) $record;
        $out = [];
        foreach ($fields as $field) {
            $out[$field] = $source[$field] ?? null;
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $before
     * @param  array<string, mixed>  $after
     * @param  array<string, string>  $labels
     * @return array<int, array{field: string, key: string, previous: string, next: string}>
     */
    public static function diff(array $before, array $after, array $labels = []): array
    {
        $changes = [];
        $keys = array_values(array_unique([...array_keys($before), ...array_keys($after)]));

        foreach ($keys as $key) {
            if (in_array($key, ['updated_at', 'created_at', 'password', 'remember_token'], true) || self::isSensitiveKey((string) $key)) {
                continue;
            }

            $previous = self::displayValue($before[$key] ?? null, $key);
            $next = self::displayValue($after[$key] ?? null, $key);
            if ($previous === $next) {
                continue;
            }

            $changes[] = [
                'field' => $labels[$key] ?? self::labelFor((string) $key),
                'key' => (string) $key,
                'previous' => $previous,
                'next' => $next,
            ];
        }

        return $changes;
    }

    /**
     * @return array<string, mixed>
     */
    public static function actorSnapshot(?User $actor = null): array
    {
        $actor = $actor ?? (auth()->user() instanceof User ? auth()->user() : null);
        if (! $actor) {
            return [
                'actor_id' => null,
                'actor_name' => 'System',
                'actor_role' => null,
                'actor_role_label' => 'System',
                'performed_by' => 'System',
            ];
        }

        $activeMode = UserActingContextService::effectiveMode($actor)
            ?? (string) ($actor->role ?? '');
        $roleLabel = self::roleLabel($activeMode);

        return [
            'actor_id' => (int) $actor->id,
            'actor_name' => (string) $actor->name,
            'actor_role' => $activeMode,
            'actor_role_label' => $roleLabel,
            'performed_by' => $roleLabel.', '.$actor->name,
            'account_role' => (string) ($actor->role ?? ''),
            'active_context' => $activeMode,
            'active_mode' => $activeMode,
            'active_context_community_id' => $actor->active_context_community_id
                ? (int) $actor->active_context_community_id
                : null,
        ];
    }

    public static function roleLabel(?string $role): string
    {
        return match ($role) {
            'system_admin', 'admin' => 'System Admin',
            'community_admin' => 'Community Admin',
            'moderator' => 'Moderator',
            'resident' => 'Resident',
            'guest' => 'Guest',
            default => $role ? Str::headline($role) : 'User',
        };
    }

    public static function labelFor(string $key): string
    {
        return self::FIELD_LABELS[$key] ?? Str::headline($key);
    }

    /**
     * @param  array<int, array{field: string, previous: string, next: string}>  $changes
     */
    public static function headline(string $action, string $performedBy, string $target, array $changes): string
    {
        $verb = match (true) {
            str_contains($action, 'status') || (count($changes) === 1 && ($changes[0]['field'] ?? '') === 'Status')
                => 'changed status for',
            str_contains($action, 'email') => 'changed email for',
            default => 'updated',
        };

        $lines = [$performedBy.' '.$verb.' '.$target];
        foreach ($changes as $change) {
            $lines[] = $change['field'].': '.$change['previous'].' → '.$change['next'];
        }

        return Str::limit(implode("\n", $lines), 500, '');
    }

    public static function displayValue(mixed $value, ?string $key = null): string
    {
        if ($value === null || $value === '') {
            return '(empty)';
        }

        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        if ($value instanceof \DateTimeInterface) {
            return $value->format('Y-m-d H:i:s');
        }

        if (is_array($value)) {
            $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

            return $encoded === false ? '(updated)' : self::truncateDisplay($encoded);
        }

        if (is_object($value)) {
            return self::displayValue((array) $value, $key);
        }

        $string = trim((string) $value);
        if ($string === '') {
            return '(empty)';
        }

        // Bio is shown with Show more / Show less in the activity UI.
        // Truncating it here leaves nothing for that control to reveal.
        if ($key === 'bio') {
            return $string;
        }

        if (in_array($key, ['menu_items', 'amenities', 'images', 'permissions'], true)) {
            $decoded = json_decode($string, true);
            if (is_array($decoded)) {
                return self::truncateDisplay(json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: $string);
            }
        }

        if (in_array($key, ['status', 'review_status', 'community_admin_status', 'role', 'residence_type'], true)) {
            return Str::headline($string);
        }

        if (in_array($key, ['image_url', 'menu_image_url', 'file_path'], true)) {
            return $string === '' ? '(empty)' : 'Updated';
        }

        return self::truncateDisplay($string);
    }

    private static function truncateDisplay(string $value): string
    {
        return Str::limit($value, 180, '…');
    }

    public static function actorTypeFromRole(?string $role, string $logType = 'user', ?int $actorUserId = null): string
    {
        if ($logType === 'system' && ! $actorUserId) {
            return 'system';
        }

        return match ($role) {
            'system_admin', 'admin' => 'system_admin',
            'community_admin' => 'community_admin',
            'guest' => 'guest',
            'resident' => 'resident',
            default => $logType === 'system' ? 'system' : 'user',
        };
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    public static function resolveCommunityId(
        array $meta,
        ?string $entityType,
        ?int $entityId,
        ?User $actor,
        ?int $fallbackUserId = null,
    ): ?int {
        if (! empty($meta['community_id'])) {
            return (int) $meta['community_id'];
        }

        if ($entityType === 'Community' && $entityId) {
            return $entityId;
        }

        if (! empty($meta['active_context_community_id'])) {
            return (int) $meta['active_context_community_id'];
        }

        if ($actor) {
            $scoped = AdminRoleService::resolveCommunityId($actor);
            if ($scoped) {
                return $scoped;
            }
        }

        $userId = $fallbackUserId ?: $actor?->id;
        if (! $userId) {
            return null;
        }

        $membership = DB::table('community_memberships')
            ->where('user_id', $userId)
            ->whereIn('status', ['approved', 'pending'])
            ->orderByRaw("CASE WHEN status = 'approved' THEN 0 ELSE 1 END")
            ->orderByDesc('id')
            ->first();

        if ($membership) {
            return (int) $membership->community_id;
        }

        $inviteCommunityId = DB::table('invite_codes')
            ->where('invited_user_id', $userId)
            ->when(
                Schema::hasColumn('invite_codes', 'rejected_at'),
                fn ($query) => $query->whereNull('rejected_at'),
            )
            ->orderByDesc('id')
            ->value('community_id');

        return $inviteCommunityId ? (int) $inviteCommunityId : null;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public static function redactSensitive(array $payload): array
    {
        $clean = [];
        foreach ($payload as $key => $value) {
            if (self::isSensitiveKey((string) $key)) {
                $clean[$key] = '[redacted]';
                continue;
            }

            if (is_array($value)) {
                $clean[$key] = self::redactSensitive($value);
                continue;
            }

            $clean[$key] = $value;
        }

        return $clean;
    }

    public static function isSensitiveKey(string $key): bool
    {
        $normalized = strtolower($key);

        foreach ([
            'password',
            'otp',
            'otp_code',
            'access_token',
            'refresh_token',
            'remember_token',
            'plain_text_token',
            'authorization',
            'private_key',
            'api_key',
            'client_secret',
            'stripe_secret',
            'plaid_secret',
            'plaid_access_token',
            'public_token',
            'routing_number',
            'account_number',
            'secret',
            'token',
        ] as $needle) {
            if ($normalized === $needle || str_ends_with($normalized, '_'.$needle)) {
                return true;
            }
        }

        return false;
    }

    public static function isCommunitySwitch(string $action, ?string $description = null): bool
    {
        if (strtolower(trim($action)) === 'switched_community') {
            return true;
        }

        return str_contains(strtolower((string) $description), 'switched active community');
    }

    /**
     * @param  mixed  $meta
     * @return array<string, mixed>
     */
    public static function decodeMeta(mixed $meta): array
    {
        if (is_array($meta)) {
            return $meta;
        }

        if (! is_string($meta) || $meta === '') {
            return [];
        }

        $decoded = json_decode($meta, true);

        return is_array($decoded) ? $decoded : [];
    }

    /**
     * Sentence shown on the dashboard: where they moved, and their unit when we know it.
     * The person's name stays on user_name so the feed can show it separately.
     *
     * @return array{
     *     title: string,
     *     summary: string,
     *     description: string,
     *     from_community_name: string|null,
     *     to_community_name: string|null,
     *     unit_number: string|null
     * }
     */
    public static function communitySwitchDetail(
        string $actorName,
        ?string $fromName,
        ?string $toName,
        ?string $unitNumber = null,
        ?string $roleLabel = null,
    ): array {
        $who = trim($actorName) !== '' ? trim($actorName) : 'Unknown user';
        $from = trim((string) $fromName);
        $to = trim((string) $toName);
        $unit = trim((string) $unitNumber);
        $role = trim((string) $roleLabel);

        if ($from !== '' && $to !== '' && strcasecmp($from, $to) !== 0) {
            $summary = "Switched from {$from} to {$to}";
        } elseif ($to !== '') {
            $summary = "Switched to {$to}";
        } elseif ($from !== '') {
            $summary = "Left {$from}";
        } else {
            $summary = 'Switched their active community';
        }

        if ($unit !== '') {
            $label = str_contains($unit, ',') ? 'Units' : 'Unit';
            $summary .= " · {$label} {$unit}";
        }

        $identity = $role !== '' && strcasecmp($role, 'User') !== 0
            ? "{$who} ({$role})"
            : $who;

        return [
            'title' => $who,
            'summary' => $summary,
            'description' => $identity.' '.lcfirst($summary),
            'role_label' => $role !== '' ? $role : null,
            'from_community_name' => $from !== '' ? $from : null,
            'to_community_name' => $to !== '' ? $to : null,
            'unit_number' => $unit !== '' ? $unit : null,
        ];
    }

    public static function isAccessAction(string $action): bool
    {
        return in_array($action, ['login', 'logout', 'failed_login', 'guest_login'], true);
    }

    /**
     * Readable client for a stored user agent. "Chrome on Windows", "Havena app on iPhone".
     */
    public static function clientLabel(?string $userAgent): ?string
    {
        $ua = trim((string) $userAgent);
        if ($ua === '') {
            return null;
        }

        $os = match (true) {
            (bool) preg_match('/iPad/i', $ua) => 'iPad',
            (bool) preg_match('/iPhone|iOS/i', $ua) => 'iPhone',
            (bool) preg_match('/Android/i', $ua) => 'Android',
            (bool) preg_match('/Windows/i', $ua) => 'Windows',
            (bool) preg_match('/Mac OS|Macintosh/i', $ua) => 'Mac',
            (bool) preg_match('/Linux/i', $ua) => 'Linux',
            (bool) preg_match('/Darwin/i', $ua) => 'iPhone',
            default => null,
        };

        $app = (bool) preg_match('/\b(Expo|okhttp|Havena|CFNetwork)\b/i', $ua)
            && ! preg_match('/Mozilla/i', $ua);

        $browser = match (true) {
            (bool) preg_match('/Edg(e|A|iOS)?\//i', $ua) => 'Edge',
            (bool) preg_match('/OPR\/|Opera/i', $ua) => 'Opera',
            (bool) preg_match('/Firefox|FxiOS/i', $ua) => 'Firefox',
            (bool) preg_match('/Chrome|CriOS/i', $ua) => 'Chrome',
            (bool) preg_match('/Safari/i', $ua) => 'Safari',
            default => null,
        };

        if ($app) {
            return $os ? "Havena app on {$os}" : 'Havena app';
        }

        if ($browser && $os) {
            return "{$browser} on {$os}";
        }

        return $browser ?? $os;
    }

    public static function channelLabel(?string $channel): ?string
    {
        return match ($channel) {
            'web-admin', 'web_admin' => 'Web admin',
            'web-resident', 'web_resident', 'resident_portal' => 'Resident site',
            'mobile' => 'Mobile app',
            'email' => 'Email',
            'phone' => 'Phone',
            default => null,
        };
    }

    public static function placeLabel(?string $ip): ?string
    {
        $ip = trim((string) $ip);
        if ($ip === '') {
            return null;
        }

        if (in_array($ip, ['127.0.0.1', '::1', '0.0.0.0'], true)) {
            return 'This computer';
        }

        return $ip;
    }

    /**
     * Sentence and meta captured at sign-in, sign-out, and a failed attempt.
     *
     * @return array{sentence: string, meta: array<string, string>}
     */
    public static function requestOrigin(?string $channel = null, string $verb = 'Signed in'): array
    {
        $client = self::clientLabel((string) Request::userAgent());
        $place = self::placeLabel(Request::ip());
        $from = array_values(array_filter([$client, $place]));
        $sentence = $verb;
        if ($from !== []) {
            $sentence .= ' from '.implode(' · ', $from);
        }

        return [
            'sentence' => Str::limit($sentence, 500, ''),
            'meta' => array_filter([
                'channel' => $channel,
                'client' => $client,
            ], fn ($value) => is_string($value) && $value !== ''),
        ];
    }

    /**
     * @param  iterable<mixed>  $rows
     * @return list<array{0: int, 1: int}>
     */
    public static function accessUnitPairs(iterable $rows): array
    {
        $pairs = [];
        foreach ($rows as $row) {
            if (! is_object($row) || ! self::isAccessAction((string) ($row->action ?? ''))) {
                continue;
            }
            $meta = self::decodeMeta($row->meta ?? null);
            if (trim((string) ($meta['unit_number'] ?? '')) !== '') {
                continue;
            }
            $userId = (int) ($row->user_id ?? $row->actor_user_id ?? $meta['actor_id'] ?? 0);
            $communityId = (int) ($row->community_id ?? $meta['community_id'] ?? 0);
            if ($userId > 0 && $communityId > 0) {
                $pairs[$userId.':'.$communityId] = [$userId, $communityId];
            }
        }

        return array_values($pairs);
    }

    /**
     * Who signed in, which community, and the device and network they used.
     *
     * @param  array<int, string>  $communityNames
     * @param  array<string, string>  $unitLabels
     * @return array{
     *     summary: string,
     *     description: string,
     *     origin: string|null,
     *     client: string|null,
     *     channel: string|null,
     *     ip_address: string|null,
     *     community_name: string|null,
     *     unit_number: string|null,
     *     attempted_as: string|null
     * }|null
     */
    public static function describeAccess(object $row, array $communityNames = [], array $unitLabels = []): ?array
    {
        $action = (string) ($row->action ?? '');
        if (! self::isAccessAction($action)) {
            return null;
        }

        $meta = self::decodeMeta($row->meta ?? null);
        $client = trim((string) ($meta['client'] ?? ''));
        if ($client === '') {
            $client = (string) (self::clientLabel($row->user_agent ?? null) ?? '');
        }

        $channel = self::channelLabel(is_string($meta['channel'] ?? null) ? $meta['channel'] : null);
        $ip = trim((string) ($row->ip_address ?? $meta['ip_address'] ?? ''));
        $place = (string) (self::placeLabel($ip) ?? '');

        $communityId = (int) ($row->community_id ?? $meta['community_id'] ?? 0);
        $community = trim((string) ($meta['community_name'] ?? ''));
        if ($community === '' && $communityId > 0) {
            $community = (string) ($communityNames[$communityId] ?? '');
        }

        $unit = trim((string) ($meta['unit_number'] ?? ''));
        $userId = (int) ($row->user_id ?? $row->actor_user_id ?? $meta['actor_id'] ?? 0);
        if ($unit === '' && $userId > 0 && $communityId > 0) {
            $unit = (string) ($unitLabels[$userId.':'.$communityId] ?? '');
        }

        $verb = match ($action) {
            'logout' => 'Signed out',
            'failed_login' => 'Sign-in failed',
            'guest_login' => 'Guest signed in',
            default => 'Signed in',
        };

        $summary = $verb;
        if ($community !== '') {
            $summary .= match ($action) {
                'logout' => " of {$community}",
                'failed_login' => " at {$community}",
                default => " to {$community}",
            };
        }
        if ($unit !== '') {
            $summary .= ' · '.(str_contains($unit, ',') ? 'Units' : 'Unit')." {$unit}";
        }

        $via = trim((string) ($meta['via'] ?? ''));
        $origin = implode(' · ', array_values(array_filter([$client, $via, $place])));

        $who = trim((string) ($row->user_name ?? ''));
        $actorName = trim((string) ($meta['actor_name'] ?? ''));
        if (($who === '' || strcasecmp($who, 'System') === 0) && $actorName !== '' && strcasecmp($actorName, 'System') !== 0) {
            $who = $actorName;
        }
        if (strcasecmp($who, 'System') === 0) {
            $who = '';
        }
        $identifier = trim((string) ($meta['identifier'] ?? ''));
        $attemptedAs = str_contains($identifier, '@') ? $identifier : null;
        if ($who === '' && $attemptedAs) {
            $who = $attemptedAs;
        }

        $roleLabel = trim((string) ($meta['actor_role_label'] ?? ''));
        if (strcasecmp($roleLabel, 'System') === 0) {
            $roleLabel = '';
        }
        if ($roleLabel === '') {
            $role = $row->user_role ?? $meta['account_role'] ?? $meta['actor_role'] ?? null;
            $roleLabel = is_string($role) && $role !== '' && strcasecmp($role, 'system') !== 0
                ? self::roleLabel($role)
                : '';
        }
        if ($who === '') {
            $who = $action === 'failed_login' ? 'Someone' : 'Unknown user';
        }
        $identity = $roleLabel !== '' && strcasecmp($roleLabel, 'User') !== 0 && $attemptedAs !== $who
            ? "{$who} ({$roleLabel})"
            : $who;

        $from = array_values(array_filter([$client, $place]));
        $description = $identity.' '.lcfirst($summary);
        if ($from !== []) {
            $description .= ' from '.implode(' · ', $from);
        }

        return [
            'summary' => $summary,
            'description' => $description,
            'origin' => $origin !== '' ? $origin : null,
            'client' => $client !== '' ? $client : null,
            'channel' => $channel,
            'ip_address' => $ip !== '' ? $ip : null,
            'community_name' => $community !== '' ? $community : null,
            'unit_number' => $unit !== '' ? $unit : null,
            'attempted_as' => $attemptedAs,
        ];
    }

    /**
     * Store and return activity times as UTC instants with an explicit offset.
     * Naive database datetimes are read in the application timezone first.
     */
    public static function isoTimestamp(mixed $value): ?string
    {
        if ($value instanceof \DateTimeInterface) {
            return \Illuminate\Support\Carbon::instance($value)->utc()->toIso8601String();
        }

        $raw = trim((string) $value);
        if ($raw === '') {
            return null;
        }

        try {
            $timezone = (string) config('app.timezone', 'UTC');

            return \Illuminate\Support\Carbon::parse($raw, $timezone)->utc()->toIso8601String();
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * @param  iterable<mixed>  $rows
     * @return list<int>
     */
    public static function communityIdsForLogs(iterable $rows): array
    {
        $ids = [];
        foreach ($rows as $row) {
            if (! is_object($row)) {
                continue;
            }
            $meta = self::decodeMeta($row->meta ?? null);
            foreach (['from_community_id', 'to_community_id', 'community_id'] as $key) {
                if (! empty($meta[$key])) {
                    $ids[] = (int) $meta[$key];
                }
            }
            if (! empty($row->community_id)) {
                $ids[] = (int) $row->community_id;
            }
            if (($row->entity_type ?? null) === 'Community' && ! empty($row->entity_id)) {
                $ids[] = (int) $row->entity_id;
            }
        }

        return array_values(array_unique(array_filter($ids)));
    }

    /**
     * @param  iterable<mixed>  $rows
     * @return array<int, string>
     */
    public static function communityNamesForLogs(iterable $rows): array
    {
        $ids = self::communityIdsForLogs($rows);
        if ($ids === []) {
            return [];
        }

        return DB::table('communities')
            ->whereIn('id', $ids)
            ->pluck('name', 'id')
            ->mapWithKeys(fn ($name, $id) => [(int) $id => (string) $name])
            ->all();
    }

    /**
     * @param  iterable<mixed>  $rows
     * @return list<array{0: int, 1: int}>
     */
    public static function communitySwitchUnitPairs(iterable $rows): array
    {
        $pairs = [];
        foreach ($rows as $row) {
            if (! is_object($row) || ! self::isCommunitySwitch((string) ($row->action ?? ''), (string) ($row->description ?? ''))) {
                continue;
            }
            $meta = self::decodeMeta($row->meta ?? null);
            if (trim((string) ($meta['unit_number'] ?? '')) !== '') {
                continue;
            }
            $userId = (int) ($row->user_id ?? $row->actor_user_id ?? $meta['actor_id'] ?? 0);
            $toId = self::switchDestinationId($row, $meta);
            if ($userId > 0 && $toId > 0) {
                $pairs[$userId.':'.$toId] = [$userId, $toId];
            }
        }

        return array_values($pairs);
    }

    /**
     * @param  array<int, string>  $communityNames
     * @param  array<string, string>  $unitLabels
     * @return array{
     *     title: string,
     *     summary: string,
     *     description: string,
     *     from_community_name: string|null,
     *     to_community_name: string|null,
     *     unit_number: string|null
     * }|null
     */
    public static function describeCommunitySwitch(object $row, array $communityNames, array $unitLabels = []): ?array
    {
        $action = (string) ($row->action ?? '');
        $description = (string) ($row->description ?? '');
        if (! self::isCommunitySwitch($action, $description)) {
            return null;
        }

        $meta = self::decodeMeta($row->meta ?? null);
        $fromId = (int) ($meta['from_community_id'] ?? 0);
        $toId = self::switchDestinationId($row, $meta);

        $fromName = trim((string) ($meta['from_community_name'] ?? ''));
        if ($fromName === '' && $fromId > 0) {
            $fromName = (string) ($communityNames[$fromId] ?? '');
        }

        $toName = trim((string) ($meta['to_community_name'] ?? $meta['community_name'] ?? ''));
        if ($toName === '' && $toId > 0) {
            $toName = (string) ($communityNames[$toId] ?? '');
        }
        if ($toName === '' && $toId > 0 && (int) ($row->community_id ?? 0) === $toId) {
            $toName = trim((string) ($row->community_name ?? ''));
        }

        $unit = trim((string) ($meta['unit_number'] ?? ''));
        $userId = (int) ($row->user_id ?? $row->actor_user_id ?? $meta['actor_id'] ?? 0);
        if ($unit === '' && $userId > 0 && $toId > 0) {
            $unit = (string) ($unitLabels[$userId.':'.$toId] ?? '');
        }

        $who = trim((string) ($row->user_name ?? $meta['actor_name'] ?? ''));
        $roleLabel = trim((string) ($meta['actor_role_label'] ?? ''));
        if ($roleLabel === '') {
            $role = $row->user_role ?? $meta['account_role'] ?? $meta['actor_role'] ?? null;
            $roleLabel = is_string($role) && $role !== '' ? self::roleLabel($role) : '';
        }

        return self::communitySwitchDetail(
            $who,
            $fromName,
            $toName,
            $unit,
            $roleLabel !== '' ? $roleLabel : null,
        );
    }

    /**
     * @param  list<array{0: int, 1: int}>  $pairs
     * @return array<string, string>
     */
    public static function unitLabelsFor(array $pairs): array
    {
        $pairs = array_values(array_filter(
            $pairs,
            fn ($pair) => is_array($pair) && (int) ($pair[0] ?? 0) > 0 && (int) ($pair[1] ?? 0) > 0,
        ));
        if ($pairs === [] || ! Schema::hasTable('unit_residents') || ! Schema::hasTable('units')) {
            return [];
        }

        $query = DB::table('unit_residents')
            ->join('units', 'units.id', '=', 'unit_residents.unit_id')
            ->where(function ($status) {
                $status->where('unit_residents.status', 'active')->orWhereNull('unit_residents.status');
            })
            ->when(
                Schema::hasColumn('unit_residents', 'left_at'),
                fn ($inner) => $inner->whereNull('unit_residents.left_at'),
            )
            ->where(function ($outer) use ($pairs) {
                foreach ($pairs as [$userId, $communityId]) {
                    $outer->orWhere(function ($inner) use ($userId, $communityId) {
                        $inner->where('unit_residents.user_id', (int) $userId)
                            ->where('unit_residents.community_id', (int) $communityId);
                    });
                }
            })
            ->orderBy('units.unit_number')
            ->get(['unit_residents.user_id', 'unit_residents.community_id', 'units.unit_number']);

        $grouped = [];
        foreach ($query as $unit) {
            $number = trim((string) $unit->unit_number);
            if ($number === '') {
                continue;
            }
            $grouped[(int) $unit->user_id.':'.(int) $unit->community_id][$number] = $number;
        }

        $labels = [];
        foreach ($grouped as $key => $numbers) {
            $labels[$key] = implode(', ', array_slice(array_values($numbers), 0, 3));
        }

        return $labels;
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private static function switchDestinationId(object $row, array $meta): int
    {
        $toId = (int) ($meta['to_community_id'] ?? 0);
        if ($toId <= 0) {
            $toId = (int) ($meta['community_id'] ?? 0);
        }
        if ($toId <= 0) {
            $toId = (int) ($row->community_id ?? 0);
        }
        if ($toId <= 0 && ($row->entity_type ?? null) === 'Community') {
            $toId = (int) ($row->entity_id ?? 0);
        }

        return $toId;
    }
}
