<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Services\ActivityLogService;
use App\Services\ContactIdentityService;
use App\Services\AdminRoleService;
use App\Services\CommunityAdminAccessService;
use App\Services\CommunityLifecycleService;
use App\Services\LoginStreakService;
use App\Services\PointsRewardService;
use App\Support\PhoneNormalizer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;

class LoginController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email'    => ['nullable', 'email', 'required_without:phone'],
            'phone'    => ['nullable', 'string', 'max:30', 'required_without:email'],
            'password' => ['required', 'string'],
        ]);

        $attempt = ['password' => $credentials['password']];
        $user = null;

        if (! empty($credentials['email'])) {
            $email = ContactIdentityService::normalizeEmail($credentials['email']);
            $user = $email ? ContactIdentityService::findUserByEmail($email) : null;
            $attempt['email'] = $user?->email ?? $email;
        } else {
            $phone = PhoneNormalizer::normalize($credentials['phone']);
            if (! $phone) {
                throw ValidationException::withMessages([
                    'phone' => ['Enter a valid phone number in international format.'],
                ]);
            }
            $attempt['phone'] = $phone;
        }

        if (! Auth::attempt($attempt)) {
            $known = $user ?? null;
            if (! $known && isset($attempt['phone'])) {
                $known = PhoneNormalizer::findUserByPhone($attempt['phone']);
            }
            $method = isset($attempt['email']) ? 'email' : 'phone';
            $origin = ActivityLogService::requestOrigin($method, 'Sign-in failed');
            $meta = array_merge($origin['meta'], [
                'module' => 'Auth',
                'status' => 'denied',
                'channel' => $method,
                'identifier' => isset($attempt['email']) ? $attempt['email'] : 'phone',
            ]);
            if ($known) {
                ActivityLogService::user(
                    'failed_login',
                    $origin['sentence'],
                    'User',
                    (int) $known->id,
                    'warning',
                    (int) $known->id,
                    $meta,
                );
            } else {
                ActivityLogService::system(
                    'failed_login',
                    $origin['sentence'],
                    'warning',
                    'User',
                    null,
                    $meta,
                );
            }

            throw ValidationException::withMessages([
                isset($attempt['email']) ? 'email' : 'phone' => ['Invalid credentials.'],
            ]);
        }

        /** @var \App\Models\User $user */
        $user = Auth::user();

        $portal = AdminRoleService::isCommunityAdminRole($user)
            ? 'community_admin_dashboard'
            : null;
        $block = app(CommunityLifecycleService::class)->authenticationBlock($user, $portal);
        if ($block) {
            Auth::logout();

            return response()->json($block, 403);
        }

        $user->load(['profile.region', 'memberships.community']);

        app(LoginStreakService::class)->recordLogin($user);
        app(PointsRewardService::class)->awardDailyLogin($user);

        $tokenName = isset($attempt['phone']) ? 'mobile' : 'web-admin';
        $token = $user->createToken($tokenName)->plainTextToken;

        $origin = ActivityLogService::requestOrigin($tokenName);
        ActivityLogService::user(
            'login',
            $origin['sentence'],
            null,
            null,
            'info',
            (int) $user->id,
            $origin['meta'],
        );

        $userPayload = (new UserResource($user))->resolve();
        if (AdminRoleService::isCommunityAdminRole($user)) {
            $userPayload['access'] = app(CommunityAdminAccessService::class)->accessPayload($user);
        }

        return response()->json([
            'token' => $token,
            'user'  => $userPayload,
        ]);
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

        return response()->json(null, 204);
    }
}
