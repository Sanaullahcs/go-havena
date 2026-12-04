<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\Community;
use App\Models\CommunityMembership;
use App\Models\Profile;
use App\Models\User;
use App\Services\AdminRoleService;
use App\Services\ActivityLogService;
use App\Services\CommunityLifecycleService;
use App\Services\LoginStreakService;
use App\Services\ContactIdentityService;
use App\Services\OtpRateLimitService;
use App\Services\OtpService;
use App\Services\PointsRewardService;
use App\Services\Landlord\LandlordAccessService;
use App\Services\LifecycleMailService;
use App\Services\ReferralService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class OtpController extends Controller
{
    public function requestOtp(Request $request, OtpService $otp): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:191'],
            'intent' => ['sometimes', 'string', 'in:login,signup'],
            'portal' => ['sometimes', 'string', 'in:community_admin_dashboard,resident_portal,dashboard'],
        ], $this->otpValidationMessages());

        if (($validated['portal'] ?? null) === 'dashboard' && ($validated['intent'] ?? 'login') === 'signup') {
            $this->failValidation(
                'email',
                'Community admin accounts are created from the registration page.',
                'USE_COMMUNITY_ADMIN_SIGNUP',
            );
        }

        $email = ContactIdentityService::normalizeEmail($validated['email']);
        if (
            ! $email
            || ContactIdentityService::isPlaceholderEmail($email)
            || ! ContactIdentityService::hasValidLocalPart($email)
        ) {
            $this->failValidation('email', 'Please enter a valid email address.', 'INVALID_EMAIL');
        }

        $intent = $validated['intent'] ?? 'login';
        $user = ContactIdentityService::findUserByEmail($email, withTrashed: true);

        if ($intent === 'login') {
            if (! $user || $user->trashed()) {
                $this->failUnknownLoginEmail($validated['portal'] ?? null);
            }

            $this->assertPortalLoginAllowed($user, $validated['portal'] ?? null);

            $email = ContactIdentityService::normalizeEmail($user->email) ?? $email;
        }

        if ($intent === 'signup') {
            $existing = ContactIdentityService::findActiveUserByEmail($email) ?? $user;
            if (! $this->isAbandonedSignup($existing)) {
                $this->assertEmailAvailableForSignup($existing);
            }
        }

        $rateLimit = app(OtpRateLimitService::class);
        $rateLimit->assertCanRequest($email);
        $issued = $otp->send($email);
        $limits = $rateLimit->recordRequest($email);
        $timing = $otp->challengeTiming($issued);

        return response()->json([
            'data' => [
                'message' => 'OTP dispatched',
                'email' => $email,
                'expires_at' => $timing['expires_at'],
                'expires_in_seconds' => $timing['expires_in_seconds'],
                'rate_limit' => $limits,
            ],
        ], 202);
    }

    public function challenge(Request $request, OtpService $otp): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:191'],
            'intent' => ['sometimes', 'string', 'in:login,signup'],
            'portal' => ['sometimes', 'string', 'in:community_admin_dashboard,resident_portal,dashboard'],
        ]);

        $email = ContactIdentityService::normalizeEmail($validated['email']);
        if (
            ! $email
            || ContactIdentityService::isPlaceholderEmail($email)
            || ! ContactIdentityService::hasValidLocalPart($email)
        ) {
            $this->failValidation('email', 'Please enter a valid email address.', 'INVALID_EMAIL');
        }

        $pending = $otp->pending($email);
        $rateLimit = app(OtpRateLimitService::class)->status($email);

        if (! $pending) {
            return response()->json([
                'data' => [
                    'active' => false,
                    'email' => $email,
                    'rate_limit' => $rateLimit,
                ],
            ]);
        }

        $timing = $otp->challengeTiming($pending);

        return response()->json([
            'data' => [
                'active' => true,
                'email' => $email,
                'expires_at' => $timing['expires_at'],
                'expires_in_seconds' => $timing['expires_in_seconds'],
                'rate_limit' => $rateLimit,
            ],
        ]);
    }

    public function verifyOtp(Request $request, OtpService $otp): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email', 'max:191'],
            'code' => ['required', 'string', 'size:6'],
            'intent' => ['sometimes', 'string', 'in:login,signup'],
            'role' => ['sometimes', 'string', 'in:admin,resident'],
            'portal' => ['sometimes', 'string', 'in:community_admin_dashboard,resident_portal,dashboard'],
            'referral_code' => ['nullable', 'string', 'max:16'],
        ], $this->otpValidationMessages());

        if (($validated['portal'] ?? null) === 'dashboard' && ($validated['intent'] ?? 'login') === 'signup') {
            $this->failValidation(
                'email',
                'Community admin accounts are created from the registration page.',
                'USE_COMMUNITY_ADMIN_SIGNUP',
            );
        }

        $email = ContactIdentityService::normalizeEmail($validated['email']);
        if (
            ! $email
            || ContactIdentityService::isPlaceholderEmail($email)
            || ! ContactIdentityService::hasValidLocalPart($email)
        ) {
            $this->failValidation('email', 'Please enter a valid email address.', 'INVALID_EMAIL');
        }

        $intent = $validated['intent'] ?? 'login';
        $user = ContactIdentityService::findUserByEmail($email, withTrashed: true);

        if ($intent === 'login') {
            if (! $user || $user->trashed()) {
                $this->failUnknownLoginEmail($validated['portal'] ?? null);
            }

            $this->assertPortalLoginAllowed($user, $validated['portal'] ?? null);
        } else {
            $signupRole = ($validated['role'] ?? 'resident') === 'admin' ? 'community_admin' : 'resident';
            $existing = ContactIdentityService::findActiveUserByEmail($email) ?? $user;
            if (! $this->isAbandonedSignup($existing, $signupRole)) {
                $this->assertEmailAvailableForSignup($existing);
            }
        }

        $rateLimit = app(OtpRateLimitService::class);
        $rateLimit->assertCanVerify($email);

        if (! $otp->verify($email, $validated['code'])) {
            $limits = $rateLimit->recordFailedVerify($email);
            $this->failValidation(
                'code',
                'Invalid or expired verification code.',
                'INVALID_OTP',
                $limits,
            );
        }

        $rateLimit->clear($email);

        if ($intent === 'login') {
            $user->update([
                'email_verified_at' => now(),
            ]);
        } else {
            $role = $validated['role'] ?? 'resident';
            $userRole = $role === 'admin' ? 'community_admin' : 'resident';
            $adminStatus = $role === 'admin' ? 'pending' : null;

            if (! $user) {
                $user = $this->createSignupUser($email, $userRole, $adminStatus);
            } elseif ($user->trashed()) {
                $user->restore();
                $user->update([
                    'email' => $email,
                    'email_verified_at' => now(),
                    'status' => 'active',
                    'role' => $userRole,
                    'community_admin_status' => $adminStatus,
                    'suspension_reason' => null,
                ]);
                $user->profile()->firstOrCreate(['user_id' => $user->id], ['display_name' => '']);
            } else {
                $user->update([
                    'email' => $email,
                    'email_verified_at' => now(),
                    'role' => $userRole,
                    'community_admin_status' => $adminStatus,
                ]);
                $user->profile()->firstOrCreate(['user_id' => $user->id], ['display_name' => '']);
            }

            if ($userRole === 'community_admin') {
                app(ReferralService::class)->lockAtSignup(
                    $user,
                    $validated['referral_code'] ?? null,
                    source: ($validated['portal'] ?? null) === 'community_admin_dashboard' ? 'web_link' : 'mobile_signup',
                    referralToken: $validated['referral_code'] ?? null,
                );
            }

            $this->sendSignupWelcomeAfterResponse($user, $userRole);
        }

        $dashboardPortal = ($validated['portal'] ?? null) === 'dashboard';
        if ($intent === 'login' && $dashboardPortal) {
            if (! AdminRoleService::isCommunityAdminRole($user)) {
                app(LandlordAccessService::class)->prepareDashboardCommunity($user);
                $user->refresh();
            }

            if ($this->dashboardRole($user) === 'resident') {
                $this->failValidation(
                    'email',
                    self::DASHBOARD_INELIGIBLE_MESSAGE,
                    'DASHBOARD_NOT_ELIGIBLE',
                );
            }
        }

        $user->load(['profile.region', 'memberships.community']);

        app(LoginStreakService::class)->recordLogin($user);
        app(PointsRewardService::class)->awardDailyLogin($user);

        $tokenName = match ($validated['portal'] ?? null) {
            'community_admin_dashboard' => 'web-admin',
            'resident_portal' => 'web-resident',
            'dashboard' => AdminRoleService::isCommunityAdminRole($user) ? 'web-admin' : 'web-resident',
            default => 'mobile',
        };
        $token = $user->createToken($tokenName)->plainTextToken;

        if ($intent === 'login') {
            $origin = ActivityLogService::requestOrigin($tokenName);
            ActivityLogService::user(
                'login',
                $origin['sentence'],
                null,
                null,
                'info',
                (int) $user->id,
                array_merge($origin['meta'], ['via' => 'Email code']),
            );
        }

        $userPayload = (new UserResource($user))->resolve();
        if (AdminRoleService::isCommunityAdminRole($user)) {
            $userPayload['access'] = app(\App\Services\CommunityAdminAccessService::class)
                ->accessPayload($user);
        }

        $payload = [
            'token' => $token,
            'user' => $userPayload,
        ];

        if ($dashboardPortal) {
            $role = $this->dashboardRole($user);
            $payload['dashboard_role'] = $role;
            if ($role === 'landlord') {
                $eligibleIds = app(LandlordAccessService::class)->landlordCommunityIds((int) $user->id);
                $reported = (int) ($userPayload['active_context_community_id'] ?? 0);
                if ($eligibleIds !== [] && ! in_array($reported, $eligibleIds, true)) {
                    $userPayload['active_context_community_id'] = $eligibleIds[0];
                    $payload['user'] = $userPayload;
                }
            }
        }

        return response()->json($payload);
    }

    public function logout(Request $request): JsonResponse
    {
        $userId = $request->user()?->id;
        if ($userId) {
            $origin = ActivityLogService::requestOrigin(null, 'Signed out');
            ActivityLogService::user(
                'logout',
                $origin['sentence'],
                null,
                null,
                'info',
                (int) $userId,
                $origin['meta'],
            );
        }

        $request->user()?->currentAccessToken()?->delete();

        return response()->noContent();
    }

    private function createSignupUser(string $email, string $userRole, ?string $adminStatus): User
    {
        try {
            $user = User::query()->create([
                'name' => '',
                'email' => $email,
                'phone' => null,
                'email_verified_at' => now(),
                'password' => Str::random(32),
                'status' => 'active',
                'role' => $userRole,
                'community_admin_status' => $adminStatus,
            ]);

            Profile::query()->create([
                'user_id' => $user->id,
                'display_name' => '',
            ]);

            return $user;
        } catch (UniqueConstraintViolationException) {
            $existing = ContactIdentityService::findUserByEmail($email, withTrashed: true);

            if ($existing?->trashed()) {
                $existing->restore();
            }

            if ($existing && ! $this->isRegisteredUser($existing)) {
                $existing->update([
                    'email' => $email,
                    'email_verified_at' => now(),
                    'role' => $userRole,
                    'community_admin_status' => $adminStatus,
                ]);
                $existing->profile()->firstOrCreate(['user_id' => $existing->id], ['display_name' => '']);

                return $existing->fresh();
            }

            $this->failValidation(
                'email',
                ContactIdentityService::SIGNUP_EMAIL_EXISTS_MESSAGE,
                'ACCOUNT_EXISTS_USE_LOGIN',
            );
        }
    }

    /**
     * A signup shell left behind when the first attempt created the account
     * but the browser gave up before it received the token.
     */
    private function isAbandonedSignup(?User $user, ?string $role = null): bool
    {
        if (! $user || $user->trashed()) {
            return false;
        }

        if (! in_array($user->role, ['community_admin', 'resident'], true)) {
            return false;
        }

        if ($role !== null && $user->role !== $role) {
            return false;
        }

        if (trim((string) $user->name) !== '' || filled($user->phone) || $user->phone_verified_at) {
            return false;
        }

        if (CommunityMembership::query()->where('user_id', $user->id)->exists()) {
            return false;
        }

        if ($user->role !== 'community_admin') {
            return true;
        }

        if (in_array($user->community_admin_status, ['approved', 'rejected'], true)) {
            return false;
        }

        return ! Community::query()->where('requested_by_user_id', $user->id)->exists();
    }

    private function sendSignupWelcomeAfterResponse(User $user, string $userRole): void
    {
        $userId = (int) $user->id;
        dispatch(function () use ($userId, $userRole) {
            $fresh = User::query()->find($userId);
            if (! $fresh) {
                return;
            }

            if ($userRole === 'community_admin') {
                app(LifecycleMailService::class)->communityAdminSignedUp($fresh);
            } else {
                app(LifecycleMailService::class)->residentSignedUp($fresh);
            }
        })->afterResponse();
    }

    private function assertEmailAvailableForSignup(?User $user): void
    {
        if ($user && ! $user->trashed()) {
            $this->failValidation(
                'email',
                ContactIdentityService::SIGNUP_EMAIL_EXISTS_MESSAGE,
                'ACCOUNT_EXISTS_USE_LOGIN',
            );
        }
    }

    private function isRegisteredUser(User $user): bool
    {
        if ($user->email_verified_at || $user->phone_verified_at) {
            return true;
        }

        return CommunityMembership::query()
            ->where('user_id', $user->id)
            ->where('status', 'approved')
            ->exists();
    }

    private function assertAuthenticationAllowed(User $user, ?string $portal = null): void
    {
        $block = app(CommunityLifecycleService::class)->authenticationBlock($user, $portal);
        if ($block) {
            $this->failAuthenticationBlock('email', $block);
        }
    }

    private const DASHBOARD_INELIGIBLE_MESSAGE = 'You are not a Community Admin or an eligible Landlord. Please log in through the mobile app as a Resident.';

    /** @return array<string, string> */
    private function otpValidationMessages(): array
    {
        return [
            'email.required' => 'Email address is required.',
            'email.email' => 'Please enter a valid email address.',
            'code.required' => 'Enter the 6-digit verification code.',
            'code.size' => 'Enter the 6-digit verification code.',
        ];
    }

    private function failUnknownLoginEmail(?string $portal): never
    {
        if ($portal === 'dashboard') {
            $this->failValidation(
                'email',
                'No account found with this email address.',
                'ACCOUNT_NOT_FOUND',
            );
        }

        $this->failValidation(
            'email',
            'Account not found. Please create an account first.',
            'ACCOUNT_NOT_FOUND_USE_SIGNUP',
        );
    }

    private function assertPortalLoginAllowed(User $user, ?string $portal): void
    {
        if ($portal === 'dashboard') {
            $this->assertAuthenticationAllowed($user, $portal);
            $this->assertCanAccessDashboard($user);

            return;
        }

        if ($portal === 'community_admin_dashboard') {
            $this->assertCanAccessCommunityAdminDashboard($user);
        }

        if ($portal === 'resident_portal') {
            $this->assertCanAccessResidentPortal($user);
        }

        $this->assertAuthenticationAllowed($user, $portal);
    }

    private function assertCanAccessDashboard(User $user): void
    {
        if (AdminRoleService::isSystemAdmin($user)) {
            $this->failValidation(
                'email',
                'Platform administrators sign in on the system login page.',
                'USE_SYSTEM_LOGIN',
            );
        }

        if (AdminRoleService::isCommunityAdminRole($user)) {
            $this->assertCanAccessCommunityAdminDashboard($user);

            return;
        }

        if (app(LandlordAccessService::class)->landlordCommunityIds((int) $user->id) !== []) {
            return;
        }

        $this->failValidation(
            'email',
            self::DASHBOARD_INELIGIBLE_MESSAGE,
            'DASHBOARD_NOT_ELIGIBLE',
        );
    }

    private function dashboardRole(User $user): string
    {
        if (AdminRoleService::isCommunityAdminRole($user)) {
            return 'community_admin';
        }

        return app(LandlordAccessService::class)->landlordCommunityIds((int) $user->id) !== []
            ? 'landlord'
            : 'resident';
    }

    private function assertCanAccessResidentPortal(User $user): void
    {
        if (AdminRoleService::isSystemAdmin($user) || AdminRoleService::isCommunityAdminRole($user)) {
            $this->failValidation(
                'email',
                'This account uses community admin sign-in. Open the Community admin tab on the login page.',
                'USE_ADMIN_PORTAL',
            );
        }

        if (! in_array($user->role ?? '', ['resident', 'guest'], true)) {
            $this->failValidation(
                'email',
                'Account not found. Please verify your email address and try again.',
                'ACCOUNT_NOT_FOUND',
            );
        }
    }

    private function assertCanAccessCommunityAdminDashboard(User $user): void
    {
        if (AdminRoleService::isCommunityAdminRole($user)) {
            if (AdminRoleService::isCommunityAdminRejected($user)) {
                $block = app(\App\Services\CommunityLifecycleService::class)
                    ->rejectionBlockDetails($user, 'community_admin_dashboard');
                $this->failAuthenticationBlock('email', $block ?? [
                    'message'     => 'Your community admin application was not approved. Contact support for help.',
                    'code'        => 'COMMUNITY_ADMIN_REJECTED',
                    'status'      => 'rejected',
                    'reason'      => $user->community_admin_rejection_reason,
                    'rejected_by' => 'system_admin',
                ]);
            }

            return;
        }

        if (in_array($user->role ?? '', ['resident', 'guest'], true)) {
            $this->failValidation(
                'email',
                'This email is a resident account. Use resident sign-in to open your home and landlord dashboard.',
                'USE_RESIDENT_PORTAL',
            );
        }

        $this->failValidation(
            'email',
            'Account not found. Please verify your email address and try again.',
            'ACCOUNT_NOT_FOUND',
        );
    }

    /** @param  array<string, mixed>|null  $rateLimit */
    private function failValidation(string $field, string $message, string $code, ?array $rateLimit = null): never
    {
        $payload = [
            'message' => $message,
            'code' => $code,
            'errors' => [
                $field => [$message],
            ],
        ];

        if ($rateLimit !== null) {
            $payload['rate_limit'] = $rateLimit;
            if (isset($rateLimit['retry_after_seconds'])) {
                $payload['retry_after_seconds'] = (int) $rateLimit['retry_after_seconds'];
            }
        }

        throw new HttpResponseException(response()->json($payload, 422));
    }

    /** @param array{message: string, code: string, status?: string, reason?: ?string, rejected_by?: ?string} $block */
    private function failAuthenticationBlock(string $field, array $block): never
    {
        throw new HttpResponseException(response()->json([
            ...$block,
            'errors' => [
                $field => [$block['message']],
            ],
        ], 422));
    }
}
