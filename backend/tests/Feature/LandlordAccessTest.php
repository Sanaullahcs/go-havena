<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\Region;
use App\Models\User;
use App\Services\CommunityBillingService;
use App\Services\Landlord\UnitOwnershipService;
use App\Services\UnitAssignmentService;
use App\Services\UnitRegistrationPackageService;
use App\Support\Landlord\UnitOwnershipOccupancy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LandlordAccessTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{community: Community, admin: User, units: UnitAssignmentService} */
    private function seedCommunity(string $name = 'Landlord Tower'): array
    {
        $region = Region::query()->create([
            'title' => 'Landlord Region',
            'area' => 'Area',
            'state' => 'ST',
            'users_label' => '0',
            'sort_order' => 1,
            'status' => 'active',
        ]);

        $community = Community::query()->create([
            'name' => $name,
            'region_id' => $region->id,
            'region' => $region->title,
            'status' => 'active',
            'review_status' => 'approved',
        ]);

        $admin = User::factory()->create([
            'role' => 'community_admin',
            'community_admin_status' => 'approved',
            'status' => 'active',
            'password' => Hash::make('password'),
        ]);

        DB::table('community_memberships')->insert([
            'user_id' => $admin->id,
            'community_id' => $community->id,
            'role' => 'admin',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $units = app(UnitAssignmentService::class);
        $units->assignUserToUnitNumber($community->id, $admin->id, 'Office', true);
        app(CommunityBillingService::class)->activateManualSubscription($community, 'growth');

        return ['community' => $community, 'admin' => $admin, 'units' => $units];
    }

    private function approvedResident(
        User $user,
        Community $community,
        string $unitNumber,
        bool $replaceOthers = true,
    ): int {
        if (! DB::table('profiles')->where('user_id', $user->id)->exists()) {
            DB::table('profiles')->insert([
                'user_id' => $user->id,
                'display_name' => $user->email ?? 'Resident',
                'unit_number' => $unitNumber,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        if (! DB::table('community_memberships')->where('user_id', $user->id)->where('community_id', $community->id)->exists()) {
            DB::table('community_memberships')->insert([
                'user_id' => $user->id,
                'community_id' => $community->id,
                'role' => 'member',
                'status' => 'approved',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        $unit = app(UnitAssignmentService::class)->assignUserToUnitNumber(
            $community->id,
            $user->id,
            $unitNumber,
            false,
            $replaceOthers,
            'active',
            'invite',
        );

        return (int) $unit->id;
    }

    private function approveOwnership(int $ownershipId, int $adminId): void
    {
        app(UnitOwnershipService::class)->approve($ownershipId, $adminId);
    }

    public function test_use_case_1_rented_owner_keeps_resident_app_and_landlord_tools(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);

        $unit = $units->createUnit($community->id, '302');
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $owner->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($ownershipId, $admin->id);

        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/landlord/access?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.resident', true)
            ->assertJsonPath('data.landlord_dashboard', true)
            ->assertJsonPath('data.owner_only', false)
            ->assertJsonPath('data.active_resident_unit_count', 0)
            ->assertJsonPath('data.landlord_unit_count', 1)
            ->assertJsonPath('data.landlord_units.0.landlord_bill_status_only', false)
            ->assertJsonPath('data.landlord_units.0.landlord_can_pay_bills', true);
    }

    public function test_use_case_2_owner_occupier_resident_without_landlord_dashboard(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $unitId = $this->approvedResident($owner, $community, '101');

        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            $unitId,
            $owner->id,
            UnitOwnershipOccupancy::LIVE_HERE,
        );
        $this->approveOwnership($ownershipId, $admin->id);

        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/landlord/access?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.resident', true)
            ->assertJsonPath('data.landlord_dashboard', false)
            ->assertJsonPath('data.landlord_enabled', false)
            ->assertJsonPath('data.owner_only', false);

        $this->getJson('/api/v1/landlord/portfolio?community_id='.$community->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_NOT_ELIGIBLE');
        $this->postJson('/api/v1/landlord/enable?community_id='.$community->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_NOT_ELIGIBLE');

        $this->patchJson('/api/v1/landlord/ownerships/'.$ownershipId.'/occupancy?community_id='.$community->id, [
            'occupancy' => UnitOwnershipOccupancy::RENTED,
        ])->assertOk();

        $this->getJson('/api/v1/landlord/access?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.landlord_dashboard', true)
            ->assertJsonPath('data.landlord_unit_count', 1);
    }

    public function test_use_case_3_live_in_one_unit_landlord_on_rented_other(): void
    {
        ['community' => $community, 'admin' => $admin] = $this->seedCommunity();

        $user = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $unitA = $this->approvedResident($user, $community, '101');
        $unitB = app(UnitAssignmentService::class)->createUnit($community->id, '302');

        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unitB->id,
            $user->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($ownershipId, $admin->id);
        app(UnitOwnershipService::class)->setPrimaryResidence($user->id, $community->id, $unitA);

        Sanctum::actingAs($user);
        $this->getJson('/api/v1/landlord/access?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.resident', true)
            ->assertJsonPath('data.landlord_dashboard', true)
            ->assertJsonPath('data.owner_only', false)
            ->assertJsonPath('data.primary_residence_unit_id', $unitA)
            ->assertJsonPath('data.active_resident_unit_count', 1)
            ->assertJsonPath('data.approved_ownership_count', 1);

        $this->getJson('/api/v1/landlord/portfolio?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.dashboard_stats.total_owned_units', 1)
            ->assertJsonPath('data.dashboard_stats.rented_units', 1)
            ->assertJsonPath('data.dashboard_stats.tenant_status.is_also_tenant', true)
            ->assertJsonPath('data.dashboard_stats.tenant_status.resident_unit_numbers.0', '101');
    }

    public function test_occupancy_graph_covers_owned_and_tenant_units(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $spouse = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $tenantA = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $tenantB = User::factory()->create(['role' => 'resident', 'status' => 'active']);

        $homeId = $this->approvedResident($owner, $community, '101');
        $homeOwnership = app(UnitOwnershipService::class)->claim(
            $community->id,
            $homeId,
            $owner->id,
            UnitOwnershipOccupancy::LIVE_HERE,
        );
        $this->approveOwnership($homeOwnership, $admin->id);
        $this->approvedResident($spouse, $community, '101', false);

        $rented = $units->createUnit($community->id, '202');
        $rentedOwnership = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $rented->id,
            $owner->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($rentedOwnership, $admin->id);
        $this->approvedResident($tenantA, $community, '202', false);
        $this->approvedResident($tenantB, $community, '202', false);

        $vacant = $units->createUnit($community->id, '303');
        $vacantOwnership = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $vacant->id,
            $owner->id,
            UnitOwnershipOccupancy::VACANT,
        );
        $this->approveOwnership($vacantOwnership, $admin->id);

        app(UnitAssignmentService::class)->assignUserToUnitNumber(
            $community->id,
            $owner->id,
            '404',
            false,
            false,
        );

        $now = now();
        $ownerFamily = DB::table('families')->insertGetId([
            'community_id' => $community->id,
            'head_user_id' => $owner->id,
            'family_number' => 'FAM-OWNER1',
            'name' => 'Owner household',
            'status' => 'active',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('family_members')->insert([
            [
                'family_id' => $ownerFamily,
                'user_id' => $owner->id,
                'role' => 'head',
                'status' => 'active',
                'joined_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'family_id' => $ownerFamily,
                'user_id' => $spouse->id,
                'role' => 'member',
                'status' => 'active',
                'joined_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ]);
        $tenantFamily = DB::table('families')->insertGetId([
            'community_id' => $community->id,
            'head_user_id' => $tenantA->id,
            'family_number' => 'FAM-TENANT',
            'name' => 'Tenant household',
            'status' => 'active',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('family_members')->insert([
            'family_id' => $tenantFamily,
            'user_id' => $tenantA->id,
            'role' => 'head',
            'status' => 'active',
            'joined_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/landlord/portfolio?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.occupancy_graph.0.unit_number', '101')
            ->assertJsonPath('data.occupancy_graph.0.relationship', 'owner')
            ->assertJsonPath('data.occupancy_graph.0.occupancy_status', 'self_occupied')
            ->assertJsonPath('data.occupancy_graph.0.kind', 'self_occupied')
            ->assertJsonPath('data.occupancy_graph.0.resident_count', 2)
            ->assertJsonPath('data.occupancy_graph.0.family_member_count', 2)
            ->assertJsonPath('data.occupancy_graph.1.unit_number', '202')
            ->assertJsonPath('data.occupancy_graph.1.relationship', 'owner')
            ->assertJsonPath('data.occupancy_graph.1.occupancy_status', 'rented')
            ->assertJsonPath('data.occupancy_graph.1.resident_count', 2)
            ->assertJsonPath('data.occupancy_graph.1.family_member_count', 1)
            ->assertJsonPath('data.occupancy_graph.2.unit_number', '303')
            ->assertJsonPath('data.occupancy_graph.2.relationship', 'owner')
            ->assertJsonPath('data.occupancy_graph.2.occupancy_status', 'vacant')
            ->assertJsonPath('data.occupancy_graph.2.resident_count', 0)
            ->assertJsonPath('data.occupancy_graph.2.family_member_count', 0)
            ->assertJsonPath('data.occupancy_graph.3.unit_number', '404')
            ->assertJsonPath('data.occupancy_graph.3.relationship', 'tenant')
            ->assertJsonPath('data.occupancy_graph.3.occupancy_status', 'rented')
            ->assertJsonPath('data.occupancy_graph.3.kind', 'tenant')
            ->assertJsonPath('data.occupancy_graph.3.resident_count', 1)
            ->assertJsonPath('data.occupancy_graph.3.family_member_count', 1);
    }

    public function test_use_case_4_tenant_on_one_unit_landlord_on_rented_owned_other(): void
    {
        ['community' => $community, 'admin' => $admin] = $this->seedCommunity();

        $user = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $tenantUnit = $this->approvedResident($user, $community, '205');
        $ownedUnit = app(UnitAssignmentService::class)->createUnit($community->id, '302');

        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $ownedUnit->id,
            $user->id,
            UnitOwnershipOccupancy::VACANT,
        );
        $this->approveOwnership($ownershipId, $admin->id);
        app(UnitOwnershipService::class)->setPrimaryResidence($user->id, $community->id, $tenantUnit);

        Sanctum::actingAs($user);
        $res = $this->getJson('/api/v1/landlord/access?community_id='.$community->id)->assertOk();

        $res->assertJsonPath('data.resident', true)
            ->assertJsonPath('data.landlord_dashboard', true)
            ->assertJsonPath('data.landlord_units.0.landlord_can_pay_bills', true);
    }

    public function test_rented_unit_resident_roster_count_on_landlord_payload(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $landlord = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $landlord->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $unit = $units->createUnit($community->id, '401');
        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $landlord->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($ownershipId, $admin->id);

        $tenantA = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $tenantB = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $this->approvedResident($tenantA, $community, '401', false);
        $this->approvedResident($tenantB, $community, '401', false);

        Sanctum::actingAs($landlord);
        $this->getJson('/api/v1/landlord/access?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.landlord_units.0.resident_count', 2);
    }

    public function test_become_landlord_claim_portfolio_and_admin_approve(): void
    {
        ['community' => $community, 'admin' => $admin] = $this->seedCommunity();

        $user = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $user->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Sanctum::actingAs($user);
        $claim = $this->postJson('/api/v1/landlord/ownership-claims?community_id='.$community->id, [
            'unit_number' => '550',
            'is_new_unit' => true,
            'occupancy' => UnitOwnershipOccupancy::RENTED,
            'proof_url' => 'https://example.test/ownership.pdf',
        ])->assertCreated();

        $ownershipId = (int) $claim->json('data.ownership_id');
        $this->assertGreaterThan(0, $ownershipId);

        $this->getJson('/api/v1/landlord/access?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.landlord_dashboard', false)
            ->assertJsonPath('data.landlord_enabled', false)
            ->assertJsonPath('data.pending_ownership_count', 1);

        $this->getJson('/api/v1/landlord/portfolio?community_id='.$community->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_NOT_ELIGIBLE');

        $this->postJson('/api/v1/landlord/enable?community_id='.$community->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_NOT_ELIGIBLE');

        Sanctum::actingAs($admin);
        $this->getJson('/api/v1/admin/landlord-ownership-claims?status=pending')
            ->assertOk()
            ->assertJsonPath('data.0.id', $ownershipId)
            ->assertJsonPath('data.0.occupancy', UnitOwnershipOccupancy::RENTED);

        $this->postJson('/api/v1/admin/landlord-ownership-claims/'.$ownershipId.'/approve')
            ->assertOk();

        Sanctum::actingAs($user);
        $this->getJson('/api/v1/landlord/portfolio?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('data.access.landlord_dashboard', true)
            ->assertJsonPath('data.access.landlord_enabled', true)
            ->assertJsonPath('data.landlord_units.0.unit_number', '550')
            ->assertJsonPath('data.landlord_units.0.bill_status.detail', 'owner_pays')
            ->assertJsonPath('data.dashboard_stats.total_owned_units', 1)
            ->assertJsonPath('data.dashboard_stats.rented_units', 1)
            ->assertJsonPath('data.dashboard_stats.vacant_units', 0)
            ->assertJsonPath('data.dashboard_stats.self_occupied_units', 0)
            ->assertJsonPath('data.dashboard_stats.tenant_status.is_also_tenant', false);
    }

    public function test_landlord_advisory_reject_does_not_remove_tenant(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $landlord = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $landlord->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $unit = $units->createUnit($community->id, '880');
        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $landlord->id,
            UnitOwnershipOccupancy::RENTED,
            'become_landlord',
            'https://example.test/deed.pdf',
        );
        $this->approveOwnership($ownershipId, $admin->id);

        $tenant = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $this->approvedResident($tenant, $community, '880', false);

        $reviewId = (int) DB::table('landlord_membership_reviews')
            ->where('subject_user_id', $tenant->id)
            ->value('id');
        $this->assertGreaterThan(0, $reviewId);

        Sanctum::actingAs($landlord);
        $this->postJson('/api/v1/landlord/advisory-reviews/'.$reviewId, [
            'status' => 'rejected',
            'reason' => 'Need a lease',
        ])->assertOk()->assertJsonPath('data.blocks_admin', false);

        $this->assertSame(
            'active',
            DB::table('unit_residents')->where('user_id', $tenant->id)->where('unit_id', $unit->id)->value('status'),
        );
    }

    public function test_tenant_request_reaches_landlord_and_shows_on_the_member_unit(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $landlord = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Ahmad Landlord']);
        DB::table('community_memberships')->insert([
            'user_id' => $landlord->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $unit = $units->createUnit($community->id, '300');
        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $landlord->id,
            UnitOwnershipOccupancy::RENTED,
            'become_landlord',
        );
        $this->approveOwnership($ownershipId, $admin->id);

        $tenant = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Resident One']);
        DB::table('profiles')->insert([
            'user_id' => $tenant->id,
            'display_name' => 'Resident One',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('community_memberships')->insert([
            'user_id' => $tenant->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'pending',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        app(UnitRegistrationPackageService::class)->submitPackage($tenant->id, $community->id, 'initial', [[
            'unit_number' => '300',
            'is_new_unit' => false,
            'residence_type' => 'tenant',
            'utility_bill_url' => '/storage/proofs/utility-300.jpg',
        ]]);

        $reviewId = (int) DB::table('landlord_membership_reviews')
            ->where('subject_user_id', $tenant->id)
            ->where('unit_id', $unit->id)
            ->value('id');
        $this->assertGreaterThan(0, $reviewId);
        $this->assertDatabaseHas('app_notifications', [
            'user_id' => $landlord->id,
            'title' => 'Tenant request',
        ]);
        $this->assertDatabaseHas('app_notifications', [
            'user_id' => $admin->id,
            'title' => 'Tenant request',
        ]);

        Sanctum::actingAs($landlord);
        $this->getJson('/api/v1/landlord/advisory-reviews?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('meta.pending', 1)
            ->assertJsonPath('meta.approved', 0)
            ->assertJsonPath('meta.rejected', 0)
            ->assertJsonPath('data.0.display_name', 'Resident One')
            ->assertJsonPath('data.0.unit_number', '300')
            ->assertJsonPath('data.0.status', 'pending');

        $this->postJson('/api/v1/landlord/advisory-reviews/'.$reviewId, [
            'status' => 'rejected',
        ])->assertStatus(422);

        $this->postJson('/api/v1/landlord/advisory-reviews/'.$reviewId, [
            'status' => 'rejected',
            'reason' => 'Lease is missing',
        ])->assertOk();

        $this->getJson('/api/v1/landlord/advisory-reviews?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('meta.pending', 0)
            ->assertJsonPath('meta.rejected', 1)
            ->assertJsonPath('data.0.status', 'rejected')
            ->assertJsonPath('data.0.rejection_reason', 'Lease is missing');

        Sanctum::actingAs($admin);
        $detail = $this->getJson('/api/v1/admin/members/'.$tenant->id.'?community_id='.$community->id)
            ->assertOk();
        $row = collect($detail->json('data.units'))->firstWhere('unit_number', '300');
        $this->assertNotNull($row);
        $this->assertSame('Ahmad Landlord', $row['billing_contact']['name'] ?? null);
        $this->assertSame('rejected', $row['landlord_review']['status'] ?? null);
        $this->assertSame('Lease is missing', $row['landlord_review']['rejection_reason'] ?? null);
    }

    public function test_admin_invited_resident_is_approved_without_landlord_review(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $landlord = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $landlord->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $unit = $units->createUnit($community->id, 'A-201');
        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $landlord->id,
            UnitOwnershipOccupancy::RENTED,
            'become_landlord',
        );
        $this->approveOwnership($ownershipId, $admin->id);

        $tenant = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Resident Three']);
        DB::table('profiles')->insert([
            'user_id' => $tenant->id,
            'display_name' => 'resident three',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $units->attachUserToUnit(
            $community->id,
            $tenant->id,
            (int) $unit->id,
            UnitAssignmentService::RESIDENT_PENDING,
            'package',
        );

        $reviewId = (int) DB::table('landlord_membership_reviews')
            ->where('subject_user_id', $tenant->id)
            ->where('unit_id', $unit->id)
            ->value('id');
        $this->assertGreaterThan(0, $reviewId);
        $this->assertSame('pending', DB::table('landlord_membership_reviews')->where('id', $reviewId)->value('status'));

        $units->storeInviteUnitAssignments($community->id, $tenant->id, ['A-201']);

        Sanctum::actingAs($landlord);
        $this->getJson('/api/v1/landlord/advisory-reviews?community_id='.$community->id)
            ->assertOk()
            ->assertJsonPath('meta.pending', 0)
            ->assertJsonPath('meta.approved', 1)
            ->assertJsonPath('data.0.status', 'approved')
            ->assertJsonPath('data.0.admin_invited', true)
            ->assertJsonPath('data.0.unit_number', 'A-201');

        $this->postJson('/api/v1/landlord/advisory-reviews/'.$reviewId, [
            'status' => 'rejected',
            'reason' => 'Not my tenant',
        ])->assertStatus(422);

        $this->assertSame('approved', DB::table('landlord_membership_reviews')->where('id', $reviewId)->value('status'));

        $later = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Later Invite']);
        $units->storeInviteUnitAssignments($community->id, $later->id, ['A-201']);
        $before = DB::table('app_notifications')->where('user_id', $landlord->id)->where('title', 'Tenant request')->count();
        $units->attachUserToUnit(
            $community->id,
            $later->id,
            (int) $unit->id,
            UnitAssignmentService::RESIDENT_PENDING,
            'package',
        );
        $this->assertSame(
            $before,
            DB::table('app_notifications')->where('user_id', $landlord->id)->where('title', 'Tenant request')->count(),
        );
        $this->assertSame(
            'approved',
            DB::table('landlord_membership_reviews')->where('subject_user_id', $later->id)->value('status'),
        );
    }

    public function test_live_here_blocked_when_other_residents_exist(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();
        $landlord = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $landlord->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $unit = $units->createUnit($community->id, '881');
        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $landlord->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($ownershipId, $admin->id);
        $tenant = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $this->approvedResident($tenant, $community, '881', false);

        Sanctum::actingAs($landlord);
        $this->patchJson('/api/v1/landlord/ownerships/'.$ownershipId.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
        ])->assertStatus(422);
        $this->patchJson('/api/v1/landlord/ownerships/'.$ownershipId.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::VACANT,
        ])->assertStatus(422);
        $this->assertSame(UnitOwnershipOccupancy::RENTED, DB::table('unit_ownerships')->where('id', $ownershipId)->value('occupancy'));

        $empty = $units->createUnit($community->id, '882');
        $emptyOwnershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $empty->id,
            $landlord->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($emptyOwnershipId, $admin->id);
        $this->patchJson('/api/v1/landlord/ownerships/'.$emptyOwnershipId.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::VACANT,
        ])->assertStatus(422);
        $this->patchJson('/api/v1/landlord/ownerships/'.$emptyOwnershipId.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
        ])->assertStatus(422);
        $this->assertSame(UnitOwnershipOccupancy::RENTED, DB::table('unit_ownerships')->where('id', $emptyOwnershipId)->value('occupancy'));
    }

    public function test_non_resident_owner_can_open_resident_feed(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();
        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $unit = $units->createUnit($community->id, '882');
        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $owner->id,
            UnitOwnershipOccupancy::VACANT,
        );
        $this->approveOwnership($ownershipId, $admin->id);

        $owner->forceFill(['active_context_community_id' => $community->id])->save();

        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/feed')->assertOk();
        $this->assertSame(
            0,
            DB::table('unit_residents')->where('user_id', $owner->id)->where('status', 'active')->count(),
        );
    }

    public function test_vacant_signup_shows_on_my_units_with_occupancy_and_approval(): void
    {
        ['community' => $community, 'admin' => $admin] = $this->seedCommunity();
        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $package = app(\App\Services\UnitRegistrationPackageService::class)->submitPackage(
            $owner->id,
            $community->id,
            'initial',
            [[
                'unit_number' => '775',
                'is_new_unit' => true,
                'residence_type' => 'homeowner',
                'occupancy' => UnitOwnershipOccupancy::VACANT,
                'utility_bill_url' => '/storage/proofs/utility-775.jpg',
                'ownership_proof_url' => '/storage/proofs/own-775.jpg',
            ]],
        );

        Sanctum::actingAs($owner);
        $pending = $this->getJson('/api/v1/units/mine?community_id='.$community->id)->assertOk();
        $pending->assertJsonPath('units.0.unit_number', '775')
            ->assertJsonPath('units.0.occupancy', 'vacant')
            ->assertJsonPath('units.0.approval_status', 'pending')
            ->assertJsonPath('meta.unit_count', 0);

        app(\App\Services\UnitRegistrationPackageService::class)->approvePackage((int) $package->id, $admin->id);

        $approved = $this->getJson('/api/v1/units/mine?community_id='.$community->id)->assertOk();
        $approved->assertJsonPath('units.0.unit_number', '775')
            ->assertJsonPath('units.0.occupancy', 'vacant')
            ->assertJsonPath('units.0.approval_status', 'approved')
            ->assertJsonPath('meta.unit_count', 0);
        $this->assertSame(
            0,
            DB::table('unit_residents')->where('user_id', $owner->id)->where('status', 'active')->count(),
        );

        $unitId = (int) DB::table('units')->where('unit_number', '775')->value('id');
        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $unitId)->value('billing_contact_user_id'));
    }

    public function test_rented_unit_transfers_billing_to_approved_tenant(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $unit = $units->createUnit($community->id, '450');
        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $owner->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($ownershipId, $admin->id);
        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $unit->id)->value('billing_contact_user_id'));

        $tenant = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $tenant->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $units->attachUserToUnit($community->id, $tenant->id, (int) $unit->id, UnitAssignmentService::RESIDENT_PENDING, 'invite');

        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $unit->id)->value('billing_contact_user_id'));

        $units->attachUserToUnit($community->id, $tenant->id, (int) $unit->id, UnitAssignmentService::RESIDENT_ACTIVE, 'invite');
        $this->assertSame($tenant->id, (int) DB::table('units')->where('id', $unit->id)->value('billing_contact_user_id'));

        $this->assertTrue(app(\App\Services\Landlord\LandlordAccessService::class)->rentedOwnerCannotPay($owner->id, (int) $unit->id));
        $this->assertFalse(app(\App\Services\Landlord\LandlordAccessService::class)->rentedOwnerCannotPay($tenant->id, (int) $unit->id));
    }

    public function test_admin_members_list_includes_landlord_owned_units_when_not_resident(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $vacant = $units->createUnit($community->id, '775');
        $rented = $units->createUnit($community->id, '201');
        foreach ([[$vacant, UnitOwnershipOccupancy::VACANT], [$rented, UnitOwnershipOccupancy::RENTED]] as [$unit, $occupancy]) {
            $ownershipId = app(UnitOwnershipService::class)->claim(
                $community->id,
                (int) $unit->id,
                $owner->id,
                $occupancy,
            );
            $this->approveOwnership($ownershipId, $admin->id);
        }

        Sanctum::actingAs($admin);
        $response = $this->getJson('/api/v1/admin/members?community_id='.$community->id.'&status=approved')
            ->assertOk();

        $row = collect($response->json('data'))->firstWhere('id', $owner->id);
        $this->assertNotNull($row);
        $this->assertCount(2, $row['units'] ?? []);
        $this->assertSame('ownership', $row['units'][0]['association_status'] ?? null);
        $this->assertSame('ownership', $row['units'][1]['association_status'] ?? null);
        $numbers = collect($row['units'])->pluck('unit_number')->sort()->values()->all();
        $this->assertSame(['201', '775'], $numbers);
    }

    public function test_member_occupancy_kind_landlord_until_active_residency(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $liveHere = $units->createUnit($community->id, '002');
        $rented = $units->createUnit($community->id, '201');
        $vacant = $units->createUnit($community->id, '775');

        app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $liveHere->id,
            $owner->id,
            UnitOwnershipOccupancy::LIVE_HERE,
        );
        foreach ([[$rented, UnitOwnershipOccupancy::RENTED], [$vacant, UnitOwnershipOccupancy::VACANT]] as [$unit, $occ]) {
            $ownershipId = app(UnitOwnershipService::class)->claim($community->id, (int) $unit->id, $owner->id, $occ);
            $this->approveOwnership($ownershipId, $admin->id);
        }

        Sanctum::actingAs($admin);
        $row = collect(
            $this->getJson('/api/v1/admin/members?community_id='.$community->id.'&status=approved')
                ->assertOk()
                ->json('data'),
        )->firstWhere('id', $owner->id);
        $this->assertSame('landlord', $row['occupancy_kind'] ?? null);

        $detail = $this->getJson('/api/v1/admin/members/'.$owner->id.'?community_id='.$community->id)
            ->assertOk()
            ->json('data');
        $this->assertSame('landlord', $detail['occupancy_kind'] ?? null);

        $units->attachUserToUnit(
            $community->id,
            $owner->id,
            (int) $liveHere->id,
            UnitAssignmentService::RESIDENT_ACTIVE,
            'ownership',
        );

        $after = $this->getJson('/api/v1/admin/members/'.$owner->id.'?community_id='.$community->id)
            ->assertOk()
            ->json('data');
        $this->assertSame('landlord', $after['occupancy_kind'] ?? null);
    }

    public function test_admin_landlord_claims_queue_excludes_live_here_occupancy(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $liveHere = $units->createUnit($community->id, '002');
        $rented = $units->createUnit($community->id, '201');
        app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $liveHere->id,
            $owner->id,
            UnitOwnershipOccupancy::LIVE_HERE,
        );
        app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $rented->id,
            $owner->id,
            UnitOwnershipOccupancy::RENTED,
        );

        Sanctum::actingAs($admin);
        $numbers = collect(
            $this->getJson('/api/v1/admin/landlord-ownership-claims?status=all')
                ->assertOk()
                ->json('data'),
        )->pluck('unit_number')->all();

        $this->assertNotContains('002', $numbers);
        $this->assertContains('201', $numbers);
    }

    public function test_admin_members_list_hides_pending_unit_request_until_approved(): void
    {
        ['community' => $community, 'admin' => $admin] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $package = app(\App\Services\UnitRegistrationPackageService::class)->submitPackage(
            $owner->id,
            $community->id,
            'initial',
            [[
                'unit_number' => '882',
                'is_new_unit' => true,
                'residence_type' => 'homeowner',
                'occupancy' => UnitOwnershipOccupancy::VACANT,
                'utility_bill_url' => '/storage/proofs/utility-882.jpg',
                'ownership_proof_url' => '/storage/proofs/own-882.jpg',
            ]],
        );

        Sanctum::actingAs($admin);
        $before = $this->getJson('/api/v1/admin/members?community_id='.$community->id.'&status=approved')
            ->assertOk();
        $rowBefore = collect($before->json('data'))->firstWhere('id', $owner->id);
        $this->assertNotNull($rowBefore);
        $this->assertSame([], $rowBefore['units'] ?? []);

        app(\App\Services\UnitRegistrationPackageService::class)->approvePackage((int) $package->id, $admin->id);

        $after = $this->getJson('/api/v1/admin/members?community_id='.$community->id.'&status=approved')
            ->assertOk();
        $rowAfter = collect($after->json('data'))->firstWhere('id', $owner->id);
        $this->assertNotNull($rowAfter);
        $numbers = collect($rowAfter['units'] ?? [])->pluck('unit_number')->all();
        $this->assertContains('882', $numbers);
        $this->assertSame('landlord', $rowAfter['occupancy_kind'] ?? null);
    }

    public function test_admin_members_list_excludes_live_here_landlord_units(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $liveHere = $units->createUnit($community->id, '002');
        $rented = $units->createUnit($community->id, '201');
        foreach ([[$liveHere, UnitOwnershipOccupancy::LIVE_HERE], [$rented, UnitOwnershipOccupancy::RENTED]] as [$unit, $occupancy]) {
            $ownershipId = app(UnitOwnershipService::class)->claim(
                $community->id,
                (int) $unit->id,
                $owner->id,
                $occupancy,
            );
            $this->approveOwnership($ownershipId, $admin->id);
        }

        Sanctum::actingAs($admin);
        $response = $this->getJson('/api/v1/admin/members?community_id='.$community->id.'&status=approved')
            ->assertOk();

        $row = collect($response->json('data'))->firstWhere('id', $owner->id);
        $this->assertNotNull($row);
        $numbers = collect($row['units'] ?? [])->pluck('unit_number')->sort()->values()->all();
        $this->assertSame(['201'], $numbers);
        $this->assertSame('rented', $row['units'][0]['occupancy'] ?? null);
    }

    public function test_vacant_ownership_forces_owner_as_billing_contact(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();

        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $tenant = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        foreach ([$owner, $tenant] as $user) {
            DB::table('community_memberships')->insert([
                'user_id' => $user->id,
                'community_id' => $community->id,
                'role' => 'member',
                'status' => 'approved',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        $unit = $units->createUnit($community->id, '460');
        DB::table('units')->where('id', $unit->id)->update(['billing_contact_user_id' => $tenant->id]);

        $ownershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $unit->id,
            $owner->id,
            UnitOwnershipOccupancy::VACANT,
        );
        $this->approveOwnership($ownershipId, $admin->id);

        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $unit->id)->value('billing_contact_user_id'));
    }

    public function test_billing_contact_follows_vacant_move_out_and_existing_resident(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();
        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Owner']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $owner->forceFill(['active_context_community_id' => $community->id])->save();

        $vacant = $units->createUnit($community->id, 'V-1');
        $vacantOwnershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $vacant->id,
            $owner->id,
            UnitOwnershipOccupancy::VACANT,
            'become_landlord',
            'https://example.test/vacant.pdf',
        );
        $this->approveOwnership($vacantOwnershipId, $admin->id);
        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $vacant->id)->value('billing_contact_user_id'));

        $home = $units->createUnit($community->id, 'H-1');
        $homeOwnershipId = app(UnitOwnershipService::class)->claim(
            $community->id,
            (int) $home->id,
            $owner->id,
            UnitOwnershipOccupancy::LIVE_HERE,
        );
        $this->approveOwnership($homeOwnershipId, $admin->id);
        $units->assignUserToUnitNumber(
            $community->id,
            $owner->id,
            'H-1',
            false,
            false,
            UnitAssignmentService::RESIDENT_ACTIVE,
            'landlord_ownership',
        );
        $units->transferBillingContact($community->id, (int) $home->id, $owner->id);

        Sanctum::actingAs($owner);
        $this->patchJson('/api/v1/landlord/ownerships/'.$homeOwnershipId.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::RENTED,
        ])->assertOk();
        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $home->id)->value('billing_contact_user_id'));

        $first = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'First Resident']);
        $second = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Second Resident']);
        $this->approvedResident($first, $community, 'H-1', false);
        $this->assertSame($first->id, (int) DB::table('units')->where('id', $home->id)->value('billing_contact_user_id'));
        $this->approvedResident($second, $community, 'H-1', false);
        $this->assertSame($first->id, (int) DB::table('units')->where('id', $home->id)->value('billing_contact_user_id'));

        $occupied = $units->createUnit($community->id, 'R-9');
        $sitting = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Sitting Resident']);
        $this->approvedResident($sitting, $community, 'R-9', false);
        $this->assertSame($sitting->id, (int) DB::table('units')->where('id', $occupied->id)->value('billing_contact_user_id'));

        $claim = $this->postJson('/api/v1/landlord/ownership-claims?community_id='.$community->id, [
            'unit_number' => 'R-9',
            'is_new_unit' => false,
            'occupancy' => UnitOwnershipOccupancy::RENTED,
            'proof_url' => 'https://example.test/deed.pdf',
        ])->assertCreated();
        Sanctum::actingAs($admin);
        $this->postJson('/api/v1/admin/landlord-ownership-claims/'.$claim->json('data.ownership_id').'/approve')->assertOk();
        $this->assertSame($sitting->id, (int) DB::table('units')->where('id', $occupied->id)->value('billing_contact_user_id'));

        Sanctum::actingAs($owner);
        $portfolio = $this->getJson('/api/v1/landlord/portfolio?community_id='.$community->id)->assertOk();
        $byNumber = collect($portfolio->json('data.owned_units'))->keyBy('unit_number');
        $this->assertSame($owner->id, $byNumber['V-1']['billing_contact']['id'] ?? null);
        $this->assertSame($first->id, $byNumber['H-1']['billing_contact']['id'] ?? null);
        $this->assertSame($sitting->id, $byNumber['R-9']['billing_contact']['id'] ?? null);

        Sanctum::actingAs($first);
        $mine = $this->getJson('/api/v1/units/mine?community_id='.$community->id)->assertOk();
        $homeRow = collect($mine->json('units'))->firstWhere('unit_number', 'H-1');
        $this->assertSame($first->id, $homeRow['billing_contact']['id'] ?? null);
        $this->assertTrue($homeRow['is_billing_contact'] ?? false);
    }

    public function test_live_here_sets_owner_as_billing_contact_and_transfer_is_per_unit(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();
        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Owner']);
        $roommateA = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Roommate A']);
        $roommateB = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Roommate B']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $unitA = $units->createUnit($community->id, '775');
        $unitB = $units->createUnit($community->id, '776');
        $service = app(UnitOwnershipService::class);
        $ownA = $service->claim($community->id, (int) $unitA->id, $owner->id, UnitOwnershipOccupancy::VACANT);
        $ownB = $service->claim($community->id, (int) $unitB->id, $owner->id, UnitOwnershipOccupancy::VACANT);
        $this->approveOwnership($ownA, $admin->id);
        $this->approveOwnership($ownB, $admin->id);

        Sanctum::actingAs($owner);
        $this->patchJson('/api/v1/landlord/ownerships/'.$ownA.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
        ])->assertOk();
        $this->patchJson('/api/v1/landlord/ownerships/'.$ownB.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
        ])->assertOk();

        foreach ([$unitA, $unitB] as $unit) {
            $this->assertSame($owner->id, (int) DB::table('units')->where('id', $unit->id)->value('billing_contact_user_id'));
            $this->assertDatabaseHas('unit_residents', [
                'unit_id' => $unit->id,
                'user_id' => $owner->id,
                'status' => 'active',
            ]);
        }

        $this->approvedResident($roommateA, $community, '775', false);
        $this->approvedResident($roommateB, $community, '776', false);

        $requestA = $this->postJson('/api/v1/units/mine/billing-contact-transfers', [
            'unit_id' => $unitA->id,
            'nominee_user_id' => $roommateA->id,
        ])->assertCreated()->json('data.id');
        $requestB = $this->postJson('/api/v1/units/mine/billing-contact-transfers', [
            'unit_id' => $unitB->id,
            'nominee_user_id' => $roommateB->id,
        ])->assertCreated()->json('data.id');

        $transfers = app(\App\Services\BillingContactTransferService::class);
        $rowA = $transfers->outgoingFor((int) $unitA->id, $owner->id);
        $rowB = $transfers->outgoingFor((int) $unitB->id, $owner->id);
        $this->assertSame($requestA, $rowA['id'] ?? null);
        $this->assertSame($requestB, $rowB['id'] ?? null);

        $this->getJson('/api/v1/landlord/portfolio?community_id='.$community->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_NOT_ELIGIBLE');

        Sanctum::actingAs($roommateA);
        $this->patchJson('/api/v1/billing-contact-transfers/'.$requestA.'/accept')->assertOk();

        Sanctum::actingAs($roommateB);
        $this->patchJson('/api/v1/billing-contact-transfers/'.$requestB.'/reject')->assertOk();

        $this->assertSame($roommateA->id, (int) DB::table('units')->where('id', $unitA->id)->value('billing_contact_user_id'));
        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $unitB->id)->value('billing_contact_user_id'));
        $this->assertSame(2, DB::table('unit_residents')->where('user_id', $owner->id)->where('status', 'active')->count());

        DB::table('unit_residents')->where('unit_id', $unitB->id)->where('user_id', $owner->id)->update([
            'status' => 'left',
            'left_at' => now(),
        ]);
        DB::table('units')->where('id', $unitB->id)->update(['billing_contact_user_id' => null]);

        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/units/mine?community_id='.$community->id)->assertOk();
        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $unitB->id)->value('billing_contact_user_id'));
        $this->assertDatabaseHas('unit_residents', [
            'unit_id' => $unitB->id,
            'user_id' => $owner->id,
            'status' => 'active',
        ]);
        $this->assertSame($roommateA->id, (int) DB::table('units')->where('id', $unitA->id)->value('billing_contact_user_id'));
    }

    public function test_owner_billing_contact_can_nominate_only_a_resident_of_that_unit(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();
        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Owner']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $home = $units->createUnit($community->id, '775');
        $other = $units->createUnit($community->id, '776');
        $service = app(UnitOwnershipService::class);
        $ownHome = $service->claim($community->id, (int) $home->id, $owner->id, UnitOwnershipOccupancy::VACANT);
        $ownOther = $service->claim($community->id, (int) $other->id, $owner->id, UnitOwnershipOccupancy::VACANT);
        $this->approveOwnership($ownHome, $admin->id);
        $this->approveOwnership($ownOther, $admin->id);

        Sanctum::actingAs($owner);
        $this->patchJson('/api/v1/landlord/ownerships/'.$ownHome.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
        ])->assertOk();
        $this->patchJson('/api/v1/landlord/ownerships/'.$ownOther.'/occupancy', [
            'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
        ])->assertOk();

        $resident = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Unit Resident']);
        $neighbor = User::factory()->create(['role' => 'resident', 'status' => 'active', 'name' => 'Neighbor']);
        $this->approvedResident($resident, $community, '775', false);
        $this->approvedResident($neighbor, $community, '776', false);

        $this->postJson('/api/v1/units/mine/billing-contact-transfers', [
            'unit_id' => $home->id,
            'nominee_user_id' => $neighbor->id,
        ])->assertStatus(422);

        $requestId = $this->postJson('/api/v1/units/mine/billing-contact-transfers', [
            'unit_id' => $home->id,
            'nominee_user_id' => $resident->id,
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($resident);
        $this->patchJson('/api/v1/billing-contact-transfers/'.$requestId.'/reject')->assertOk();

        $this->assertSame($owner->id, (int) DB::table('units')->where('id', $home->id)->value('billing_contact_user_id'));
    }

    public function test_claiming_an_occupied_unit_does_not_change_the_tenant(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();
        $owner = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $owner->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $unit = $units->createUnit($community->id, '201');
        $tenant = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $this->approvedResident($tenant, $community, '201', false);

        Sanctum::actingAs($owner);
        $claim = $this->postJson('/api/v1/landlord/ownership-claims?community_id='.$community->id, [
            'unit_number' => '201',
            'is_new_unit' => false,
            'occupancy' => UnitOwnershipOccupancy::RENTED,
            'proof_url' => 'https://example.test/deed.pdf',
        ])->assertCreated();

        $ownershipId = (int) $claim->json('data.ownership_id');
        $this->assertDatabaseHas('unit_residents', [
            'unit_id' => $unit->id,
            'user_id' => $tenant->id,
            'status' => 'active',
        ]);

        Sanctum::actingAs($admin);
        $this->postJson('/api/v1/admin/landlord-ownership-claims/'.$ownershipId.'/reject', [
            'reason' => 'Proof does not match',
        ])->assertOk();

        $this->assertDatabaseHas('unit_residents', [
            'unit_id' => $unit->id,
            'user_id' => $tenant->id,
            'status' => 'active',
        ]);
        $this->assertSame('rejected', DB::table('unit_ownerships')->where('id', $ownershipId)->value('status'));

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/landlord/ownership-claims?community_id='.$community->id, [
            'unit_number' => '201',
            'is_new_unit' => false,
            'occupancy' => UnitOwnershipOccupancy::RENTED,
            'proof_url' => 'https://example.test/deed.pdf',
        ])->assertCreated();

        Sanctum::actingAs($admin);
        $this->postJson('/api/v1/admin/landlord-ownership-claims/'.$ownershipId.'/approve')->assertOk();

        $this->assertDatabaseHas('unit_residents', [
            'unit_id' => $unit->id,
            'user_id' => $tenant->id,
            'status' => 'active',
        ]);
        $this->assertSame('approved', DB::table('unit_ownerships')->where('id', $ownershipId)->value('status'));
    }

    public function test_landlord_access_does_not_carry_between_communities(): void
    {
        ['community' => $rentedCommunity, 'admin' => $rentedAdmin, 'units' => $rentedUnits] = $this->seedCommunity('Rented Community');
        ['community' => $tenantCommunity] = $this->seedCommunity('Tenant Community');
        ['community' => $homeCommunity, 'admin' => $homeAdmin] = $this->seedCommunity('Owner Occupied Community');

        $user = User::factory()->create(['role' => 'resident', 'status' => 'active']);

        DB::table('community_memberships')->insert([
            'user_id' => $user->id,
            'community_id' => $rentedCommunity->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $rentedUnit = $rentedUnits->createUnit($rentedCommunity->id, '201');
        $rentedOwnership = app(UnitOwnershipService::class)->claim(
            $rentedCommunity->id,
            (int) $rentedUnit->id,
            $user->id,
            UnitOwnershipOccupancy::RENTED,
        );
        $this->approveOwnership($rentedOwnership, $rentedAdmin->id);

        $this->approvedResident($user, $tenantCommunity, '12');

        $homeUnitId = $this->approvedResident($user, $homeCommunity, '775');
        $homeOwnership = app(UnitOwnershipService::class)->claim(
            $homeCommunity->id,
            $homeUnitId,
            $user->id,
            UnitOwnershipOccupancy::LIVE_HERE,
        );
        $this->approveOwnership($homeOwnership, $homeAdmin->id);

        $user->forceFill(['active_context_community_id' => $rentedCommunity->id])->save();
        Sanctum::actingAs($user->fresh());

        $this->getJson('/api/v1/landlord/access?community_id='.$rentedCommunity->id)
            ->assertOk()
            ->assertJsonPath('data.community_id', $rentedCommunity->id)
            ->assertJsonPath('data.landlord_dashboard', true)
            ->assertJsonPath('data.owner_occupied_only', false);

        $this->getJson('/api/v1/landlord/access?community_id='.$tenantCommunity->id)
            ->assertOk()
            ->assertJsonPath('data.landlord_dashboard', false)
            ->assertJsonPath('data.owner_occupied_only', false);

        $this->getJson('/api/v1/landlord/access?community_id='.$homeCommunity->id)
            ->assertOk()
            ->assertJsonPath('data.landlord_dashboard', false)
            ->assertJsonPath('data.owner_occupied_only', true);

        $this->getJson('/api/v1/landlord/portfolio?community_id='.$tenantCommunity->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_COMMUNITY_MISMATCH');

        $this->getJson('/api/v1/landlord/portfolio?community_id='.$rentedCommunity->id)
            ->assertOk()
            ->assertJsonPath('data.access.landlord_dashboard', true);

        $user->forceFill(['active_context_community_id' => $homeCommunity->id])->save();
        Sanctum::actingAs($user->fresh());

        $this->getJson('/api/v1/landlord/portfolio?community_id='.$homeCommunity->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_NOT_ELIGIBLE');
        $this->getJson('/api/v1/landlord/portfolio?community_id='.$rentedCommunity->id)
            ->assertForbidden()
            ->assertJsonPath('code', 'LANDLORD_COMMUNITY_MISMATCH');

        $this->assertSame(
            'resident',
            app(\App\Services\Landlord\LandlordAccessService::class)->dashboardRoleFor($user->fresh()),
        );

        $user->forceFill(['active_context_community_id' => $rentedCommunity->id])->save();
        $this->assertSame(
            'landlord',
            app(\App\Services\Landlord\LandlordAccessService::class)->dashboardRoleFor($user->fresh()),
        );
    }

    public function test_last_eligible_unit_moved_into_ends_landlord_session(): void
    {
        ['community' => $community, 'admin' => $admin, 'units' => $units] = $this->seedCommunity();
        $landlord = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        DB::table('community_memberships')->insert([
            'user_id' => $landlord->id,
            'community_id' => $community->id,
            'role' => 'member',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $kept = $units->createUnit($community->id, '901');
        $ending = $units->createUnit($community->id, '902');
        $ownerships = app(UnitOwnershipService::class);
        $keptId = $ownerships->claim($community->id, (int) $kept->id, $landlord->id, UnitOwnershipOccupancy::VACANT);
        $endingId = $ownerships->claim($community->id, (int) $ending->id, $landlord->id, UnitOwnershipOccupancy::VACANT);
        $this->approveOwnership($keptId, $admin->id);
        $this->approveOwnership($endingId, $admin->id);
        $landlord->forceFill(['active_context_community_id' => $community->id])->save();

        $token = $landlord->createToken('landlord-phone')->plainTextToken;
        $this->withToken($token)
            ->patchJson('/api/v1/landlord/ownerships/'.$endingId.'/occupancy', [
                'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
            ])
            ->assertOk()
            ->assertJsonPath('landlord_access_revoked', false)
            ->assertJsonPath('data.access.landlord_dashboard', true);

        $this->withToken($token)
            ->getJson('/api/v1/landlord/portfolio')
            ->assertOk();

        $this->withToken($token)
            ->patchJson('/api/v1/landlord/ownerships/'.$keptId.'/occupancy', [
                'occupancy' => UnitOwnershipOccupancy::LIVE_HERE,
            ])
            ->assertOk()
            ->assertJsonPath('landlord_access_revoked', true);

        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $landlord->id)->count());
        $this->app['auth']->forgetGuards();
        $this->withToken($token)
            ->getJson('/api/v1/landlord/portfolio')
            ->assertUnauthorized();

        $this->assertSame(
            'resident',
            app(\App\Services\Landlord\LandlordAccessService::class)->dashboardRoleFor($landlord->fresh()),
        );
    }
}