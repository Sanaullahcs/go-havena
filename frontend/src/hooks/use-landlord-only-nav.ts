"use client";

import { useEffect, useState } from "react";
import { fetchLandlordAccess, type LandlordAccess } from "@/lib/api/landlord";
import { getUser } from "@/lib/auth/session";
import { hasLandlordPortalLoginHint, setLandlordPortalLoginHint } from "@/lib/landlord-portal";

export type LandlordNavState = {
  /** Slim landlord sidebar (no resident community tabs). */
  landlordPortalNav: boolean;
  /** User may open landlord tools (show link only when true). */
  landlordDashboard: boolean;
  /** False until the access check confirms an approved rented or vacant unit. */
  navResolved: boolean;
};

function activeCommunityId(): number | undefined {
  return getUser()?.active_context_community_id ?? getUser()?.community_id ?? undefined;
}

export function useLandlordNavState(): LandlordNavState {
  const [communityId, setCommunityId] = useState<number | undefined>(activeCommunityId);
  const [access, setAccess] = useState<LandlordAccess | null>(null);
  const [navResolved, setNavResolved] = useState(false);
  const [hinted, setHinted] = useState(false);

  useEffect(() => {
    const sync = () => setCommunityId(activeCommunityId());
    sync();
    window.addEventListener("nbr-session-updated", sync);
    return () => window.removeEventListener("nbr-session-updated", sync);
  }, []);

  useEffect(() => {
    setHinted(hasLandlordPortalLoginHint());
  }, [communityId]);

  useEffect(() => {
    let cancelled = false;
    setNavResolved(false);
    void (async () => {
      try {
        const next = await fetchLandlordAccess(communityId);
        if (cancelled) return;
        const sameCommunity = !communityId || !next?.community_id || Number(next.community_id) === Number(communityId);
        const allowed = Boolean(sameCommunity && next?.landlord_dashboard);
        setAccess(allowed ? next : { ...next, landlord_dashboard: false });
        setLandlordPortalLoginHint(allowed);
      } catch {
        if (!cancelled) {
          setAccess(null);
          setLandlordPortalLoginHint(false);
        }
      } finally {
        if (!cancelled) setNavResolved(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [communityId]);

  const landlordDashboard = Boolean(access?.landlord_dashboard);
  // After mount, a landlord login keeps the finalized menu while access loads.
  const landlordPortalNav = navResolved ? landlordDashboard : hinted;

  return { landlordPortalNav, landlordDashboard, navResolved };
}

/** @deprecated use useLandlordNavState */
export function useLandlordOnlyNav(): boolean {
  return useLandlordNavState().landlordPortalNav;
}