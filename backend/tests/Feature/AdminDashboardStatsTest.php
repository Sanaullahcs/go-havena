<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityMembership;
use App\Models\InviteCode;
use App\Models\Region;
use App\Models\User;
use App\Services\UnitRegistrationPackageService;
use App\Services\UserActingContextService;
use Database\Seeders\SystemAdminSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminDashboardStatsTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_resident_counts_exclude_community_admin_memberships(): void
    {
        $this->seed(SystemAdminSeeder::class);
        Sanctum::actingAs(User::query()->where('email', 'admin@havena.app')->firstOrFail());

        $region = Region::query()->create([
            'title'       => 'Cairo Metro',
            'area'        => 'Cairo',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Oak Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $communityAdmin = User::factory()->create([
            'role'                   => 'community_admin',
            'community_admin_status' => 'approved',
            'status'                 => 'active',
        ]);

        $resident = User::factory()->create([
            'role'   => 'resident',
            'status' => 'active',
        ]);

        CommunityMembership::query()->create([
            'user_id'      => $communityAdmin->id,
            'community_id' => $community->id,
            'role'         => 'admin',
            'status'       => 'approved',
        ]);

        CommunityMembership::query()->create([
            'user_id'      => $resident->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'approved',
        ]);

        $response = $this->getJson('/api/v1/admin/dashboard/stats');

        $response->assertOk();
        $stats = $response->json('data.stats');

        $this->assertSame(1, $stats['total_members']);
        $this->assertSame(1, $stats['approved_community_admins']);
        $this->assertIsArray($response->json('data.top_communities_by_members'));
    }

    public function test_dashboard_shows_zero_residents_when_only_community_admins_exist(): void
    {
        $this->seed(SystemAdminSeeder::class);
        Sanctum::actingAs(User::query()->where('email', 'admin@havena.app')->firstOrFail());

        $region = Region::query()->create([
            'title'       => 'Cairo Metro',
            'area'        => 'Cairo',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Oak Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $communityAdmin = User::factory()->create([
            'role'                   => 'community_admin',
            'community_admin_status' => 'approved',
            'status'                 => 'active',
        ]);

        CommunityMembership::query()->create([
            'user_id'      => $communityAdmin->id,
            'community_id' => $community->id,
            'role'         => 'admin',
            'status'       => 'approved',
        ]);

        $response = $this->getJson('/api/v1/admin/dashboard/stats');

        $response->assertOk();
        $stats = $response->json('data.stats');

        $this->assertSame(0, $stats['total_members']);
        $this->assertSame(0, $stats['pending_members']);
        $this->assertSame(1, $stats['approved_community_admins']);
    }

    public function test_dashboard_published_notices_excludes_events_and_alerts(): void
    {
        $this->seed(SystemAdminSeeder::class);
        Sanctum::actingAs(User::query()->where('email', 'admin@havena.app')->firstOrFail());

        $region = Region::query()->create([
            'title'       => 'Cairo Metro',
            'area'        => 'Cairo',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Oak Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $admin = User::factory()->create([
            'role'   => 'community_admin',
            'status' => 'active',
        ]);

        $now = now();

        \Illuminate\Support\Facades\DB::table('notices')->insert([
            [
                'community_id'  => $community->id,
                'author_id'     => $admin->id,
                'title'         => 'Pool hours',
                'body'          => 'Opens at 8 AM',
                'category'      => 'general',
                'status'        => 'published',
                'review_status' => 'approved',
                'published_at'  => $now,
                'created_at'    => $now,
                'updated_at'    => $now,
            ],
            [
                'community_id'  => $community->id,
                'author_id'     => $admin->id,
                'title'         => 'Finance reminder',
                'body'          => 'Pay dues',
                'category'      => 'finance',
                'status'        => 'published',
                'review_status' => 'approved',
                'published_at'  => $now,
                'created_at'    => $now,
                'updated_at'    => $now,
            ],
            [
                'community_id'  => $community->id,
                'author_id'     => $admin->id,
                'title'         => 'Block party',
                'body'          => 'Bring snacks',
                'category'      => 'event',
                'status'        => 'published',
                'review_status' => 'approved',
                'published_at'  => $now,
                'created_at'    => $now,
                'updated_at'    => $now,
            ],
            [
                'community_id'  => $community->id,
                'author_id'     => $admin->id,
                'title'         => 'Power outage',
                'body'          => 'Stay indoors',
                'category'      => 'emergency',
                'status'        => 'published',
                'review_status' => 'approved',
                'published_at'  => $now,
                'created_at'    => $now,
                'updated_at'    => $now,
            ],
        ]);

        $response = $this->getJson('/api/v1/admin/dashboard/stats');

        $response->assertOk();
        $this->assertSame(2, $response->json('data.stats.published_notices'));
    }

    public function test_community_admin_dashboard_is_scoped_to_their_community(): void
    {
        config(['billing.enabled' => false, 'billing.enforce' => false]);

        $region = Region::query()->create([
            'title'       => 'Pakistan - Lahore',
            'area'        => 'Lahore',
            'state'       => 'Punjab',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Opus Luxury Apartments',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $other = Community::query()->create([
            'name'          => 'Other Society',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $admin = User::factory()->create([
            'role'                   => 'community_admin',
            'community_admin_status' => 'approved',
            'status'                 => 'active',
        ]);
        CommunityMembership::query()->create([
            'user_id'      => $admin->id,
            'community_id' => $community->id,
            'role'         => 'admin',
            'status'       => 'approved',
        ]);

        $approved = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $pending = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        CommunityMembership::query()->create([
            'user_id'      => $approved->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'approved',
        ]);
        CommunityMembership::query()->create([
            'user_id'      => $pending->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'pending',
        ]);

        $otherResident = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        CommunityMembership::query()->create([
            'user_id'      => $otherResident->id,
            'community_id' => $other->id,
            'role'         => 'member',
            'status'       => 'pending',
        ]);

        $unrelatedOnboarding = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        $this->assertDatabaseMissing('community_memberships', ['user_id' => $unrelatedOnboarding->id]);

        User::factory()->count(3)->create([
            'role'                   => 'community_admin',
            'community_admin_status' => 'pending',
            'status'                 => 'active',
        ]);

        Sanctum::actingAs($admin);
        $response = $this->getJson('/api/v1/admin/dashboard/stats');
        $response->assertOk();
        $stats = $response->json('data.stats');

        $this->assertSame($community->id, $response->json('data.scope.community_id'));
        $this->assertSame(1, $stats['total_members']);
        $this->assertSame(1, $stats['pending_members']);
        $this->assertSame(0, $stats['invitation_sent_members']);
        $this->assertSame(0, $stats['onboarding_members']);
        $this->assertSame(1, $stats['pending_approval_total']);

        $status = collect($response->json('data.member_status'))->pluck('count', 'status');
        $this->assertSame(1, (int) $status->get('approved'));
        $this->assertSame(1, (int) $status->get('pending'));
        $this->assertSame(0, (int) $status->get('invitation_sent'));
        $this->assertSame(0, (int) $status->get('onboarding'));
    }

    public function test_dashboard_total_members_excludes_invitation_sent_residents(): void
    {
        config(['billing.enabled' => false, 'billing.enforce' => false]);

        $region = Region::query()->create([
            'title'       => 'Invite Metro',
            'area'        => 'Area',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Invite Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $admin = User::factory()->create([
            'role'                   => 'community_admin',
            'community_admin_status' => 'approved',
            'status'                 => 'active',
        ]);
        CommunityMembership::query()->create([
            'user_id'      => $admin->id,
            'community_id' => $community->id,
            'role'         => 'admin',
            'status'       => 'approved',
        ]);

        $active = User::factory()->create(['role' => 'resident', 'status' => 'active']);
        CommunityMembership::query()->create([
            'user_id'      => $active->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'approved',
        ]);

        for ($i = 0; $i < 6; $i++) {
            $invited = User::factory()->unverified()->create([
                'role'   => 'resident',
                'status' => 'active',
            ]);
            InviteCode::query()->create([
                'community_id'     => $community->id,
                'code'             => 'INVITE'.$i.str_repeat('X', 4),
                'created_by'       => $admin->id,
                'invited_user_id'  => $invited->id,
                'max_uses'         => 1,
                'used_count'       => 0,
            ]);
        }

        Sanctum::actingAs($admin);
        $response = $this->getJson('/api/v1/admin/dashboard/stats');
        $response->assertOk();
        $stats = $response->json('data.stats');

        $this->assertSame(1, $stats['total_members']);
        $this->assertSame(6, $stats['invitation_sent_members']);
    }

    public function test_mobile_dashboard_returns_lightweight_payload(): void
    {
        $this->seed(SystemAdminSeeder::class);
        Sanctum::actingAs(User::query()->where('email', 'admin@havena.app')->firstOrFail());

        $response = $this->getJson('/api/v1/admin/dashboard/stats?mobile=1');

        $response->assertOk();
        $response->assertJsonStructure([
            'data' => [
                'scope' => ['community_id', 'label'],
                'stats' => [
                    'total_members',
                    'pending_members',
                    'active_listings',
                    'pending_listings',
                    'pending_bookings',
                    'pending_businesses',
                    'pending_approval_total',
                ],
                'pending_actions',
                'generated_at',
            ],
        ]);

        $this->assertArrayNotHasKey('activity_chart', $response->json('data'));
        $this->assertArrayNotHasKey('top_communities_by_members', $response->json('data'));
    }

    public function test_dashboard_pending_member_phone_uses_national_format(): void
    {
        $this->seed(SystemAdminSeeder::class);
        Sanctum::actingAs(User::query()->where('email', 'admin@havena.app')->firstOrFail());

        $region = Region::query()->create([
            'title'       => 'Cairo Metro',
            'area'        => 'Cairo',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Oak Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $resident = User::factory()->create([
            'name'   => 'Dana Resident',
            'role'   => 'resident',
            'status' => 'active',
            'phone'  => '+15555550100',
        ]);

        CommunityMembership::query()->create([
            'user_id'      => $resident->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'pending',
        ]);

        $response = $this->getJson('/api/v1/admin/dashboard/stats');

        $response->assertOk();
        $pending = collect($response->json('data.pending_actions'))
            ->firstWhere('type', 'membership');

        $this->assertNotNull($pending);
        $this->assertSame('Dana Resident', $pending['title']);
        $this->assertSame('(555) 555-0100', $pending['detail']);
        $this->assertStringNotContainsString('+15555550100', (string) $pending['detail']);
    }

    public function test_community_dashboard_pending_queue_includes_amenity_and_booking_reviews(): void
    {
        config(['billing.enabled' => false, 'billing.enforce' => false]);

        $region = Region::query()->create([
            'title'       => 'Property Metro',
            'area'        => 'Area',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Property Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $admin = User::factory()->create([
            'role'                   => 'community_admin',
            'community_admin_status' => 'approved',
            'status'                 => 'active',
        ]);

        $resident = User::factory()->create([
            'role'   => 'resident',
            'status' => 'active',
            'name'   => 'Resident Review',
        ]);

        CommunityMembership::query()->create([
            'user_id'      => $admin->id,
            'community_id' => $community->id,
            'role'         => 'admin',
            'status'       => 'approved',
        ]);

        CommunityMembership::query()->create([
            'user_id'      => $resident->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'approved',
        ]);

        $staffAmenityId = \Illuminate\Support\Facades\DB::table('amenities')->insertGetId([
            'community_id'  => $community->id,
            'created_by'    => $admin->id,
            'name'          => 'Pet Park',
            'status'        => 'bookable',
            'review_status' => 'approved',
            'capacity'      => 10,
            'created_at'    => now(),
            'updated_at'    => now(),
        ]);

        \Illuminate\Support\Facades\DB::table('bookings')->insert([
            'amenity_id' => $staffAmenityId,
            'user_id'    => $resident->id,
            'date'       => now()->addDay()->toDateString(),
            'time_slot'  => '10:00 AM - 11:00 AM',
            'status'     => 'pending',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        \Illuminate\Support\Facades\DB::table('amenities')->insert([
            'community_id'  => $community->id,
            'created_by'    => $resident->id,
            'name'          => 'Resident Gym',
            'status'        => 'bookable',
            'review_status' => 'pending',
            'capacity'      => 8,
            'created_at'    => now(),
            'updated_at'    => now(),
        ]);

        Sanctum::actingAs($admin);
        $response = $this->getJson('/api/v1/admin/dashboard/stats');
        $response->assertOk();

        $stats = $response->json('data.stats');
        $this->assertSame(1, $stats['pending_bookings']);
        $this->assertSame(1, $stats['pending_amenity_reviews']);
        $this->assertGreaterThanOrEqual(2, $stats['pending_approval_total']);

        $types = collect($response->json('data.pending_actions'))->pluck('type');
        $this->assertTrue($types->contains('booking'));
        $this->assertTrue($types->contains('amenity_review'));
    }

    public function test_upcoming_events_count_published_events_that_have_not_started(): void
    {
        $this->seed(SystemAdminSeeder::class);
        Sanctum::actingAs(User::query()->where('email', 'admin@havena.app')->firstOrFail());

        $region = Region::query()->create([
            'title'       => 'Cairo Metro',
            'area'        => 'Cairo',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Oak Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $admin = User::factory()->create([
            'role'   => 'community_admin',
            'status' => 'active',
        ]);

        $now = now();
        $rows = [
            [
                'title' => 'Block party',
                'category' => 'event',
                'status' => 'published',
                'event_date' => $now->copy()->addDays(3)->toDateString(),
                'event_time' => '10:00',
                'event_time_end' => '12:00',
            ],
            // Started earlier today but not ended — must not count as upcoming.
            [
                'title' => 'Ongoing mixer',
                'category' => 'event',
                'status' => 'published',
                'event_date' => $now->toDateString(),
                'event_time' => $now->copy()->subHour()->format('H:i'),
                'event_time_end' => $now->copy()->addHours(2)->format('H:i'),
            ],
            [
                'title' => 'Past picnic',
                'category' => 'event',
                'status' => 'published',
                'event_date' => $now->copy()->subDays(3)->toDateString(),
                'event_time' => '10:00',
                'event_time_end' => '12:00',
            ],
            [
                'title' => 'Draft social',
                'category' => 'event',
                'status' => 'draft',
                'event_date' => $now->copy()->addDays(4)->toDateString(),
                'event_time' => '10:00',
                'event_time_end' => '12:00',
            ],
            [
                'title' => 'Pool hours',
                'category' => 'general',
                'status' => 'published',
                'event_date' => null,
                'event_time' => null,
                'event_time_end' => null,
            ],
        ];

        foreach ($rows as $row) {
            \Illuminate\Support\Facades\DB::table('notices')->insert([
                'community_id'  => $community->id,
                'author_id'     => $admin->id,
                'title'         => $row['title'],
                'body'          => 'Details',
                'category'      => $row['category'],
                'status'        => $row['status'],
                'review_status' => 'approved',
                'event_date'    => $row['event_date'],
                'event_time'    => $row['event_time'],
                'event_time_end'=> $row['event_time_end'],
                'published_at'  => $now,
                'created_at'    => $now,
                'updated_at'    => $now,
            ]);
        }

        $response = $this->getJson('/api/v1/admin/dashboard/stats');

        $response->assertOk();
        $this->assertSame(1, $response->json('data.stats.upcoming_events'));
        $this->assertSame(1, $response->json('data.stats.published_notices'));
    }

    public function test_first_signup_is_one_resident_review_and_addon_stays_separate(): void
    {
        config(['billing.enabled' => false, 'billing.enforce' => false]);

        $region = Region::query()->create([
            'title'       => 'Signup Metro',
            'area'        => 'Area',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'First Signup Towers',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $admin = User::factory()->create([
            'role'                   => 'community_admin',
            'community_admin_status' => 'approved',
            'status'                 => 'active',
        ]);
        CommunityMembership::query()->create([
            'user_id'      => $admin->id,
            'community_id' => $community->id,
            'role'         => 'admin',
            'status'       => 'approved',
        ]);

        $newResident = User::factory()->create([
            'role'   => 'resident',
            'status' => 'active',
            'name'   => 'New Resident',
        ]);
        CommunityMembership::query()->create([
            'user_id'      => $newResident->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'pending',
        ]);

        $initialId = DB::table('unit_registration_packages')->insertGetId([
            'community_id' => $community->id,
            'user_id'      => $newResident->id,
            'kind'         => UnitRegistrationPackageService::KIND_INITIAL,
            'status'       => UnitRegistrationPackageService::STATUS_PENDING,
            'created_at'   => now(),
            'updated_at'   => now(),
        ]);
        $initialItemId = DB::table('unit_registration_package_items')->insertGetId([
            'package_id'             => $initialId,
            'unit_number'            => '101',
            'unit_number_normalized' => '101',
            'is_new_unit'            => true,
            'residence_type'         => 'homeowner',
            'status'                 => UnitRegistrationPackageService::STATUS_PENDING,
            'created_at'             => now(),
            'updated_at'             => now(),
        ]);
        DB::table('unit_proof_documents')->insert([
            'community_id'    => $community->id,
            'user_id'         => $newResident->id,
            'package_item_id' => $initialItemId,
            'kind'            => 'utility_bill',
            'file_url'        => '/storage/utility-bills/signup.png',
            'review_status'   => 'pending',
            'created_at'      => now(),
            'updated_at'      => now(),
        ]);

        $approvedResident = User::factory()->create([
            'role'   => 'resident',
            'status' => 'active',
            'name'   => 'Approved Resident',
        ]);
        CommunityMembership::query()->create([
            'user_id'      => $approvedResident->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'approved',
        ]);
        $addonId = DB::table('unit_registration_packages')->insertGetId([
            'community_id' => $community->id,
            'user_id'      => $approvedResident->id,
            'kind'         => UnitRegistrationPackageService::KIND_ADDON,
            'status'       => UnitRegistrationPackageService::STATUS_PENDING,
            'created_at'   => now(),
            'updated_at'   => now(),
        ]);
        DB::table('unit_registration_package_items')->insert([
            'package_id'             => $addonId,
            'unit_number'            => '202',
            'unit_number_normalized' => '202',
            'is_new_unit'            => true,
            'residence_type'         => 'tenant',
            'status'                 => UnitRegistrationPackageService::STATUS_PENDING,
            'created_at'             => now(),
            'updated_at'             => now(),
        ]);

        Sanctum::actingAs($admin);
        $response = $this->getJson('/api/v1/admin/dashboard/stats');
        $response->assertOk();

        $actions = collect($response->json('data.pending_actions'));
        $residentReviews = $actions
            ->where('type', 'membership')
            ->where('user_id', $newResident->id)
            ->values();
        $this->assertCount(1, $residentReviews);
        $this->assertSame('101', $residentReviews[0]['units'][0]['unit_number']);
        $this->assertSame('homeowner', $residentReviews[0]['units'][0]['residence_type']);
        $this->assertStringContainsString(
            '/storage/utility-bills/signup.png',
            $residentReviews[0]['units'][0]['documents'][0]['file_url'],
        );
        $this->assertStringContainsString('101', (string) $residentReviews[0]['detail']);
        $this->assertCount(
            0,
            $actions->where('type', 'unit_registration')->where('user_id', $newResident->id),
        );

        $addonReviews = $actions->where('type', 'unit_registration')->where('id', $addonId)->values();
        $this->assertCount(1, $addonReviews);
        $this->assertStringContainsString('Additional unit', (string) $addonReviews[0]['detail']);
        $this->assertStringContainsString('202', (string) $addonReviews[0]['detail']);

        $this->assertSame(1, $response->json('data.stats.pending_members'));
        $this->assertSame(1, $response->json('data.stats.pending_unit_requests'));
        $this->assertSame(2, $response->json('data.stats.pending_approval_total'));

        $packages = $this->getJson('/api/v1/admin/unit-registration-packages?status=pending');
        $packages->assertOk();
        $packageIds = collect($packages->json('data'))->pluck('id')->all();
        $this->assertNotContains($initialId, $packageIds);
        $this->assertContains($addonId, $packageIds);

        $this->patchJson("/api/v1/admin/members/{$newResident->id}/reject", [
            'reason' => 'Documents are incomplete',
        ])->assertOk();

        $this->assertDatabaseHas('unit_registration_packages', [
            'id'     => $initialId,
            'status' => UnitRegistrationPackageService::STATUS_REJECTED,
        ]);

        $afterReject = collect($this->getJson('/api/v1/admin/dashboard/stats')->json('data.pending_actions'));
        $this->assertCount(
            0,
            $afterReject->where('user_id', $newResident->id),
        );
        $this->assertCount(1, $afterReject->where('type', 'unit_registration')->where('id', $addonId));
    }

    public function test_dashboard_activity_names_who_switched_community_and_where(): void
    {
        $this->seed(SystemAdminSeeder::class);

        $region = Region::query()->create([
            'title'       => 'Switch Metro',
            'area'        => 'Cairo',
            'state'       => 'EG',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $oak = Community::query()->create([
            'name'          => 'Oak Valley Switch',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);
        $palm = Community::query()->create([
            'name'          => 'Palm Residences Switch',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);
        $cedar = Community::query()->create([
            'name'          => 'Cedar Court Switch',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $alex = User::factory()->create([
            'name'                         => 'Alex Rivera',
            'role'                         => 'resident',
            'status'                       => 'active',
            'active_context_community_id'  => $oak->id,
        ]);
        $sam = User::factory()->create([
            'name'   => 'Sam Cole',
            'role'   => 'resident',
            'status' => 'active',
        ]);

        foreach ([$oak, $palm] as $community) {
            CommunityMembership::query()->create([
                'user_id'      => $alex->id,
                'community_id' => $community->id,
                'role'         => 'member',
                'status'       => 'approved',
            ]);
        }
        $this->attachActiveUnit($alex->id, $oak->id, '101');
        $this->attachActiveUnit($alex->id, $palm->id, '202');
        $this->attachActiveUnit($sam->id, $cedar->id, '14');

        DB::table('activity_logs')->insert([
            'log_type'     => 'user',
            'user_id'      => $sam->id,
            'action'       => 'switched_community',
            'description'  => 'Switched active community',
            'entity_type'  => 'Community',
            'entity_id'    => $cedar->id,
            'community_id' => $cedar->id,
            'severity'     => 'info',
            'meta'         => json_encode(['community_id' => $cedar->id, 'module' => 'Auth']),
            'created_at'   => now()->subHours(5),
            'updated_at'   => now()->subHours(5),
        ]);

        Sanctum::actingAs($alex);
        UserActingContextService::switchCommunity($alex->fresh(), $palm->id);

        DB::table('activity_logs')->insert([
            'log_type'     => 'user',
            'user_id'      => $alex->id,
            'action'       => 'login',
            'description'  => 'Signed in to Havena',
            'community_id' => $palm->id,
            'ip_address'   => '203.0.113.10',
            'user_agent'   => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'severity'     => 'info',
            'meta'         => json_encode(['channel' => 'web-admin', 'module' => 'Auth']),
            'created_at'   => now()->subMinutes(3),
            'updated_at'   => now()->subMinutes(3),
        ]);
        DB::table('activity_logs')->insert([
            'log_type'     => 'user',
            'user_id'      => $alex->id,
            'action'       => 'password_reset',
            'description'  => 'Password reset requested',
            'community_id' => $palm->id,
            'severity'     => 'info',
            'created_at'   => now()->subMinute(),
            'updated_at'   => now()->subMinute(),
        ]);

        $this->assertDatabaseHas('activity_logs', [
            'user_id'     => $alex->id,
            'action'      => 'switched_community',
            'description' => 'Alex Rivera (Resident) switched from Oak Valley Switch to Palm Residences Switch · Unit 202',
        ]);

        Sanctum::actingAs(User::query()->where('email', 'admin@havena.app')->firstOrFail());
        $response = $this->getJson('/api/v1/admin/dashboard/stats');
        $response->assertOk();

        $feed = collect($response->json('data.studio.activity_feed'));
        $alexRow = $feed->firstWhere('user_name', 'Alex Rivera');
        $samRow = $feed->firstWhere('user_name', 'Sam Cole');

        $this->assertNotNull($alexRow);
        $this->assertSame('resident', $alexRow['user_role']);
        $this->assertSame('Resident', $alexRow['user_role_label']);
        $this->assertSame('Oak Valley Switch', $alexRow['from_community_name']);
        $this->assertSame('Palm Residences Switch', $alexRow['to_community_name']);
        $this->assertSame('202', $alexRow['unit_number']);
        $this->assertSame('Switched from Oak Valley Switch to Palm Residences Switch · Unit 202', $alexRow['activity']);
        $this->assertSame('Alex Rivera (Resident) switched from Oak Valley Switch to Palm Residences Switch · Unit 202', $alexRow['description']);
        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/', (string) $alexRow['created_at']);

        $this->assertNotNull($samRow);
        $this->assertSame('Resident', $samRow['user_role_label']);
        $this->assertNull($samRow['from_community_name']);
        $this->assertSame('Cedar Court Switch', $samRow['to_community_name']);
        $this->assertSame('14', $samRow['unit_number']);
        $this->assertSame('Switched to Cedar Court Switch · Unit 14', $samRow['activity']);
        $this->assertSame('Sam Cole (Resident) switched to Cedar Court Switch · Unit 14', $samRow['description']);
        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/', (string) $samRow['created_at']);

        $login = $feed->firstWhere('action', 'login');
        $this->assertNotNull($login);
        $this->assertSame('Alex Rivera', $login['user_name']);
        $this->assertSame('Signed in to Palm Residences Switch · Unit 202', $login['activity']);
        $this->assertSame('Chrome on Windows · 203.0.113.10', $login['origin']);
        $this->assertSame('Web admin', $login['channel']);
        $this->assertSame(
            'Alex Rivera (Resident) signed in to Palm Residences Switch · Unit 202 from Chrome on Windows · 203.0.113.10',
            $login['description'],
        );
        $this->assertNull($feed->firstWhere('action', 'password_reset'));

        $recent = collect($response->json('data.recent_activity'));
        $this->assertSame(
            'Alex Rivera (Resident) switched from Oak Valley Switch to Palm Residences Switch · Unit 202',
            $recent->firstWhere('user_name', 'Alex Rivera')['description'] ?? null,
        );
    }

    private function attachActiveUnit(int $userId, int $communityId, string $unitNumber): void
    {
        $unitId = DB::table('units')->insertGetId([
            'community_id'           => $communityId,
            'unit_number'            => $unitNumber,
            'unit_number_normalized' => $unitNumber,
            'kind'                   => 'residential',
            'status'                 => 'active',
            'created_at'             => now(),
            'updated_at'             => now(),
        ]);

        DB::table('unit_residents')->insert([
            'unit_id'      => $unitId,
            'community_id' => $communityId,
            'user_id'      => $userId,
            'status'       => 'active',
            'joined_at'    => now(),
            'created_at'   => now(),
            'updated_at'   => now(),
        ]);
    }
}
