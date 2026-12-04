<?php

namespace App\Http\Middleware;

use App\Services\AdminRoleService;
use App\Services\Landlord\LandlordAccessService;
use App\Services\UserActingContextService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureLandlordPortal
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (AdminRoleService::isSystemAdmin($user) || AdminRoleService::isCommunityAdminRole($user)) {
            return response()->json([
                'message' => 'Community admin accounts use the community admin dashboard.',
                'code' => 'COMMUNITY_ADMIN_PORTAL',
            ], 403);
        }

        if ($this->isAccessRead($request)) {
            return $next($request);
        }

        $activeId = (int) (UserActingContextService::currentCommunityId($user) ?: 0);
        $requestedId = $request->filled('community_id') ? (int) $request->input('community_id') : $activeId;

        if ($requestedId > 0 && $activeId > 0 && $requestedId !== $activeId) {
            return response()->json([
                'message' => 'Switch to this community before using its landlord tools.',
                'code' => 'LANDLORD_COMMUNITY_MISMATCH',
            ], 403);
        }

        if ($this->allowedWithoutEligibility($request)) {
            return $next($request);
        }

        $communityId = $requestedId > 0 ? $requestedId : $activeId;
        $eligible = $communityId > 0
            && app(LandlordAccessService::class)->resolve((int) $user->id, $communityId)['landlord_dashboard'];

        if (! $eligible) {
            return response()->json([
                'message' => 'Landlord access requires an approved unit that is rented out or vacant.',
                'code' => 'LANDLORD_NOT_ELIGIBLE',
            ], 403);
        }

        return $next($request);
    }

    /**
     * Reading eligibility for a community does not grant that community's dashboard.
     */
    private function isAccessRead(Request $request): bool
    {
        return $request->isMethod('GET') && str_ends_with($request->path(), 'landlord/access');
    }

    /**
     * Occupancy changes and new claims stay in the active community, and they do
     * not grant landlord access by themselves.
     */
    private function allowedWithoutEligibility(Request $request): bool
    {
        $path = $request->path();

        if ($request->isMethod('POST') && str_ends_with($path, 'landlord/ownership-claims')) {
            return true;
        }

        return $request->isMethod('PATCH') && (bool) preg_match('#landlord/ownerships/\d+/occupancy$#', $path);
    }
}
