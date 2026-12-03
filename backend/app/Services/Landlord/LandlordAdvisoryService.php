<?php

namespace App\Services\Landlord;

use App\Services\NotificationService;
use App\Services\UnitAssignmentService;
use App\Support\Landlord\UnitOwnershipOccupancy;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

/**
 * Advisory landlord reviews for tenant membership on rented owned units.
 * Never blocks community-admin approval.
 */
class LandlordAdvisoryService
{
    public function syncForResident(int $communityId, int $unitId, int $subjectUserId, ?int $unitResidentId = null): void
    {
        $ownership = DB::table('unit_ownerships')
            ->where('unit_id', $unitId)
            ->where('community_id', $communityId)
            ->where('status', 'approved')
            ->orderByDesc('id')
            ->first();

        if (! $ownership || (int) $ownership->user_id === $subjectUserId) {
            return;
        }

        $landlordUnit = in_array((string) $ownership->occupancy, [
            UnitOwnershipOccupancy::RENTED,
            UnitOwnershipOccupancy::VACANT,
        ], true);
        if (! $landlordUnit && ! $this->subjectIsTenantOfUnit($subjectUserId, $unitId)) {
            return;
        }

        $adminInvited = $this->wasAdminInvitedToUnit($communityId, $unitId, $subjectUserId);

        $existing = DB::table('landlord_membership_reviews')
            ->where('unit_id', $unitId)
            ->where('subject_user_id', $subjectUserId)
            ->where('landlord_user_id', $ownership->user_id)
            ->whereIn('status', ['pending', 'approved', 'rejected'])
            ->orderByDesc('id')
            ->first();

        if ($existing && $existing->status === 'pending') {
            if ($adminInvited) {
                $this->approveAdminInviteReview((int) $existing->id, $unitResidentId);

                return;
            }
            if ($unitResidentId && empty($existing->unit_resident_id)) {
                DB::table('landlord_membership_reviews')->where('id', $existing->id)->update([
                    'unit_resident_id' => $unitResidentId,
                    'updated_at' => now(),
                ]);
            }

            return;
        }

        if ($existing && in_array($existing->status, ['approved', 'rejected'], true)) {
            return;
        }

        $now = now();
        $reviewId = (int) DB::table('landlord_membership_reviews')->insertGetId([
            'community_id' => $communityId,
            'unit_id' => $unitId,
            'subject_user_id' => $subjectUserId,
            'landlord_user_id' => (int) $ownership->user_id,
            'unit_resident_id' => $unitResidentId,
            'status' => $adminInvited ? 'approved' : 'pending',
            'reviewed_at' => $adminInvited ? $now : null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        if (! $adminInvited) {
            $this->notifyTenantRequest($reviewId);
        }
    }

    /** Open tenant requests on this landlord's units, including ones created before the review row existed. */
    public function pendingForLandlord(int $landlordUserId, int $communityId): array
    {
        $this->backfillOpenTenantRequests($landlordUserId, $communityId);
        $this->approvePendingAdminInvites($landlordUserId, $communityId);

        return $this->reviewQuery($landlordUserId, $communityId)
            ->where('r.status', 'pending')
            ->orderByDesc('r.created_at')
            ->get()
            ->map(fn ($row) => $this->withAdminInvitedFlag($row))
            ->all();
    }

    /**
     * Every tenant request on this landlord's units, pending first.
     *
     * @return array{summary: array{total: int, pending: int, approved: int, rejected: int}, requests: array<int, object>}
     */
    public function historyForLandlord(int $landlordUserId, int $communityId): array
    {
        $this->backfillOpenTenantRequests($landlordUserId, $communityId);
        $this->approvePendingAdminInvites($landlordUserId, $communityId);

        $rows = $this->reviewQuery($landlordUserId, $communityId)
            ->orderByRaw("case when r.status = 'pending' then 0 else 1 end")
            ->orderByDesc('r.created_at')
            ->get()
            ->all();

        $summary = ['total' => count($rows), 'pending' => 0, 'approved' => 0, 'rejected' => 0];
        foreach ($rows as $row) {
            $status = (string) ($row->status ?? '');
            if (array_key_exists($status, $summary) && $status !== 'total') {
                $summary[$status]++;
            }
            $this->withAdminInvitedFlag($row);
        }

        return ['summary' => $summary, 'requests' => $rows];
    }

    private function approvePendingAdminInvites(int $landlordUserId, int $communityId): void
    {
        $pending = DB::table('landlord_membership_reviews')
            ->where('landlord_user_id', $landlordUserId)
            ->where('community_id', $communityId)
            ->where('status', 'pending')
            ->get(['id', 'community_id', 'unit_id', 'subject_user_id', 'unit_resident_id']);

        foreach ($pending as $review) {
            if ($this->wasAdminInvitedToUnit((int) $review->community_id, (int) $review->unit_id, (int) $review->subject_user_id)) {
                $this->approveAdminInviteReview((int) $review->id, $review->unit_resident_id ? (int) $review->unit_resident_id : null);
            }
        }
    }

    private function approveAdminInviteReview(int $reviewId, ?int $unitResidentId): void
    {
        $update = [
            'status' => 'approved',
            'rejection_reason' => null,
            'reviewed_at' => now(),
            'updated_at' => now(),
        ];
        if ($unitResidentId) {
            $update['unit_resident_id'] = $unitResidentId;
        }

        DB::table('landlord_membership_reviews')->where('id', $reviewId)->update($update);
    }

    private function wasAdminInvitedToUnit(int $communityId, int $unitId, int $subjectUserId): bool
    {
        if (! Schema::hasTable('invite_unit_assignments') || $unitId < 1) {
            return false;
        }

        $unitNumber = trim((string) DB::table('units')->where('id', $unitId)->value('unit_number'));
        if ($unitNumber === '') {
            return false;
        }

        return DB::table('invite_unit_assignments')
            ->where('community_id', $communityId)
            ->where('user_id', $subjectUserId)
            ->whereRaw('LOWER(TRIM(unit_number)) = ?', [mb_strtolower($unitNumber)])
            ->exists();
    }

    private function withAdminInvitedFlag(object $row): object
    {
        $row->admin_invited = $this->wasAdminInvitedToUnit(
            (int) ($row->community_id ?? 0),
            (int) ($row->unit_id ?? 0),
            (int) ($row->subject_user_id ?? 0),
        );

        return $row;
    }

    private function reviewQuery(int $landlordUserId, int $communityId)
    {
        return DB::table('landlord_membership_reviews as r')
            ->join('units', 'units.id', '=', 'r.unit_id')
            ->join('users', 'users.id', '=', 'r.subject_user_id')
            ->leftJoin('profiles', 'profiles.user_id', '=', 'users.id')
            ->leftJoin('unit_residents as ur', 'ur.id', '=', 'r.unit_resident_id')
            ->where('r.landlord_user_id', $landlordUserId)
            ->where('r.community_id', $communityId)
            ->select(
                'r.id',
                'r.community_id',
                'r.unit_id',
                'r.subject_user_id',
                'r.status',
                'r.rejection_reason',
                'r.created_at',
                'r.reviewed_at',
                'units.unit_number',
                'users.email',
                'profiles.display_name',
                'ur.status as resident_status',
            );
    }

    public function decide(int $reviewId, int $landlordUserId, string $status, ?string $reason = null): void
    {
        if (! in_array($status, ['approved', 'rejected'], true)) {
            abort(422, 'Status must be approved or rejected.');
        }

        $row = DB::table('landlord_membership_reviews')
            ->where('id', $reviewId)
            ->where('landlord_user_id', $landlordUserId)
            ->first();

        abort_if(! $row, 404, 'Review not found.');
        if ($this->wasAdminInvitedToUnit((int) $row->community_id, (int) $row->unit_id, (int) $row->subject_user_id)) {
            if ($row->status === 'pending') {
                $this->approveAdminInviteReview((int) $row->id, $row->unit_resident_id ? (int) $row->unit_resident_id : null);
            }
            abort(422, 'This resident was invited by the community admin and does not need landlord approval.');
        }
        abort_if($row->status !== 'pending', 422, 'This request has already been reviewed.');

        $reason = $reason !== null ? trim($reason) : null;
        if ($status === 'rejected' && ($reason === null || $reason === '')) {
            throw ValidationException::withMessages([
                'reason' => 'A rejection reason is required.',
            ]);
        }

        DB::table('landlord_membership_reviews')->where('id', $reviewId)->update([
            'status' => $status,
            'rejection_reason' => $status === 'rejected' ? $reason : null,
            'reviewed_by' => $landlordUserId,
            'reviewed_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /**
     * Latest advisory badge for a subject on a unit (admin UI). Does not gate approval.
     *
     * @return array{status: string, landlord_user_id: int|null}|null
     */
    public function latestForSubject(int $unitId, int $subjectUserId): ?array
    {
        $row = DB::table('landlord_membership_reviews')
            ->where('unit_id', $unitId)
            ->where('subject_user_id', $subjectUserId)
            ->orderByDesc('id')
            ->first();

        if (! $row) {
            return null;
        }

        return [
            'status' => (string) $row->status,
            'landlord_user_id' => (int) $row->landlord_user_id,
            'rejection_reason' => $row->rejection_reason ? (string) $row->rejection_reason : null,
        ];
    }

    private function subjectIsTenantOfUnit(int $subjectUserId, int $unitId): bool
    {
        if (! Schema::hasTable('unit_registration_package_items')) {
            return false;
        }

        return DB::table('unit_registration_package_items as items')
            ->join('unit_registration_packages as packages', 'packages.id', '=', 'items.package_id')
            ->where('packages.user_id', $subjectUserId)
            ->where('items.unit_id', $unitId)
            ->where('items.residence_type', 'tenant')
            ->whereIn('items.status', ['pending', 'approved'])
            ->exists();
    }

    private function backfillOpenTenantRequests(int $landlordUserId, int $communityId): void
    {
        if (! Schema::hasTable('unit_ownerships') || ! Schema::hasTable('unit_residents')) {
            return;
        }

        $unitIds = DB::table('unit_ownerships')
            ->where('user_id', $landlordUserId)
            ->where('community_id', $communityId)
            ->where('status', 'approved')
            ->pluck('unit_id');

        if ($unitIds->isEmpty()) {
            return;
        }

        $residents = DB::table('unit_residents')
            ->whereIn('unit_id', $unitIds)
            ->where('community_id', $communityId)
            ->where('status', UnitAssignmentService::RESIDENT_PENDING)
            ->where('user_id', '!=', $landlordUserId)
            ->get(['id', 'unit_id', 'user_id']);

        foreach ($residents as $resident) {
            $this->syncForResident(
                $communityId,
                (int) $resident->unit_id,
                (int) $resident->user_id,
                (int) $resident->id,
            );
        }
    }

    private function notifyTenantRequest(int $reviewId): void
    {
        $review = DB::table('landlord_membership_reviews as r')
            ->join('units', 'units.id', '=', 'r.unit_id')
            ->join('users', 'users.id', '=', 'r.subject_user_id')
            ->leftJoin('profiles', 'profiles.user_id', '=', 'users.id')
            ->where('r.id', $reviewId)
            ->select(
                'r.community_id',
                'r.unit_id',
                'r.subject_user_id',
                'r.landlord_user_id',
                'units.unit_number',
                DB::raw('COALESCE(profiles.display_name, users.name) as resident_name'),
            )
            ->first();

        if (! $review) {
            return;
        }

        $communityId = (int) $review->community_id;
        $residentName = trim((string) ($review->resident_name ?? 'A resident')) ?: 'A resident';
        $unitNumber = trim((string) ($review->unit_number ?? ''));
        $body = "{$residentName} asked to join unit {$unitNumber} as a tenant.";

        NotificationService::send(
            (int) $review->landlord_user_id,
            'info',
            'Tenant request',
            $body.' Review it in Tenant Requests.',
            '/screens/landlord',
            [
                'kind' => 'landlord_tenant_request',
                'review_id' => $reviewId,
                'unit_id' => (int) $review->unit_id,
                'community_id' => $communityId,
            ],
            $communityId,
        );

        $adminIds = DB::table('community_memberships')
            ->where('community_id', $communityId)
            ->where('status', 'approved')
            ->whereIn('role', ['admin', 'moderator'])
            ->pluck('user_id');

        foreach ($adminIds as $adminId) {
            if ((int) $adminId === (int) $review->subject_user_id) {
                continue;
            }
            NotificationService::send(
                (int) $adminId,
                'info',
                'Tenant request',
                $body.' The landlord has the same request. Review it in Members.',
                '/admin/members',
                [
                    'kind' => 'landlord_tenant_request',
                    'review_id' => $reviewId,
                    'unit_id' => (int) $review->unit_id,
                    'subject_user_id' => (int) $review->subject_user_id,
                    'community_id' => $communityId,
                ],
                $communityId,
            );
        }
    }

    public function roster(int $unitId): array
    {
        $billingId = (int) (DB::table('units')->where('id', $unitId)->value('billing_contact_user_id') ?? 0);

        return DB::table('unit_residents as ur')
            ->join('users', 'users.id', '=', 'ur.user_id')
            ->leftJoin('profiles', 'profiles.user_id', '=', 'users.id')
            ->where('ur.unit_id', $unitId)
            ->whereIn('ur.status', [
                UnitAssignmentService::RESIDENT_ACTIVE,
                UnitAssignmentService::RESIDENT_PENDING,
                UnitAssignmentService::RESIDENT_LEFT,
            ])
            ->orderBy('ur.status')
            ->orderBy('users.name')
            ->select('ur.user_id', 'ur.status', 'users.email', 'users.name', 'profiles.display_name')
            ->get()
            ->map(fn ($row) => [
                'id' => (int) $row->user_id,
                'name' => $row->display_name ?: $row->name,
                'email' => $row->email,
                'status' => (string) $row->status,
                'is_billing_contact' => $billingId === (int) $row->user_id,
            ])
            ->all();
    }
}
