<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\EmailOtp;
use App\Models\Region;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AuthOtpTest extends TestCase
{
    use RefreshDatabase;

    public function test_signup_otp_request_and_verify_flow(): void
    {
        $email = 'resident.signup@example.com';

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
        ])->assertStatus(202)
            ->assertJsonPath('data.email', $email);

        $response = $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertOk();

        $response->assertJsonStructure(['token', 'user' => ['id', 'uuid', 'email', 'phone', 'profile', 'memberships']]);
        $response->assertJsonPath('user.role', 'resident');
        $response->assertJsonPath('user.email', $email);
        $response->assertJsonPath('user.phone', null);

        $token = $response->json('token');

        $this->withToken($token)
            ->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('data.email', $email);

        $this->assertDatabaseHas('users', [
            'email' => $email,
            'phone' => null,
            'role' => 'resident',
        ]);
        $this->assertDatabaseMissing('users', [
            'email' => 'residentsignup@phone.havena.local',
        ]);
    }

    public function test_admin_signup_creates_pending_community_admin(): void
    {
        $email = 'community.admin.signup@example.com';

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
        ])->assertStatus(202);

        $response = $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'admin',
        ])->assertOk();

        $response->assertJsonPath('user.role', 'community_admin');
        $response->assertJsonPath('user.community_admin_status', 'pending');
        $response->assertJsonPath('user.email', $email);
    }

    public function test_signup_can_resume_an_abandoned_community_admin(): void
    {
        $email = 'abandoned.admin@example.com';

        User::factory()->create([
            'name' => '',
            'email' => $email,
            'phone' => null,
            'email_verified_at' => now(),
            'role' => 'community_admin',
            'community_admin_status' => 'pending',
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
            'portal' => 'community_admin_dashboard',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'admin',
            'portal' => 'community_admin_dashboard',
        ])->assertOk()
            ->assertJsonPath('user.email', $email)
            ->assertJsonPath('user.role', 'community_admin')
            ->assertJsonPath('user.community_admin_status', 'pending');
    }

    public function test_signup_rejects_existing_verified_user(): void
    {
        $email = 'already.registered@example.com';

        User::factory()->create([
            'email' => $email,
            'email_verified_at' => now(),
            'phone' => '+15555550111',
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_EXISTS_USE_LOGIN');
    }

    public function test_signup_rejects_existing_unverified_user_and_verify(): void
    {
        $email = 'unverified.existing@example.com';

        User::factory()->create([
            'email' => $email,
            'email_verified_at' => null,
            'phone' => '+15555550112',
            'phone_verified_at' => null,
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_EXISTS_USE_LOGIN');

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_EXISTS_USE_LOGIN');
    }

    public function test_signup_rejects_existing_email_case_insensitively(): void
    {
        User::factory()->create([
            'email' => 'CaseFold.Unique@example.test',
            'email_verified_at' => now(),
            'phone' => '+15555550999',
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'casefold.unique@example.test',
            'intent' => 'signup',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_EXISTS_USE_LOGIN')
            ->assertJsonPath('errors.email.0', \App\Services\ContactIdentityService::SIGNUP_EMAIL_EXISTS_MESSAGE);
    }

    public function test_login_otp_request_does_not_wait_on_unconfigured_smtp(): void
    {
        Config::set('mail.default', 'smtp');
        Config::set('mail.mailers.smtp.password', '');

        $user = User::factory()->create([
            'email' => 'otp.fast@example.com',
            'role' => 'resident',
        ]);

        $started = microtime(true);
        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $user->email,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->assertLessThan(2.0, microtime(true) - $started);
    }

    public function test_login_rejects_unknown_email_on_request(): void
    {
        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'unknown.user@example.com',
            'intent' => 'login',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_NOT_FOUND_USE_SIGNUP');
    }

    public function test_login_rejects_placeholder_email(): void
    {
        $this->postJson('/api/v1/auth/otp/request', [
            'email' => '15555555555@phone.havena.local',
            'intent' => 'login',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_EMAIL');
    }

    public function test_login_otp_flow_for_existing_user(): void
    {
        $email = 'existing.resident@example.com';

        User::factory()->create([
            'email' => $email,
            'email_verified_at' => now(),
            'phone' => '+15555555555',
            'phone_verified_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'login',
        ])->assertStatus(202);

        $response = $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'login',
        ])->assertOk();

        $response->assertJsonStructure(['token', 'user']);
        $response->assertJsonPath('user.email', $email);
    }

    public function test_join_by_invite_code(): void
    {
        $this->seed(\Database\Seeders\CommunitySeeder::class);

        $email = 'invite.joiner@example.com';

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
        ])->assertStatus(202);

        $verify = $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertOk();

        $token = $verify->json('token');

        $this->withToken($token)
            ->postJson('/api/v1/communities/join-by-invite', ['invite_code' => 'MAPLE 2024 XYZ'])
            ->assertCreated()
            ->assertJsonPath('data.membership.status', 'approved')
            ->assertJsonPath('data.community.name', 'Oak Valley Residences');
    }

    public function test_community_admin_dashboard_otp_login(): void
    {
        $email = 'community.admin@havena.app';

        User::factory()->create([
            'email' => $email,
            'email_verified_at' => now(),
            'phone' => '+15556668888',
            'phone_verified_at' => now(),
            'role' => 'community_admin',
            'community_admin_status' => 'approved',
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'login',
            'portal' => 'community_admin_dashboard',
        ])->assertStatus(202)
            ->assertJsonPath('data.email', $email);

        $response = $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'login',
            'portal' => 'community_admin_dashboard',
        ])->assertOk();

        $response->assertJsonPath('user.role', 'community_admin');
    }

    public function test_resident_rejected_from_community_admin_dashboard(): void
    {
        $email = 'plain.resident@example.com';

        User::factory()->create([
            'email' => $email,
            'email_verified_at' => now(),
            'phone' => '+15555550113',
            'phone_verified_at' => now(),
            'role' => 'resident',
        ]);

        $message = 'Account not found. Please verify your email address and try again.';

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'login',
            'portal' => 'community_admin_dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_NOT_FOUND')
            ->assertJsonPath('message', $message);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'login',
            'portal' => 'community_admin_dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_NOT_FOUND')
            ->assertJsonPath('message', $message);
    }

    public function test_wrong_code_does_not_expire_a_valid_otp(): void
    {
        $email = 'retry.code@example.com';

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '000000',
            'intent' => 'signup',
            'role' => 'admin',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'admin',
        ])->assertOk()
            ->assertJsonPath('user.email', $email);
    }

    public function test_hashed_otp_expires_when_it_is_not_the_master_code(): void
    {
        $email = 'expired.otp@example.com';
        $stored = '654321';

        EmailOtp::query()->create([
            'email' => $email,
            'code_hash' => hash_hmac('sha256', $stored, (string) config('app.key')),
            'attempts' => 0,
            'expires_at' => now()->subMinute(),
        ]);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => $stored,
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');
    }

    public function test_configured_master_otp_respects_expiry_for_allowlisted_email(): void
    {
        $reviewer = 'test.resident@havena.app';

        User::factory()->create([
            'email' => $reviewer,
            'email_verified_at' => now(),
            'phone' => '+15555550114',
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $reviewer,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $reviewer,
            'code' => '123456',
            'intent' => 'login',
        ])->assertOk()
            ->assertJsonPath('user.email', $reviewer);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $reviewer,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->travel(30)->minutes();

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $reviewer,
            'code' => '123456',
            'intent' => 'login',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');

        $other = 'real.user@example.com';

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $other,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');
    }

    public function test_issued_otp_rejected_after_five_minutes(): void
    {
        $email = 'fresh.otp@example.com';

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'signup',
        ])->assertStatus(202);

        $this->travel(6)->minutes();

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');
    }

    public function test_showcase_login_continues_when_the_mailbox_rejects_the_message(): void
    {
        Config::set('otp.require_mail', true);
        config(['mail.default' => 'smtp']);

        $resident = 'resident@gohavena.com';
        User::factory()->create([
            'email' => $resident,
            'email_verified_at' => now(),
            'phone' => '+16175551901',
            'role' => 'resident',
        ]);

        Mail::shouldReceive('to')->once()->andReturnSelf();
        Mail::shouldReceive('send')->once()->andThrow(new \RuntimeException(
            '550 5.1.1 <resident@gohavena.com>: Recipient address rejected: User unknown in virtual mailbox table',
        ));

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $resident,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $resident,
            'code' => '221322',
            'intent' => 'login',
        ])->assertOk()
            ->assertJsonPath('user.email', $resident);
    }

    public function test_real_user_is_told_when_the_verification_email_cannot_be_sent(): void
    {
        Config::set('otp.require_mail', true);
        config(['mail.default' => 'smtp']);

        Mail::shouldReceive('to')->once()->andReturnSelf();
        Mail::shouldReceive('send')->once()->andThrow(new \RuntimeException(
            '550 5.1.1 <real.user@example.com>: Recipient address rejected: User unknown',
        ));

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'real.user@example.com',
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertStatus(503)
            ->assertJsonPath('code', 'OTP_MAIL_FAILED');
    }

    public function test_gohavena_demo_otp_works_only_for_showcase_emails(): void
    {
        $resident = 'resident@gohavena.com';
        $admin = 'community@gohavena.com';

        User::factory()->create([
            'email' => $resident,
            'email_verified_at' => now(),
            'phone' => '+16175551901',
            'role' => 'resident',
        ]);
        User::factory()->create([
            'email' => $admin,
            'email_verified_at' => now(),
            'phone' => '+16175551902',
            'role' => 'community_admin',
            'community_admin_status' => 'approved',
        ]);

        Mail::fake();
        config(['mail.default' => 'smtp']);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $resident,
            'intent' => 'login',
        ])->assertStatus(202);

        Mail::assertSent(\App\Mail\AuthOtpMail::class, function ($mail) use ($resident) {
            return $mail->hasTo($resident);
        });

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $resident,
            'code' => '221322',
            'intent' => 'login',
        ])->assertOk()
            ->assertJsonPath('user.email', $resident);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $admin,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->travel(30)->minutes();

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $admin,
            'code' => '221322',
            'intent' => 'login',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $resident,
            'code' => '123456',
            'intent' => 'login',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'real.user@example.com',
            'intent' => 'signup',
        ])->assertStatus(202);

        Mail::assertSent(\App\Mail\AuthOtpMail::class, function ($mail) {
            return $mail->hasTo('real.user@example.com');
        });

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => 'real.user@example.com',
            'code' => '221322',
            'intent' => 'signup',
            'role' => 'resident',
        ])->assertOk()
            ->assertJsonPath('user.email', 'real.user@example.com');
    }

    public function test_client_fallback_otp_does_not_replace_emailed_code(): void
    {
        $email = 'umer@namuve.com';

        User::factory()->create([
            'email' => $email,
            'email_verified_at' => now(),
            'phone' => '+923001112233',
            'role' => 'community_admin',
            'community_admin_status' => 'approved',
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '123456',
            'intent' => 'login',
        ])->assertOk()
            ->assertJsonPath('user.email', $email);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => $email,
            'intent' => 'login',
        ])->assertStatus(202);

        $this->travel(30)->minutes();

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => $email,
            'code' => '221322',
            'intent' => 'login',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');
    }

    public function test_dashboard_login_identifies_resident_admin_and_blocks_system_admin(): void
    {
        $resident = User::factory()->create([
            'email' => 'resident.dash@example.com',
            'role' => 'resident',
            'email_verified_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'resident.dash@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'DASHBOARD_NOT_ELIGIBLE')
            ->assertJsonPath('message', 'You are not a Community Admin or an eligible Landlord. Please log in through the mobile app as a Resident.');

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => 'resident.dash@example.com',
            'code' => '123456',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'DASHBOARD_NOT_ELIGIBLE');

        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $resident->id)->count());

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'resident.dash@example.com',
            'intent' => 'login',
        ])->assertStatus(202);

        User::factory()->create([
            'email' => 'admin.dash@example.com',
            'role' => 'community_admin',
            'community_admin_status' => 'approved',
            'email_verified_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'admin.dash@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => 'admin.dash@example.com',
            'code' => '123456',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertOk()
            ->assertJsonPath('dashboard_role', 'community_admin');

        User::factory()->create([
            'email' => 'sys.dash@example.com',
            'role' => 'system_admin',
            'email_verified_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'sys.dash@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'USE_SYSTEM_LOGIN');
    }

    public function test_dashboard_login_identifies_a_landlord(): void
    {
        $region = Region::query()->create([
            'title' => 'Dash Region',
            'area' => 'Area',
            'state' => 'ST',
            'users_label' => '0',
            'sort_order' => 1,
            'status' => 'active',
        ]);

        $community = Community::query()->create([
            'name' => 'Dash Tower',
            'region_id' => $region->id,
            'region' => $region->title,
            'status' => 'active',
            'review_status' => 'approved',
        ]);

        $landlord = User::factory()->create([
            'email' => 'landlord.dash@example.com',
            'role' => 'resident',
            'email_verified_at' => now(),
        ]);

        $unitId = DB::table('units')->insertGetId([
            'community_id' => $community->id,
            'unit_number' => '201',
            'unit_number_normalized' => '201',
            'kind' => 'residential',
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('unit_ownerships')->insert([
            'community_id' => $community->id,
            'unit_id' => $unitId,
            'user_id' => $landlord->id,
            'status' => 'approved',
            'occupancy' => 'rented',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'landlord.dash@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => 'landlord.dash@example.com',
            'code' => '123456',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertOk()
            ->assertJsonPath('dashboard_role', 'landlord');

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'landlord.dash@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(202);

        $this->postJson('/api/v1/auth/otp/verify', [
            'email' => 'landlord.dash@example.com',
            'code' => '000000',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'INVALID_OTP');
    }

    public function test_dashboard_login_validation_and_ineligible_landlords(): void
    {
        $this->postJson('/api/v1/auth/otp/request', [
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('errors.email.0', 'Email address is required.');

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'not-an-email',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('errors.email.0', 'Please enter a valid email address.');

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'missing.person@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'ACCOUNT_NOT_FOUND')
            ->assertJsonPath('message', 'No account found with this email address.');

        User::factory()->create([
            'email' => 'pending.admin.dash@example.com',
            'role' => 'community_admin',
            'community_admin_status' => 'pending',
            'email_verified_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'pending.admin.dash@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(202);

        $region = Region::query()->create([
            'title' => 'Ineligible Region',
            'area' => 'Area',
            'state' => 'ST',
            'users_label' => '0',
            'sort_order' => 1,
            'status' => 'active',
        ]);

        $community = Community::query()->create([
            'name' => 'Ineligible Tower',
            'region_id' => $region->id,
            'region' => $region->title,
            'status' => 'active',
            'review_status' => 'approved',
        ]);

        $owner = User::factory()->create([
            'email' => 'owner.occupied@example.com',
            'role' => 'resident',
            'email_verified_at' => now(),
        ]);

        $unitId = DB::table('units')->insertGetId([
            'community_id' => $community->id,
            'unit_number' => 'A-201',
            'unit_number_normalized' => 'A-201',
            'kind' => 'residential',
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('unit_ownerships')->insert([
            'community_id' => $community->id,
            'unit_id' => $unitId,
            'user_id' => $owner->id,
            'status' => 'approved',
            'occupancy' => 'live_here',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'owner.occupied@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'DASHBOARD_NOT_ELIGIBLE');

        $pendingOwner = User::factory()->create([
            'email' => 'pending.owner@example.com',
            'role' => 'resident',
            'email_verified_at' => now(),
        ]);

        $pendingUnitId = DB::table('units')->insertGetId([
            'community_id' => $community->id,
            'unit_number' => 'B-1',
            'unit_number_normalized' => 'B-1',
            'kind' => 'residential',
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('unit_ownerships')->insert([
            'community_id' => $community->id,
            'unit_id' => $pendingUnitId,
            'user_id' => $pendingOwner->id,
            'status' => 'pending',
            'occupancy' => 'vacant',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/otp/request', [
            'email' => 'pending.owner@example.com',
            'intent' => 'login',
            'portal' => 'dashboard',
        ])->assertStatus(422)
            ->assertJsonPath('code', 'DASHBOARD_NOT_ELIGIBLE');

        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $owner->id)->count());
        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $pendingOwner->id)->count());
    }
}
