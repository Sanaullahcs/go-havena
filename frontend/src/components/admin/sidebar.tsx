"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getUser, isPakistanCommunityRegion, isSystemAdminUser, SESSION_PATCHED_EVENT } from "@/lib/auth/session";
import { FEATURES_UPDATED_EVENT } from "@/components/auth/feature-settings-sync";
import { adminFeatureForPath, isResidentFeatureEnabled } from "@/lib/resident-features";
import { isPlaidAvailable } from "@/lib/plaid-eligibility";
import { fetchMessageUnreadCount, MESSAGES_UNREAD_EVENT } from "@/lib/api/messages";
import { HavenaLockup } from "@/components/shared/havena-lockup";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  CreditCard,
  Droplets,
  FileText,
  Home,
  Gift,
  Headset,
  HeartPulse,
  Landmark,
  LifeBuoy,
  LayoutDashboard,
  MapPin,
  Megaphone,
  MessageSquare,
  Newspaper,
  Scale,
  Settings,
  Smartphone,
  Store,
  Ticket,
  TriangleAlert,
  UserCog,
  Wrench,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
};

const overviewNav: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
];

const systemAdminNav: NavItem[] = [
  { href: "/admin/community-admins", label: "Community Admins", icon: UserCog },
  { href: "/admin/residents", label: "Residents", icon: Users },
  { href: "/admin/communities", label: "Community Requests", icon: Building2 },
  { href: "/admin/regions", label: "Regions", icon: MapPin },
  { href: "/admin/request-demo", label: "Request a Demo", icon: CalendarCheck },
  { href: "/admin/wellness", label: "Wellness Programs", icon: HeartPulse },
  { href: "/admin/billing-plans", label: "Billing & Plans", icon: CreditCard },
  { href: "/admin/billing-coupons", label: "Coupons", icon: Ticket },
  { href: "/admin/bank-payments", label: "US Bank Payments", icon: Landmark },
  { href: "/admin/kuickpay-oversight", label: "KuickPay Oversight", icon: Wallet },
  { href: "/admin/referrals", label: "Referrals", icon: Gift },
  { href: "/admin/app-version", label: "App Version", icon: Smartphone },
  { href: "/admin/support-complaints", label: "Complaints & Support", icon: Headset },
  { href: "/admin/activity", label: "Activity Logs", icon: Activity },
  { href: "/admin/feature-requests", label: "Feature Requests", icon: Settings },
];

const communityPeopleNav: NavItem[] = [
  { href: "/admin/members", label: "Members", icon: Users },
  { href: "/admin/guests", label: "Guest Users", icon: UserPlus },
  { href: "/admin/messages", label: "Messages", icon: MessageSquare },
];

const communityContentNav: NavItem[] = [
  { href: "/admin/notices", label: "Notices", icon: Megaphone },
  { href: "/admin/events", label: "Events", icon: CalendarDays },
  { href: "/admin/alerts", label: "Alerts", icon: TriangleAlert },
  { href: "/admin/community-rules", label: "Community Rules", icon: Scale },
  { href: "/admin/documents", label: "Documents", icon: FileText },
  { href: "/admin/complaints", label: "Service Requests", icon: LifeBuoy },
  { href: "/admin/staff", label: "Staff", icon: Wrench },
  { href: "/admin/feed", label: "Feed Moderation", icon: Newspaper },
];

const communityPropertyNav: NavItem[] = [
  { href: "/admin/units", label: "Units", icon: Home },
  { href: "/admin/landlord-ownership", label: "Landlord Claims", icon: ClipboardList },
  { href: "/admin/unit-requests", label: "Unit Requests", icon: ClipboardList },
  { href: "/admin/services", label: "Services", icon: Droplets },
  { href: "/admin/local-essentials", label: "Local Essentials", icon: MapPin },
  { href: "/admin/service-bills", label: "Service Bills", icon: CreditCard },
  { href: "/admin/amenities", label: "Amenities", icon: Building2 },
  { href: "/admin/amenity-bills", label: "Amenity Bills", icon: CreditCard },
  { href: "/admin/bookings", label: "Booking Request", icon: CalendarCheck },
];

const communityMarketplaceNav: NavItem[] = [
  { href: "/admin/marketplace", label: "Marketplace", icon: Store },
  { href: "/admin/businesses", label: "Businesses", icon: Store },
];

const communityFinanceNav: NavItem[] = [
  { href: "/admin/billing", label: "Billing", icon: CreditCard },
  { href: "/admin/plaid", label: "Plaid", icon: Landmark },
  { href: "/admin/kuickpay", label: "KuickPay", icon: Wallet },
  { href: "/admin/refer-and-earn", label: "Refer & Earn", icon: Gift },
];

const communityNavGroups: { title: string; items: NavItem[] }[] = [
  { title: "People", items: communityPeopleNav },
  { title: "Community", items: communityContentNav },
  { title: "Property", items: communityPropertyNav },
  { title: "Marketplace", items: communityMarketplaceNav },
  { title: "Finance", items: communityFinanceNav },
];

