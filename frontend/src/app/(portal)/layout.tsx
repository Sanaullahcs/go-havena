"use client";

import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthShellSkeleton } from "@/components/shared/loaders";
import { FEATURES_UPDATED_EVENT, FeatureSettingsSync } from "@/components/auth/feature-settings-sync";
import { clearSession, getToken, getUser, isCommunityAdminUser, peekPortalUser } from "@/lib/auth/session";
import { landlordPortalPathAllowed } from "@/lib/landlord-portal";
import { useLandlordNavState } from "@/hooks/use-landlord-only-nav";
import { consumeWebHandoffIfPresent } from "@/lib/auth/web-handoff";
import { PortalSidebar } from "@/components/portal/sidebar";
import { PortalTopBar } from "@/components/portal/top-bar";
import { WebPushProvider } from "@/components/push/web-push-provider";
import { ForegroundNotificationProvider } from "@/components/push/foreground-notification-provider";

const PAGE_TITLES: Record<string, string> = {
  "/home":        "Home",
  "/notices":     "Notices",
  "/feed":        "Community Feed",
  "/messages":    "Messages",
  "/notifications": "Notifications",
  "/wellness":    "Wellness",
  "/marketplace": "Marketplace",
  "/property":    "Property",
  "/units":       "My Units",
  "/payments":    "Payments",
  "/profile":     "My Profile",
  "/support":     "Help & Support",
  "/landlord/dashboard": "Dashboard",
  "/landlord/tenant-requests": "Tenant Requests",
  "/landlord/owned":     "Owned Units",
  "/landlord":           "My Properties",
};

function ResidentDashboardClosed() {
  const router = useRouter();

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F4F8FD] px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Havena</p>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">Dashboard unavailable</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          You are not a Community Admin or an eligible Landlord. Please log in through the mobile app as a Resident.
        </p>
        <button
          type="button"
          onClick={() => {
            clearSession();
            router.replace("/login");
          }}
          className="mt-5 rounded-lg bg-[#1B4F8A] px-4 py-2 text-sm font-semibold text-white"
        >
          Back to sign in
        </button>
      </div>
    </div>
  );
}

function getTitle(pathname: string, landlordPortal = false) {
  if (landlordPortal && (pathname === "/units" || pathname.startsWith("/units/"))) {
    return "My Units & Bills";
  }
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  if (pathname.startsWith("/landlord/dashboard")) return PAGE_TITLES["/landlord/dashboard"];
  if (pathname.startsWith("/landlord/tenant-requests")) return PAGE_TITLES["/landlord/tenant-requests"];
  if (pathname.startsWith("/landlord/owned")) return PAGE_TITLES["/landlord/owned"];
  if (pathname === "/landlord" || pathname.startsWith("/landlord/")) return PAGE_TITLES["/landlord"];
  return "Resident Portal";
}

export default function ResidentPortalLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const [featureRevision, setFeatureRevision] = useState(0);
  const { landlordPortalNav, landlordDashboard, navResolved } = useLandlordNavState();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await consumeWebHandoffIfPresent();
      if (cancelled) return;
      if (isCommunityAdminUser(getUser())) {
        router.replace("/admin");
        return;
      }
      const onLandlordPath = pathname === "/landlord" || pathname.startsWith("/landlord/");
      if (!getToken()) {
        if (onLandlordPath && isCommunityAdminUser(peekPortalUser("community"))) {
          router.replace("/admin");
          return;
        }
        router.replace("/login");
      } else {
        setChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  useEffect(() => {
    document.title = `${getTitle(pathname, landlordPortalNav)} · Havena`;
  }, [pathname, landlordPortalNav]);

  useEffect(() => {
    const sync = () => setFeatureRevision((current) => current + 1);
    window.addEventListener(FEATURES_UPDATED_EVENT, sync);
    return () => window.removeEventListener(FEATURES_UPDATED_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!checked || !navResolved || !landlordDashboard) return;
    if (!landlordPortalPathAllowed(pathname)) {
      router.replace("/landlord/dashboard");
    }
  }, [checked, pathname, router, featureRevision, landlordDashboard, navResolved]);

  if (!checked || !navResolved || isCommunityAdminUser(getUser())) {
    return <AuthShellSkeleton />;
  }

  if (!landlordDashboard) {
    return <ResidentDashboardClosed />;
  }

  const title = getTitle(pathname, landlordPortalNav);

  return (
    <ForegroundNotificationProvider>
      <div className="min-h-dvh overflow-x-hidden bg-[#F4F8FD]">
        <FeatureSettingsSync />
        <WebPushProvider />
        <PortalSidebar open={drawerOpen} onClose={() => setDrawerOpen(false)} />

        <div className="flex min-h-dvh min-w-0 flex-col overflow-x-hidden md:ml-60">
          <PortalTopBar title={title} onMenuOpen={() => setDrawerOpen(true)} />
          <main key={featureRevision} className="mx-auto w-full min-w-0 max-w-[1680px] flex-1 overflow-x-hidden px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-6 lg:px-6">
            {children}
          </main>
        </div>
      </div>
    </ForegroundNotificationProvider>
  );
}