const communitySettingsNav: NavItem[] = [
  { href: "/admin/feature-settings", label: "Adjust Features", icon: Settings },
];

/* ─── Helpers ─── */

const COLLAPSE_KEY = "havena_admin_sidebar_collapsed";

function isActivePath(href: string, pathname: string) {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

function readCollapsed(): Set<string> {
  try {
    const raw = window.localStorage.getItem(COLLAPSE_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeCollapsed(value: Set<string>) {
  try {
    window.localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...value]));
  } catch {
    /* storage unavailable — collapse state just won't persist */
  }
}

/* ─── NavLink ─── */

function NavLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const router = useRouter();
  const active = isActivePath(item.href, pathname);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      prefetch
      aria-current={active ? "page" : undefined}
      onMouseEnter={() => router.prefetch(item.href)}
      onFocus={() => router.prefetch(item.href)}
      onClick={onNavigate}
      className={[
        "group relative flex items-center gap-2.5 rounded-xl px-2.5 py-[7px] text-[13px] font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]/60",
        active
          ? "bg-[#14B8A6]/[0.13] font-semibold text-white ring-1 ring-inset ring-[#14B8A6]/30"
          : "text-[#B7C8D8] hover:bg-white/[0.06] hover:text-white",
      ].join(" ")}
    >
      {active ? <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[#F59E0B]" aria-hidden /> : null}
      <span
        className={[
          "grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-all duration-200",
          active ? "bg-[#14B8A6] text-white" : "bg-white/[0.04] text-[#8FA8BF] group-hover:bg-white/10 group-hover:text-[#5EEAD4]",
        ].join(" ")}
      >
        <Icon className="h-[15px] w-[15px]" strokeWidth={2} aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate leading-4">{item.label}</span>
      {item.badge && item.badge > 0 ? (
        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#F59E0B] px-1.5 text-[10px] font-bold text-[#0B2540] shadow-[0_4px_10px_-4px_rgba(245,158,11,0.9)]">
          {item.badge > 99 ? "99+" : item.badge}
        </span>
      ) : null}
    </Link>
  );
}

/* ─── NavSection (collapsible) ─── */

function NavSection({
  title,
  items,
  pathname,
  onNavigate,
  collapsed,
  onToggle,
}: {
  title?: string;
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const hasActive = items.some((item) => isActivePath(item.href, pathname));
  const open = !title || !collapsed || hasActive;
  const unread = items.reduce((sum, item) => sum + (item.badge ?? 0), 0);

  return (
    <div className={title ? "pt-2" : undefined}>
      {title ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]/50"
        >
          <span className={`text-[10px] font-bold uppercase tracking-[0.16em] transition-colors ${hasActive ? "text-[#5EEAD4]" : "text-[#6F8BA4] group-hover:text-[#B7C8D8]"}`}>
            {title}
          </span>
          <span className="h-px flex-1 bg-white/[0.07]" aria-hidden />
          {!open && unread > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" aria-label={`${unread} unread`} /> : null}
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#6F8BA4] transition-transform duration-300 group-hover:text-[#B7C8D8] ${open ? "" : "-rotate-90"}`}
            strokeWidth={2.4}
            aria-hidden
          />
        </button>
      ) : null}
      <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="space-y-0.5 overflow-hidden">
          {items.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Brand ─── */

function Brand() {
  const roleLabel = isSystemAdminUser(getUser()) ? "System Admin" : "Community Admin";

  return (
    <Link
      href="/admin"
      className="nl-sidebar-lockup group flex items-center rounded-2xl px-2 py-2 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]/60"
    >
      <HavenaLockup size={30} boxed tone="light" label={roleLabel} nameClassName="text-[1.3rem]" />
    </Link>
  );
}

/* ─── SidebarInner ─── */

function SidebarInner({
  pathname,
  onNavigate,
  hideBrand = false,
}: {
  pathname: string;
  onNavigate?: () => void;
  hideBrand?: boolean;
}) {
  const [user, setUser] = useState(() => getUser());
  const isSystemAdmin = user?.role === "system_admin" || user?.role === "admin";
  const [messageUnread, setMessageUnread] = useState(0);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readCollapsed()));

  const toggleGroup = (title: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      writeCollapsed(next);
      return next;
    });

  useEffect(() => {
    const syncUser = () => setUser(getUser());
    syncUser();
    window.addEventListener("nbr-session-updated", syncUser);
    window.addEventListener(SESSION_PATCHED_EVENT, syncUser);
    window.addEventListener(FEATURES_UPDATED_EVENT, syncUser);
    window.addEventListener("storage", syncUser);
    return () => {
      window.removeEventListener("nbr-session-updated", syncUser);
      window.removeEventListener(SESSION_PATCHED_EVENT, syncUser);
      window.removeEventListener(FEATURES_UPDATED_EVENT, syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, [pathname]);

  useEffect(() => {
    if (isSystemAdmin) return;

    let cancelled = false;

    async function loadUnread() {
      try {
        const count = await fetchMessageUnreadCount();
        if (!cancelled) setMessageUnread(count);
      } catch {
        /* ignore sidebar badge errors */
      }
    }

    const onUnread = (event: Event) => {
      const count = (event as CustomEvent<{ count?: number }>).detail?.count;
      if (typeof count === "number" && !cancelled) setMessageUnread(count);
    };

    loadUnread();
    const timer = window.setInterval(loadUnread, 5_000);
    window.addEventListener(MESSAGES_UNREAD_EVENT, onUnread);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(MESSAGES_UNREAD_EVENT, onUnread);
    };
  }, [isSystemAdmin]);

  const hideReferAndEarn = isPakistanCommunityRegion(user) || !isResidentFeatureEnabled(user?.resident_features, "refer_and_earn");
  const visibleCommunityGroups = communityNavGroups
    .map((group) => ({
      title: group.title,
      items: group.items
        .filter((item) => !(item.href === "/admin/billing" && user?.access?.billing_exempt))
        .filter((item) => !(item.href === "/admin/plaid" && !isPlaidAvailable(user)))
        .filter((item) => !(item.href === "/admin/kuickpay" && !isPakistanCommunityRegion(user)))
        .filter((item) => !(hideReferAndEarn && item.href === "/admin/refer-and-earn"))
        .filter((item) => {
          const path = item.href.split("?")[0] ?? item.href;
          if (path === "/admin/complaints" || path === "/admin/support-complaints") return true;
          const featureKey = adminFeatureForPath(item.href);
          return !featureKey || isResidentFeatureEnabled(user?.resident_features, featureKey);
        })
        .map((item) =>
          item.href === "/admin/messages" ? { ...item, badge: messageUnread } : item,
        ),
    }))
    .filter((group) => group.items.length > 0);

  const sections = isSystemAdmin
    ? [
        { title: "User Management", items: systemAdminNav.slice(0, 2) },
        { title: "Platform", items: systemAdminNav.slice(2) },
      ]
    : visibleCommunityGroups;

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 flex-col">
      {!hideBrand && (
        <div className="mb-3 shrink-0 border-b border-white/[0.07] pb-3">
          <Brand />
        </div>
      )}

      <nav className="nl-sidebar-scroll nl-sidebar-scroll--dark -mr-2 min-h-0 flex-1 overflow-y-auto pb-4 pl-3 pr-2 -ml-3">
        <NavSection items={overviewNav} pathname={pathname} onNavigate={onNavigate} />
        {sections.map((group) => (
          <NavSection
            key={group.title}
            title={group.title}
            items={group.items}
            pathname={pathname}
            onNavigate={onNavigate}
            collapsed={collapsed.has(group.title)}
            onToggle={() => toggleGroup(group.title)}
          />
        ))}
      </nav>

      {!isSystemAdmin ? (
        <div className="relative shrink-0 border-t border-white/[0.07] pt-3">
          <div className="-ml-3 pl-3">
            {communitySettingsNav.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ─── Decorative backdrop ─── */

function SidebarBackdrop() {
  return (
    <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full" viewBox="0 0 240 180" preserveAspectRatio="none" aria-hidden>
      <path d="M0 110 C 60 70, 120 150, 240 96 L240 180 L0 180 Z" fill="rgba(20,184,166,0.10)" />
      <path d="M0 140 C 80 110, 150 176, 240 132 L240 180 L0 180 Z" fill="rgba(20,184,166,0.08)" />
      <path d="M0 162 C 70 150, 170 178, 240 158" fill="none" stroke="rgba(245,158,11,0.35)" strokeWidth="1.2" />
    </svg>
  );
}

const SIDEBAR_SURFACE = "bg-[#0B2540] text-white";

/* ─── Public component ─── */

export function AdminSidebar({
  open,
  onClose,
}: {
  open?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();

  return (
    <>
      {/* Desktop sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 hidden h-dvh w-60 flex-col overflow-hidden px-3 py-4 md:flex ${SIDEBAR_SURFACE}`}>
        <SidebarBackdrop />
        <SidebarInner pathname={pathname} />
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden
          />
          <aside className={`absolute left-0 top-0 flex h-full w-[17.5rem] flex-col overflow-hidden px-3 py-4 shadow-2xl ${SIDEBAR_SURFACE}`}>
            <SidebarBackdrop />
            <div className="relative mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
              <Brand />
              <button
                onClick={onClose}
                className="rounded-xl p-2 text-[#8FA8BF] transition hover:bg-white/10 hover:text-white"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
            <SidebarInner pathname={pathname} onNavigate={onClose} hideBrand />
          </aside>
        </div>
      )}
    </>
  );
}
