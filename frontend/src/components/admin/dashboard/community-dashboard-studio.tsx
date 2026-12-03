"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Activity,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  CloudSun,
  CreditCard,
  Download,
  Droplets,
  Dumbbell,
  Flame,
  Layers,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  Moon,
  Search,
  PieChart,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  UserPlus,
  Users,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useAnchoredPopover } from "@/components/ui/use-anchored-popover";
import {
  EMPTY_DASHBOARD_STUDIO,
  type AdminDashboardActivityLog,
  type AdminDashboardAmenityUsage,
  type AdminDashboardData,
  type AdminDashboardEngagementCell,
  type AdminDashboardRecentRequest,
  type AdminDashboardReportTypePoint,
  type AdminDashboardUpcomingEvent,
} from "@/lib/api/dashboard";
import { getAmenityIcon } from "@/lib/admin/amenity-display";
import { parseActivityTimestamp } from "@/lib/api/activity-logs";
import { DashboardHeroArt } from "@/components/shared/dashboard-hero-art";
import { ServiceRequestsChart } from "@/components/admin/dashboard/service-requests-chart";

/* ------------------------------------------------------------------ */
/* Palette + shared surfaces                                           */
/* ------------------------------------------------------------------ */

const TEAL = "#14B8A6";
const TEAL_DEEP = "#0F766E";

const NAVY = "#1B4F8A";
const AMBER = "#F59E0B";

/** Categorical series: brand colours first, then deeper/lighter brand tints. */
const SERIES = [
  { solid: TEAL, soft: "#E6FAF6", ink: "#0F766E" },
  { solid: NAVY, soft: "#E8F1FA", ink: NAVY },
  { solid: AMBER, soft: "#FEF3DC", ink: "#B45309" },
  { solid: "#0F766E", soft: "#E3F5F2", ink: "#0F766E" },
  { solid: "#5B8FC9", soft: "#EAF1FA", ink: "#2E6BAE" },
  { solid: "#94A3B8", soft: "#F1F5F9", ink: "#475569" },
] as const;
const seriesAt = (index: number) => SERIES[index % SERIES.length];

/* Brand palette: teal #14B8A6 · navy #1B4F8A · amber #F59E0B, plus tints. */
const MIX_COLOR: Record<string, string> = {
  Amenities: TEAL,
  Maintenance: NAVY,
  "Access & security": AMBER,
  Cleaning: "#5EEAD4",
  Others: "#94A3B8",
};
const MIX_FALLBACK = [TEAL, NAVY, AMBER, "#5EEAD4", "#7FA3CC", "#94A3B8"];

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const BANDS = [
  { key: "Morning", label: "Morning", hours: "5–11 AM" },
  { key: "Afternoon", label: "Afternoon", hours: "12–4 PM" },
  { key: "Evening", label: "Evening", hours: "5–9 PM" },
  { key: "Night", label: "Night", hours: "10 PM–4 AM" },
] as const;

const card =
  "studio-card relative overflow-hidden rounded-[1.35rem] border border-[#E6EFF5] bg-white shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_18px_40px_-30px_rgba(10,42,67,0.35)]";

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function relTime(value: string) {
  const date = parseActivityTimestamp(value) ?? new Date(value);
  const diff = Date.now() - date.getTime();
  if (!Number.isFinite(diff) || diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 86_400_000) {
    const hours = Math.floor(diff / 3_600_000);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(diff / 86_400_000);
  if (days < 14) return `${days} day${days === 1 ? "" : "s"} ago`;
  return "";
}

/** Calendar time first, then how long ago. Both come from the same UTC instant. */
function titleCase(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function wholePercents(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return counts.map(() => 0);
  const exact = counts.map((count) => (count / total) * 100);
  const shares = exact.map((value) => Math.floor(value));
  const left = 100 - shares.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - shares[index] }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let step = 0; step < left; step += 1) shares[order[step % order.length].index] += 1;
  return shares;
}

/** Rounded axis ceiling with 5 evenly spaced ticks (0 included). */
function niceAxis(peak: number) {
  if (peak <= 4) return { max: 4, ticks: [0, 1, 2, 3, 4] };
  const rough = peak / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? rough;
  const nice = Math.ceil(step);
  return { max: nice * 4, ticks: [0, nice, nice * 2, nice * 3, nice * 4] };
}

/** Catmull-Rom → cubic bezier smooth path through points. */
function smoothPath(points: [number, number][]) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`;
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const t = 0.18;
    const c1x = p1[0] + (p2[0] - p0[0]) * t;
    const c1y = p1[1] + (p2[1] - p0[1]) * t;
    const c2x = p2[0] - (p3[0] - p1[0]) * t;
    const c2y = p2[1] - (p3[1] - p1[1]) * t;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const escape = (cell: string | number) => {
    const text = String(cell ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const blob = new Blob([rows.map((row) => row.map(escape).join(",")).join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

function Dropdown<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  icon: Icon,
  compact = false,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { key: T; label: string }[];
  ariaLabel: string;
  icon?: LucideIcon;
  compact?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.key === value);
  const { style, placement, ready } = useAnchoredPopover(open, triggerRef, {
    popoverRef,
    width: 184,
    align: "right",
    gap: 8,
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`inline-flex items-center gap-1.5 rounded-full border bg-white font-semibold text-[#0A2A43] transition-all duration-200 hover:border-[#BFE9E2] hover:shadow-[0_6px_16px_-12px_rgba(15,118,110,0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]/35 ${
          compact ? "h-7 px-2.5 text-[11px]" : "h-9 px-3.5 text-[12px]"
        } ${open ? "border-[#99E3D8] ring-2 ring-[#14B8A6]/15" : "border-[#E3ECF3]"}`}
      >
        {Icon ? <Icon className="h-3.5 w-3.5 text-[#0F766E]" strokeWidth={2.2} aria-hidden /> : null}
        <span className="whitespace-nowrap">{selected?.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          strokeWidth={2.4}
          aria-hidden
        />
      </button>
      {open && ready && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popoverRef}
              role="listbox"
              aria-label={ariaLabel}
              data-placement={placement}
              style={{ ...style, zIndex: 350 }}
              className="overflow-hidden rounded-2xl border border-[#E3ECF3] bg-white p-1.5 shadow-[0_18px_44px_-14px_rgba(10,42,67,0.28)]"
            >
              {options.map((option) => {
                const active = option.key === value;
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(option.key);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[12px] font-medium transition-colors ${
                      active ? "bg-[#ECFDF9] text-[#0F766E]" : "text-slate-600 hover:bg-[#F6FAFC] hover:text-[#0A2A43]"
                    }`}
                  >
                    {option.label}
                    {active ? <Check className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden /> : null}
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function CardHeader({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#ECFDF9] to-[#E0F5FF] text-[#0F766E] ring-1 ring-inset ring-[#D3F2EC]">
          <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-[#0A2A43]">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[12px] leading-snug text-slate-500">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

function EmptyState({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#F3F8FB] text-slate-400 ring-1 ring-inset ring-[#E6EFF5]">
        <Icon className="h-5 w-5" strokeWidth={1.9} aria-hidden />
      </span>
      <p className="text-[13px] font-semibold text-[#0A2A43]">{title}</p>
      <p className="max-w-[16rem] text-[12px] leading-snug text-slate-400">{hint}</p>
    </div>
  );
}

function DeltaPill({ value, suffix = "", neutralLabel }: { value: number; suffix?: string; neutralLabel?: string }) {
  if (value === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
        <ArrowRight className="h-3 w-3" strokeWidth={2.6} aria-hidden />
        {neutralLabel ?? `0${suffix}`}
      </span>
    );
  }
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${up ? "text-[#0F9F8A]" : "text-rose-500"}`}>
      <Icon className="h-3.5 w-3.5" strokeWidth={2.6} aria-hidden />
      {up ? "+" : ""}
      {value}
      {suffix}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function DayIcon() {
  const hour = new Date().getHours();
  const Icon = hour < 12 ? Sun : hour < 17 ? CloudSun : Moon;
  return <Icon className="h-3.5 w-3.5" strokeWidth={2.3} aria-hidden />;
}

function HeroStat({ icon: Icon, value, label, tone }: { icon: LucideIcon; value: ReactNode; label: string; tone: (typeof SERIES)[number] }) {
  return (
    <span className="inline-flex items-center gap-2.5 rounded-2xl border border-white/90 bg-white/75 py-1.5 pl-1.5 pr-3.5 shadow-[0_8px_20px_-16px_rgba(10,42,67,0.55)] backdrop-blur-sm">
      <span className="grid h-8 w-8 place-items-center rounded-xl" style={{ background: tone.soft, color: tone.ink }}>
        <Icon className="h-4 w-4" strokeWidth={2.1} aria-hidden />
      </span>
      <span className="leading-none">
        <span className="block text-[15px] font-bold tabular-nums text-[#0A2A43]">{value}</span>
        <span className="mt-1 block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">{label}</span>
      </span>
    </span>
  );
}

function Hero({
  adminName,
  community,
  units,
  residents,
}: {
  adminName: string;
  community: string;
  units: number;
  residents: number;
}) {
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  return (
    <section className="studio-hero relative isolate overflow-hidden rounded-[1.75rem] border border-[#D5F1EC] sm:pr-[min(42vw,18rem)] lg:pr-[25rem]">
      <svg className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-20 w-full" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden>
        <path d="M0 84 C 220 40, 420 120, 640 78 S 1020 34, 1200 66 L1200 120 L0 120 Z" fill="rgba(20,184,166,0.10)" />
        <path d="M0 104 C 260 72, 520 128, 780 98 S 1080 80, 1200 94 L1200 120 L0 120 Z" fill="rgba(27,79,138,0.06)" />
        <path d="M0 112 C 260 86, 520 126, 780 104 S 1080 90, 1200 102" fill="none" stroke="rgba(245,158,11,0.6)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg className="pointer-events-none absolute -left-10 -top-16 -z-10 h-56 w-56 opacity-60" viewBox="0 0 200 200" aria-hidden>
        <circle cx="100" cy="100" r="60" fill="none" stroke="rgba(20,184,166,0.16)" strokeWidth="1" />
        <circle cx="100" cy="100" r="82" fill="none" stroke="rgba(20,184,166,0.10)" strokeWidth="1" />
        <circle cx="100" cy="100" r="98" fill="none" stroke="rgba(245,158,11,0.18)" strokeWidth="1" strokeDasharray="2 6" />
      </svg>
      <DashboardHeroArt tone="community" size="tall" bleedTop fit="hero" className="!bottom-0 max-sm:!hidden lg:right-3" />
      <div className="relative z-10 px-5 py-6 sm:px-8 sm:py-7">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-medium text-slate-600">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-[#FEF3DC] text-[#D97706] ring-1 ring-inset ring-[#FBE3B0]">
            <DayIcon />
          </span>
          <span>
            {greeting()}, <span className="font-semibold text-[#0A2A43]">{adminName}</span>
          </span>
          <span className="h-1 w-1 rounded-full bg-slate-300" aria-hidden />
          <span className="text-slate-500">{today}</span>
        </p>
        <div className="mt-2.5 flex items-center gap-2.5">
          <h2 className="truncate text-[1.7rem] font-bold leading-tight tracking-[-0.03em] text-[#0A2A43] sm:text-[2.15rem]">{community}</h2>
          <BadgeCheck className="h-6 w-6 shrink-0 fill-[#14B8A6] text-white" strokeWidth={2} aria-label="Verified community" />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <HeroStat icon={Building2} value={units} label="Units" tone={SERIES[1]} />
          <HeroStat icon={Users} value={residents} label="Residents" tone={SERIES[0]} />
          <span className="inline-flex items-center gap-2 rounded-full border border-white/90 bg-white/75 px-3 py-2 text-[11.5px] font-semibold text-[#0F766E] backdrop-blur-sm">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Active community
          </span>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Toolbar                                                             */
/* ------------------------------------------------------------------ */

const SECTIONS = [
  { id: "studio-members", label: "Members", icon: Users },
  { id: "studio-requests", label: "Requests", icon: Wrench },
  { id: "studio-amenities", label: "Amenities", icon: Dumbbell },
  { id: "studio-activity", label: "Activity", icon: Activity },
] as const;

function Toolbar({ generatedAt, onExport }: { generatedAt: string; onExport: () => void }) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <nav aria-label="Dashboard sections" className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
        <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#E3ECF3] bg-white px-3.5 text-[12px] font-semibold text-[#0A2A43]">
          <Layers className="h-3.5 w-3.5 text-[#0F766E]" strokeWidth={2.2} aria-hidden />
          Jump to
        </span>
        <span className="h-5 w-px shrink-0 bg-[#E3ECF3]" aria-hidden />
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={(event) => {
              const target = document.getElementById(id);
              if (!target) return;
              event.preventDefault();
              target.scrollIntoView({ behavior: "smooth", block: "start" });
              target.classList.remove("studio-flash");
              void target.offsetWidth;
              target.classList.add("studio-flash");
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#E3ECF3] bg-white px-3.5 text-[12px] font-semibold text-slate-600 transition-all duration-200 hover:-translate-y-px hover:border-[#BFE9E2] hover:text-[#0A2A43] hover:shadow-[0_8px_18px_-14px_rgba(15,118,110,0.8)]"
          >
            <Icon className="h-3.5 w-3.5 text-slate-400" strokeWidth={2.2} aria-hidden />
            {label}
          </a>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="hidden items-center gap-1.5 text-[11.5px] font-medium text-slate-400 sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
          Updated {relTime(generatedAt)}
        </span>
        <button
          type="button"
          onClick={onExport}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-r from-[#14B8A6] to-[#0F766E] px-4 text-[12.5px] font-semibold text-white shadow-[0_10px_22px_-12px_rgba(15,118,110,0.9)] transition-all duration-200 hover:-translate-y-px hover:shadow-[0_14px_26px_-12px_rgba(15,118,110,0.95)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]/40 focus-visible:ring-offset-2"
        >
          <Download className="h-4 w-4" strokeWidth={2.3} aria-hidden />
          Export
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* KPI cards                                                           */
/* ------------------------------------------------------------------ */

function MiniBars({ values, labels, accent }: { values: number[]; labels: string[]; accent: string }) {
  const peak = Math.max(...values, 1);
  const last = values.length - 1;
  return (
    <div className="flex h-[3.9rem] w-full flex-col">
      <div className="flex min-h-0 flex-1 items-end gap-[5px]" aria-hidden>
        {values.map((value, index) => (
          <span key={index} className="relative flex h-full flex-1 items-end">
            <span
              className="studio-bar block w-full rounded-[5px]"
              style={{
                height: value === 0 ? "4px" : `${Math.max((value / peak) * 100, 14)}%`,
                background: value === 0 ? "#E7EEF3" : index === last ? accent : `color-mix(in srgb, ${accent} 38%, white)`,
                animationDelay: `${index * 50}ms`,
              }}
            />
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
        <span>{labels[0]}</span>
        <span>{labels[last]}</span>
      </div>
    </div>
  );
}

function MiniRing({ pct, accent, caption }: { pct: number; accent: string; caption: string }) {
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, pct));
  const label = clamped > 0 && clamped < 1 ? "<1%" : `${Math.round(clamped)}%`;
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative h-[3.6rem] w-[3.6rem] shrink-0">
        <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="30" cy="30" r={radius} fill="none" stroke="#EEF3F7" strokeWidth="6.5" />
          <circle
            cx="30"
            cy="30"
            r={radius}
            fill="none"
            stroke={accent}
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeDasharray={`${clamped === 0 ? 0 : Math.max((clamped / 100) * circumference, 3)} ${circumference}`}
            className="transition-all duration-700"
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-[11px] font-bold tabular-nums text-[#0A2A43]">{label}</span>
      </div>
      <span className="max-w-[4rem] text-[10.5px] font-medium leading-tight text-slate-400 xl:hidden 2xl:block">{caption}</span>
    </div>
  );
}

function MiniBreakdown({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const shown = parts.filter((part) => part.value > 0);
  if (total === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-100">
        <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
        Inbox zero
      </span>
    );
  }
  return (
    <div className="w-full">
      <div className="flex h-2 w-full gap-[3px] overflow-hidden rounded-full" aria-hidden>
        {shown.map((part) => (
          <span key={part.label} className="h-full rounded-full" style={{ flexGrow: part.value, background: part.color }} />
        ))}
      </div>
      <ul className="mt-2 space-y-0.5">
        {shown.slice(0, 3).map((part) => (
          <li key={part.label} className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-500">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: part.color }} />
            <span className="flex-1 truncate">{part.label}</span>
            <span className="font-bold tabular-nums text-[#0A2A43]">{part.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function KpiCard({
  label,
  value,
  caption,
  icon: Icon,
  accent,
  wash,
  href,
  visual,
  alert = false,
}: {
  label: string;
  value: number;
  caption: ReactNode;
  icon: LucideIcon;
  accent: string;
  wash: string;
  href: string;
  visual: ReactNode;
  alert?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`${card} group flex min-h-[8.75rem] flex-col p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_26px_48px_-30px_rgba(10,42,67,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14B8A6]/35 sm:p-[1.1rem]`}
    >
      <span
        className="absolute inset-y-4 left-0 w-[3px] rounded-r-full opacity-70 transition-all duration-300 group-hover:inset-y-3 group-hover:opacity-100"
        style={{ background: accent }}
        aria-hidden
      />
      <div className="flex items-center gap-2.5 pr-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-transform duration-300 group-hover:rotate-[-6deg] group-hover:scale-105" style={{ background: wash, color: accent }}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden />
        </span>
        <p className="min-w-0 text-[12.5px] font-semibold leading-tight text-[#33536B]">{label}</p>
      </div>
      <div className="mt-3 flex flex-1 items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col self-stretch">
          <p className="flex items-center gap-2 text-[2rem] font-bold leading-none tracking-[-0.035em] tabular-nums text-[#0A2A43]">
            {value}
            {alert ? (
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-50" style={{ background: accent }} />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full" style={{ background: accent }} />
              </span>
            ) : null}
          </p>
          <div className="mt-auto pt-2.5">{caption}</div>
        </div>
        <div className="flex w-[6.5rem] shrink-0 items-end justify-end xl:w-[5.75rem] 2xl:w-[7.5rem]">{visual}</div>
      </div>
      <ArrowUpRight
        className="absolute right-3 top-3 h-4 w-4 opacity-0 transition-all duration-300 group-hover:opacity-100"
        style={{ color: accent }}
        aria-hidden
      />
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Member growth (smooth area chart)                                   */
/* ------------------------------------------------------------------ */

function MemberGrowthChart({ points, quiet = false }: { points: { month: string; count: number }[]; quiet?: boolean }) {
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const width = 560;
  const height = 210;
  const pad = { top: 18, right: 18, bottom: 28, left: 32 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const axis = niceAxis(Math.max(...points.map((p) => p.count), 0));
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;
  const xy: [number, number][] = points.map((p, i) => [
    pad.left + (points.length > 1 ? i * step : innerW / 2),
    pad.top + innerH - (p.count / axis.max) * innerH,
  ]);
  const line = smoothPath(xy);
  const area = xy.length ? `${line} L ${xy[xy.length - 1][0]} ${pad.top + innerH} L ${xy[0][0]} ${pad.top + innerH} Z` : "";
  const last = points.length - 1;
  const active = hover ?? last;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full overflow-visible" role="img" aria-label="New members per month">
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={TEAL} stopOpacity="0.32" />
            <stop offset="100%" stopColor={TEAL} stopOpacity="0" />
          </linearGradient>
        </defs>
        {axis.ticks.map((tick) => {
          const y = pad.top + innerH - (tick / axis.max) * innerH;
          return (
            <g key={tick}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#EDF2F7" strokeDasharray={tick === 0 ? undefined : "3 5"} />
              <text x={pad.left - 10} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10.5px] font-medium tabular-nums">
                {tick}
              </text>
            </g>
          );
        })}
        <path d={area} fill={`url(#${gradientId})`} className="studio-area" />
        <path d={line} fill="none" stroke={TEAL} strokeWidth="2.6" strokeLinecap="round" pathLength={1} className="studio-line" />
        {xy.map(([x, y], i) => (
          <g key={points[i].month}>
            {i === active ? <line x1={x} x2={x} y1={pad.top} y2={pad.top + innerH} stroke={AMBER} strokeOpacity="0.55" strokeDasharray="3 4" /> : null}
            <circle
              cx={x}
              cy={y}
              r={i === active ? 6.5 : 4}
              fill={i === active ? AMBER : "#fff"}
              stroke={i === active ? "#fff" : NAVY}
              strokeWidth={i === active ? 3 : 2.2}
              style={i === active ? { filter: "drop-shadow(0 3px 6px rgba(245,158,11,0.45))" } : undefined}
              className="transition-all duration-200"
            />
            <text x={x} y={height - 6} textAnchor="middle" className={`text-[10.5px] ${i === active ? "fill-[#1B4F8A] font-bold" : "fill-slate-400 font-medium"}`}>
              {points[i].month}
            </text>
            <rect
              x={x - step / 2}
              y={pad.top}
              width={Math.max(step, 24)}
              height={innerH + pad.bottom}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            />
          </g>
        ))}
      </svg>
      {xy[active] && !quiet ? (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-lg bg-[#0A2A43] px-2.5 py-1.5 text-center text-[11px] font-semibold text-white shadow-lg transition-all duration-200"
          style={{ left: `${(xy[active][0] / width) * 100}%`, top: `calc(${(xy[active][1] / height) * 100}% - 12px)` }}
        >
          <span className="tabular-nums">{points[active].count}</span> joined
          <span className="absolute left-1/2 top-full -ml-1 h-0 w-0 border-x-4 border-t-4 border-x-transparent border-t-[#0A2A43]" />
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Requests donut                                                      */
/* ------------------------------------------------------------------ */

function RequestsDonut({ items }: { items: AdminDashboardReportTypePoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const slices = items.filter((item) => item.count > 0);
  const total = slices.reduce((sum, item) => sum + item.count, 0);
  const shares = wholePercents(slices.map((item) => item.count));
  const radius = 62;
  const stroke = 22;
  const circumference = 2 * Math.PI * radius;
  const gap = slices.length > 1 ? 3 : 0;
  const lengths = slices.map((item) => (total > 0 ? (item.count / total) * circumference : 0));
  const offsets = lengths.map((_, index) => lengths.slice(0, index).reduce((sum, value) => sum + value, 0));

  if (total === 0) {
    return <EmptyState icon={PieChart} title="No requests yet" hint="When residents raise service requests or bills, the mix appears here." />;
  }

  return (
    <div className="flex flex-1 flex-col items-center gap-6 sm:flex-row sm:gap-8">
      <div className="relative h-[11.5rem] w-[11.5rem] shrink-0">
        <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" role="img" aria-label="Requests by type">
          <circle cx="90" cy="90" r={radius} fill="none" stroke="#EEF5F8" strokeWidth={stroke} />
          {slices.map((item, index) => {
            const dash = Math.max(lengths[index] - gap, 1.5);
            const color = MIX_COLOR[item.type] ?? MIX_FALLBACK[index % MIX_FALLBACK.length];
            return (
              <circle
                key={item.type}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth={hover === index ? stroke + 5 : stroke}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offsets[index]}
                className="cursor-pointer transition-all duration-300"
                style={{ opacity: hover != null && hover !== index ? 0.4 : 1 }}
                onMouseEnter={() => setHover(index)}
                onMouseLeave={() => setHover(null)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <p className="text-[2rem] font-bold leading-none tracking-[-0.03em] tabular-nums text-[#0A2A43]">
              {hover != null ? slices[hover].count : total}
            </p>
            <p className="mt-1 max-w-[6rem] text-[11px] font-semibold leading-tight text-slate-500">
              {hover != null ? slices[hover].type : "Total requests"}
            </p>
          </div>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1">
        {slices.map((item, index) => {
          const color = MIX_COLOR[item.type] ?? MIX_FALLBACK[index % MIX_FALLBACK.length];
          return (
            <li
              key={item.type}
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover(null)}
              className={`flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${hover === index ? "bg-[#F3FBF9]" : ""}`}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white" style={{ background: color, boxShadow: `0 0 0 1px ${color}55` }} />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#33536B]">{item.type}</span>
              <span className="text-[11px] tabular-nums text-slate-400">{item.count}</span>
              <span className="w-10 text-right text-[13px] font-bold tabular-nums text-[#0A2A43]">{shares[index]}%</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Amenity utilization                                                 */
/* ------------------------------------------------------------------ */

function AmenityBars({ items }: { items: AdminDashboardAmenityUsage[] }) {
  const shown = items.slice(0, 5);
  const total = shown.reduce((sum, item) => sum + item.bookings, 0);
  const shares = wholePercents(shown.map((item) => item.bookings));
  const peak = Math.max(...shares, 1);
  const axisMax = Math.min(100, Math.max(20, Math.ceil(peak / 20) * 20));
  const axisTicks = [5, 4, 3, 2, 1, 0].map((step) => Math.round((axisMax / 5) * step));

  if (shown.length === 0) {
    return <EmptyState icon={Dumbbell} title="No amenities yet" hint="Add amenities so residents can book them; usage shows up here." />;
  }
  if (total === 0) {
    return <EmptyState icon={CalendarDays} title="No bookings in the last 30 days" hint="Once residents book an amenity, its share of bookings appears here." />;
  }

  return (
    <div className="flex min-w-0 flex-1 gap-2 sm:gap-3">
      <div className="flex w-9 shrink-0 flex-col justify-between pb-[3.25rem] pt-6 text-right text-[10.5px] font-medium tabular-nums text-slate-400" aria-hidden>
        {axisTicks.map((tick) => (
          <span key={tick}>{tick}%</span>
        ))}
      </div>
      <div className="relative flex min-w-0 flex-1 items-end justify-around gap-2 sm:gap-4">
        <div className="pointer-events-none absolute inset-x-0 bottom-[3.25rem] top-6 flex flex-col justify-between" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((line) => (
            <span key={line} className={`h-px w-full ${line === 5 ? "bg-[#E6EEF4]" : "border-t border-dashed border-[#EEF3F7]"}`} />
          ))}
        </div>
        {shown.map((item, index) => {
          const Icon = getAmenityIcon(item.icon_key, item.name);
          const share = shares[index];
          const height = share === 0 ? 2 : Math.max((share / axisMax) * 100, 6);
          const top = share === peak;
          const tone = seriesAt(index);
          return (
            <div key={item.id} className="group relative flex h-64 min-w-0 flex-1 flex-col items-center sm:h-[16.5rem]">
              <div className="relative flex w-full max-w-[4.5rem] flex-1 flex-col justify-end pt-6">
                <span
                  className="absolute left-1/2 -translate-x-1/2 text-[13px] font-bold tabular-nums text-[#0A2A43] transition-transform duration-300 group-hover:-translate-y-0.5"
                  style={{ bottom: `calc(${height}% + 6px)` }}
                >
                  {share}%
                </span>
                <span
                  className="studio-bar block w-full rounded-t-xl rounded-b-[4px] transition-all duration-300 group-hover:brightness-105"
                  style={{
                    height: `${height}%`,
                    background: tone.solid,
                    boxShadow: top ? `0 16px 24px -16px ${tone.solid}` : undefined,
                    animationDelay: `${index * 70}ms`,
                  }}
                  title={`${item.bookings} booking${item.bookings === 1 ? "" : "s"} in the last 30 days`}
                />
              </div>
              <span className="mt-3 grid h-7 w-7 place-items-center rounded-lg" style={{ background: tone.soft, color: tone.ink }}>
                <Icon size={15} strokeWidth={2} aria-hidden />
              </span>
              <span className="mt-1 w-full truncate text-center text-[11.5px] font-medium text-[#33536B]" title={item.name}>
                {item.name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Engagement heatmap                                                  */
/* ------------------------------------------------------------------ */

function heatColor(amount: number) {
  const stops: [number, number, number][] = [
    [214, 245, 239],
    [94, 214, 196],
    [20, 184, 166],
    [27, 79, 138],
  ];
  const scaled = Math.min(1, Math.max(0, amount)) * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(scaled));
  const blend = scaled - index;
  const rgb = stops[index].map((value, slot) => Math.round(value + (stops[index + 1][slot] - value) * blend));
  return `rgb(${rgb.join(", ")})`;
}

function EngagementHeatmap({ cells }: { cells: AdminDashboardEngagementCell[] }) {
  const [hover, setHover] = useState<{ day: string; band: string; count: number } | null>(null);
  const lookup = new Map(cells.map((cell) => [`${cell.band}:${cell.day}`, cell.count]));
  const max = Math.max(0, ...cells.map((cell) => cell.count));
  const total = cells.reduce((sum, cell) => sum + cell.count, 0);
  const busiest = cells.reduce<AdminDashboardEngagementCell | null>((best, cell) => (cell.count > (best?.count ?? 0) ? cell : best), null);

  if (total === 0) {
    return <EmptyState icon={Flame} title="Quiet so far" hint="Resident activity by day and time builds up here as people use the app." />;
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="grid grid-cols-[2.5rem_repeat(4,minmax(0,1fr))] gap-x-1.5 gap-y-1.5">
        <span aria-hidden />
        {BANDS.map((band) => (
          <span key={band.key} className="pb-1 text-center leading-tight">
            <span className="block text-[11px] font-semibold text-[#33536B]">{band.label}</span>
            <span className="block text-[9.5px] font-medium text-slate-400">{band.hours}</span>
          </span>
        ))}
        {DAYS.map((day) => (
          <div key={day} className="contents">
            <span className="flex items-center text-[11.5px] font-semibold text-[#33536B]">{day}</span>
            {BANDS.map((band) => {
              const count = lookup.get(`${band.key}:${day}`) ?? 0;
              const isHover = hover?.day === day && hover.band === band.key;
              const isPeak = busiest != null && busiest.count > 0 && busiest.day === day && busiest.band === band.key;
              return (
                <span
                  key={`${day}-${band.key}`}
                  onMouseEnter={() => setHover({ day, band: band.key, count })}
                  onMouseLeave={() => setHover(null)}
                  className={`relative h-[1.15rem] rounded-full transition-all duration-200 ${isHover ? "scale-y-125 ring-2 ring-[#1B4F8A]/30" : ""}`}
                  style={{ background: count === 0 ? "#F1F6F9" : heatColor(count / Math.max(max, 1)) }}
                  aria-label={`${count} on ${day} ${band.label.toLowerCase()}`}
                >
                  {isPeak ? <span className="absolute right-1.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-[#F59E0B] ring-2 ring-white" aria-hidden /> : null}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F5F8] pt-3">
        <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
          Low
          {[0.08, 0.35, 0.6, 0.82, 1].map((step) => (
            <span key={step} className="h-2.5 w-4 rounded-full" style={{ background: heatColor(step) }} />
          ))}
          High
          <span className="ml-2 inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F59E0B] ring-2 ring-white shadow-[0_0_0_1px_#FBE3B0]" />
            Peak
          </span>
        </div>
        <p className="text-[11px] font-medium text-slate-500">
          {hover ? (
            <>
              <span className="font-bold tabular-nums text-[#0A2A43]">{hover.count}</span> actions · {hover.day} {hover.band.toLowerCase()}
            </>
          ) : busiest ? (
            <>
              Busiest: <span className="font-semibold text-[#B45309]">{busiest.day} {busiest.band.toLowerCase()}</span>
            </>
          ) : null}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Service request trend (this vs last month)                          */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Activity & upcoming                                                 */
/* ------------------------------------------------------------------ */

type FeedItem = {
  key: string;
  icon: LucideIcon;
  tone: Tone;
  title: string;
  meta: string;
  at: string;
  source: "person" | "system";
  topic: "signin" | "payment" | "request" | "notice" | "other";
  /** Device, app, and network. Shown under the person on sign-ins. */
  origin?: string;
  badge?: { label: string; tone: Tone };
  href?: string;
  /** Keep the detail line readable when it names communities and a unit. */
  wrapMeta?: boolean;
};

function requestStatus(status: string): { label: string; tone: Tone } {
  const key = status.toLowerCase();
  if (["resolved", "closed"].includes(key)) return { label: titleCase(key), tone: "teal" };
  if (["in_progress", "assigned", "acknowledged", "in_review", "scheduled"].includes(key)) return { label: titleCase(key), tone: "amber" };
  if (["cancelled", "rejected", "dismissed"].includes(key)) return { label: titleCase(key), tone: "slate" };
  return { label: key === "submitted" ? "New" : titleCase(key), tone: "sky" };
}

function requestIcon(category: string): LucideIcon {
  const key = category.toLowerCase();
  if (/water|plumb|leak/.test(key)) return Droplets;
  if (/electr|power/.test(key)) return Zap;
  if (/secur|access|park/.test(key)) return ShieldCheck;
  if (/clean|pest/.test(key)) return Sparkles;
  return Wrench;
}

/** Password resets, codes, and tokens stay off the card. Sign-ins stay on. */
const NOISY_LOG = /\b(otp|verification code|password|token|session)\b/i;
const SIGN_IN_TEXT = /\b(log[ _-]?in|log[ _-]?out|sign(ed)?[ _-]?(in|out))\b/i;

function isAccessLog(log: AdminDashboardActivityLog) {
  return /^(login|logout|failed_login|guest_login)$/.test(log.action);
}

function isMeaningfulLog(log: AdminDashboardActivityLog) {
  if (isAccessLog(log)) return true;
  const blob = `${log.action} ${log.log_type}`;
  return !NOISY_LOG.test(`${blob} ${log.description ?? ""}`) && !SIGN_IN_TEXT.test(blob);
}

const TONE = {
  teal: { icon: "bg-[#ECFDF9] text-[#0F766E] ring-[#CDEFE8]", badge: "bg-emerald-50 text-emerald-700 ring-emerald-100" },
  amber: { icon: "bg-[#FEF3DC] text-[#D97706] ring-[#FBE3B0]", badge: "bg-amber-50 text-amber-700 ring-amber-100" },
  sky: { icon: "bg-[#E8F1FA] text-[#1B4F8A] ring-[#D3E3F3]", badge: "bg-[#E8F1FA] text-[#1B4F8A] ring-[#D3E3F3]" },
  violet: { icon: "bg-violet-50 text-violet-600 ring-violet-100", badge: "bg-violet-50 text-violet-700 ring-violet-100" },
  rose: { icon: "bg-rose-50 text-rose-500 ring-rose-100", badge: "bg-rose-50 text-rose-600 ring-rose-100" },
  slate: { icon: "bg-slate-50 text-slate-500 ring-slate-200", badge: "bg-slate-100 text-slate-500 ring-slate-200" },
} as const;
type Tone = keyof typeof TONE;

function isCommunitySwitch(log: AdminDashboardActivityLog) {
  return log.action === "switched_community" || /switched active community/i.test(log.description ?? "");
}

function roleBadge(role: string | null | undefined): { label: string; tone: Tone } | undefined {
  switch (role) {
    case "resident":
      return { label: "Resident", tone: "teal" };
    case "community_admin":
      return { label: "Admin", tone: "sky" };
    case "moderator":
      return { label: "Moderator", tone: "violet" };
    case "admin":
    case "system_admin":
      return { label: "System", tone: "slate" };
    default:
      return undefined;
  }
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The action itself: communities and unit, without the person's name. */
function switchActivity(log: AdminDashboardActivityLog) {
  const stored = log.activity?.trim();
  const from = log.from_community_name?.trim();
  const to = (log.to_community_name || log.community_name)?.trim();
  const unit = log.unit_number?.trim();
  let route = stored || "";
  if (!route) {
    if (from && to && from.toLowerCase() !== to.toLowerCase()) route = `Switched from ${from} to ${to}`;
    else if (to) route = `Switched to ${to}`;
    else if (from) route = `Left ${from}`;
    else {
      const description = (log.description ?? "").trim();
      const who = log.user_name?.trim();
      const stripped = who ? description.replace(new RegExp(`^${escapeRegExp(who)}(?:\\s*\\([^)]*\\))?\\s+`, "i"), "") : description;
      route = stripped && !/^switched active community$/i.test(stripped) ? stripped.charAt(0).toUpperCase() + stripped.slice(1) : "Switched their active community";
    }
  }
  if (unit && !route.toLowerCase().includes(`unit ${unit.toLowerCase()}`)) {
    route += ` · ${unit.includes(",") ? "Units" : "Unit"} ${unit}`;
  }
  return route;
}

function humanActivityText(description: string, action: string) {
  const raw = description.trim();
  const api = raw.match(/API error on\s+(GET|POST|PUT|PATCH|DELETE)\s+(\S+)/i);
  if (api) {
    const path = api[2].toLowerCase();
    if (path.includes("payment")) return "Payments failed to load";
    if (path.includes("bill")) return "A bill failed to load";
    if (path.includes("notice")) return "Notices failed to load";
    if (path.includes("event")) return "Events failed to load";
    if (path.includes("complaint")) return "Complaints failed to load";
    return "A page failed to load";
  }
  if (raw) return raw.charAt(0).toUpperCase() + raw.slice(1);
  return titleCase(action || "Activity");
}

function activityActor(log: AdminDashboardActivityLog) {
  return log.user_name?.trim() || "Unknown user";
}

function activityRole(log: AdminDashboardActivityLog) {
  return log.user_role_label?.trim() || roleBadge(log.user_role)?.label || "";
}

function describeLog(log: AdminDashboardActivityLog): { icon: LucideIcon; tone: Tone; badge?: string } {
  if (isCommunitySwitch(log)) return { icon: ArrowLeftRight, tone: "sky" };
  if (log.action === "failed_login") return { icon: ShieldAlert, tone: "rose", badge: "Failed" };
  if (log.action === "logout") return { icon: LogOut, tone: "slate" };
  if (log.action === "guest_login") return { icon: LogIn, tone: "violet", badge: log.channel || "Guest" };
  if (log.action === "login") return { icon: LogIn, tone: "sky", badge: log.channel || undefined };
  const text = `${log.action} ${log.log_type} ${log.description}`.toLowerCase();
  if (/payment|paid|bill|invoice|kuickpay|plaid/.test(text)) {
    if (/fail|declin|error/.test(text)) return { icon: CreditCard, tone: "rose", badge: "Failed" };
    return { icon: CreditCard, tone: "teal", badge: /succe|paid|complet/.test(text) ? "Paid" : undefined };
  }
  if (/notice|announce|alert/.test(text)) return { icon: Megaphone, tone: "sky", badge: /publish/.test(text) ? "Published" : undefined };
  if (/event/.test(text)) return { icon: CalendarDays, tone: "violet", badge: /publish/.test(text) ? "Published" : undefined };
  if (/reject|ban|suspend/.test(text)) return { icon: ShieldAlert, tone: "rose", badge: titleCase(text.match(/reject|ban|suspend/)?.[0] ?? "Action") };
  if (/member|invite|register|approv|join/.test(text)) return { icon: UserPlus, tone: "teal", badge: /approv/.test(text) ? "Approved" : undefined };
  if (/book|amenit/.test(text)) return { icon: Dumbbell, tone: "violet" };
  if (/post|comment|like|repl/.test(text)) return { icon: MessageSquare, tone: "sky" };
  return { icon: Activity, tone: "slate" };
}

function eventWhen(event: AdminDashboardUpcomingEvent) {
  if (!event.event_date) return { day: "—", month: "", label: "Date to be confirmed" };
  const date = new Date(`${event.event_date.slice(0, 10)}T00:00:00`);
  const days = Math.round((date.getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
  const label = days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
  return {
    day: date.toLocaleDateString(undefined, { day: "numeric" }),
    month: date.toLocaleDateString(undefined, { month: "short" }),
    label: event.event_time ? `${label} · ${event.event_time}` : label,
  };
}

type ActivityKind = "all" | "signins" | "payments" | "requests" | "notices";
type ActivityRange = "all" | "7d" | "30d" | "month";
type ActivitySource = "all" | "people" | "system";

function isSystemLog(log: AdminDashboardActivityLog) {
  if (isAccessLog(log)) return false;
  return log.log_type === "system" || (!log.user_name && /system|cron|webhook|job_failed|backup/i.test(`${log.action} ${log.description}`));
}

function activityTopic(log: AdminDashboardActivityLog): FeedItem["topic"] {
  if (isAccessLog(log)) return "signin";
  const text = `${log.action} ${log.description ?? ""}`.toLowerCase();
  if (/payment|paid|bill|invoice|kuickpay|plaid/.test(text)) return "payment";
  if (/notice|event|alert/.test(text)) return "notice";
  if (/request|complaint/.test(text)) return "request";
  return "other";
}

function inActivityRange(at: string, range: ActivityRange) {
  if (range === "all") return true;
  const date = parseActivityTimestamp(at);
  if (!date) return false;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (range === "7d") start.setDate(start.getDate() - 6);
  else if (range === "30d") start.setDate(start.getDate() - 29);
  else start.setDate(1);
  return date.getTime() >= start.getTime();
}

function ActivityPanel({
  requests,
  logs,
  events,
}: {
  requests: AdminDashboardRecentRequest[];
  logs: AdminDashboardActivityLog[];
  events: AdminDashboardUpcomingEvent[];
}) {
  const [tab, setTab] = useState<"recent" | "upcoming">("recent");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<ActivityKind>("all");
  const [range, setRange] = useState<ActivityRange>("all");
  const [source, setSource] = useState<ActivitySource>("all");
  const [limit, setLimit] = useState(6);

  const feed = useMemo<FeedItem[]>(() => {
    const fromRequests: FeedItem[] = requests.map((request) => {
      const status = requestStatus(request.status);
      return {
        key: `r-${request.id}`,
        icon: requestIcon(request.category),
        tone: status.tone === "slate" ? "slate" : "amber",
        title: request.title,
        meta: [request.reporter, request.unit ? `Unit ${request.unit}` : null, "Service request"].filter(Boolean).join(" · "),
        source: "person",
        topic: "request",
        at: request.created_at,
        badge: status,
        href: "/admin/complaints",
      };
    });
    const fromLogs: FeedItem[] = logs.filter(isMeaningfulLog).map((log) => {
      const look = describeLog(log);
      const switched = isCommunitySwitch(log);
      const access = isAccessLog(log);
      const system = isSystemLog(log);
      const who = system ? "System" : activityActor(log);
      const role = activityRole(log);
      const description = (log.description ?? "").trim();
      const stripped = who !== "Unknown user"
        ? description.replace(new RegExp(`^${escapeRegExp(who)}(?:\\s*\\([^)]*\\))?\\s+`, "i"), "")
        : description;
      const what = switched ? switchActivity(log) : log.activity?.trim() || humanActivityText(stripped, log.action);
      const badgeLabel = look.badge;
      const headline = !access && badgeLabel && what.toLowerCase().startsWith(badgeLabel.toLowerCase())
        ? what.slice(badgeLabel.length).replace(/^[\s·:.-]+/, "") || what
        : what;
      const origin = log.origin?.trim() || "";
      return {
        key: `l-${log.id}`,
        icon: look.icon,
        tone: look.tone,
        title: headline,
        meta: access ? [who, role && role !== look.badge ? role : null].filter(Boolean).join(" · ") : who,
        origin: origin || undefined,
        source: system ? "system" : "person",
        topic: activityTopic(log),
        at: log.created_at,
        wrapMeta: switched || access || what.length > 48,
        badge: switched
          ? role
            ? { label: role, tone: roleBadge(log.user_role)?.tone ?? "sky" }
            : undefined
          : look.badge
            ? { label: look.badge, tone: look.tone }
            : role
              ? { label: role, tone: roleBadge(log.user_role)?.tone ?? look.tone }
              : undefined,
      };
    });
    const needle = query.trim().toLowerCase();
    return [...fromRequests, ...fromLogs]
      .filter((item) => (source === "all" ? true : source === "system" ? item.source === "system" : item.source === "person"))
      .filter((item) => inActivityRange(item.at, range))
      .filter((item) => {
        if (kind === "all") return true;
        if (kind === "signins") return item.topic === "signin";
        const text = `${item.title} ${item.meta} ${item.origin ?? ""} ${item.badge?.label ?? ""}`.toLowerCase();
        if (kind === "payments") return item.topic === "payment" || /paid|payment|bill|invoice|failed to load payments/.test(text);
        if (kind === "requests") return item.topic === "request" || item.key.startsWith("r-") || /request|complaint/.test(text);
        return item.topic === "notice" || /notice|event|alert|published/.test(text);
      })
      .filter((item) => !needle || `${item.title} ${item.meta} ${item.origin ?? ""} ${item.badge?.label ?? ""}`.toLowerCase().includes(needle))
      .sort((a, b) => (parseActivityTimestamp(b.at)?.getTime() ?? 0) - (parseActivityTimestamp(a.at)?.getTime() ?? 0))
      .slice(0, 40);
  }, [requests, logs, query, kind, range, source]);

  const sourceCounts = useMemo(() => {
    const people = logs.filter((log) => isMeaningfulLog(log) && !isSystemLog(log)).length + requests.length;
    const system = logs.filter((log) => isMeaningfulLog(log) && isSystemLog(log)).length;
    return { people, system };
  }, [logs, requests]);

  const visible = feed.slice(0, limit);
  const groups = useMemo(() => {
    const out: { label: string; items: FeedItem[] }[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (const item of visible) {
      const date = parseActivityTimestamp(item.at);
      let label = "Earlier";
      if (date) {
        const day = new Date(date);
        day.setHours(0, 0, 0, 0);
        const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000);
        label = diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      }
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(item);
      else out.push({ label, items: [item] });
    }
    return out;
  }, [visible]);

  const KIND_CHIPS: { key: ActivityKind; label: string; icon: LucideIcon }[] = [
    { key: "all", label: "Everything", icon: Layers },
    { key: "requests", label: "Requests", icon: Wrench },
    { key: "payments", label: "Payments", icon: CreditCard },
    { key: "notices", label: "Notices", icon: Megaphone },
    { key: "signins", label: "Sign-ins", icon: LogIn },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-[#F1F6F9] p-1" role="tablist" aria-label="Activity feed">
          {(
            [
              ["recent", "Recent", null],
              ["upcoming", "Upcoming", events.length || null],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-semibold transition-all duration-200 ${
                tab === key ? "bg-white text-[#0A2A43] shadow-[0_4px_12px_-6px_rgba(10,42,67,0.35)]" : "text-slate-500 hover:text-[#0A2A43]"
              }`}
            >
              {key === "recent" ? <Activity className="h-3.5 w-3.5 text-[#14B8A6]" aria-hidden /> : <CalendarDays className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden />}
              {label}
              {count ? <span className="rounded-full bg-[#FEF3DC] px-1.5 text-[10px] font-bold text-[#B45309]">{count}</span> : null}
            </button>
          ))}
        </div>
        {tab === "recent" ? (
          <div className="inline-flex rounded-xl bg-[#F1F6F9] p-1" role="group" aria-label="Who did it">
            {(
              [
                ["all", "All", null],
                ["people", "People", sourceCounts.people],
                ["system", "System", sourceCounts.system],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                aria-pressed={source === key}
                onClick={() => {
                  setSource(key);
                  setLimit(6);
                }}
                className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                  source === key ? "bg-white text-[#0A2A43] shadow-sm" : "text-slate-500 hover:text-[#0A2A43]"
                }`}
              >
                {label}
                {count !== null ? <span className="ml-1 tabular-nums text-slate-400">{count}</span> : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {tab === "recent" ? (
        <>
          <div className="mt-3 flex items-center gap-2">
            <label className="group relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-colors group-focus-within:text-[#0F766E]" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(6);
                }}
                placeholder="Search people, units, bills…"
                aria-label="Search recent activity"
                className="h-9 w-full rounded-xl border border-[#E6EEF5] bg-[#FBFDFE] pl-9 pr-3 text-[12.5px] text-[#0A2A43] outline-none transition-all placeholder:text-slate-400 focus:border-[#99E3D8] focus:bg-white focus:ring-4 focus:ring-[#14B8A6]/10"
              />
            </label>
            <Dropdown
              compact
              icon={CalendarDays}
              ariaLabel="Date range"
              value={range}
              onChange={(value) => {
                setRange(value);
                setLimit(6);
              }}
              options={[
                { key: "all", label: "Any time" },
                { key: "7d", label: "Last 7 days" },
                { key: "30d", label: "Last 30 days" },
                { key: "month", label: "This month" },
              ]}
            />
          </div>
          <div className="-mx-1 mt-2.5 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" role="group" aria-label="Activity type">
            {KIND_CHIPS.map(({ key, label, icon: ChipIcon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={kind === key}
                onClick={() => {
                  setKind(key);
                  setLimit(6);
                }}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-all ${
                  kind === key
                    ? "bg-[#0A2A43] text-white"
                    : "bg-white text-slate-500 ring-1 ring-inset ring-[#E6EEF5] hover:text-[#0A2A43] hover:ring-[#CBD5E1]"
                }`}
              >
                <ChipIcon className={`h-3.5 w-3.5 ${kind === key ? "text-[#5EEAD4]" : "text-slate-400"}`} aria-hidden />
                {label}
              </button>
            ))}
          </div>

          {feed.length === 0 ? (
            <EmptyState icon={Search} title="Nothing matches" hint="Try another name, unit, or date range." />
          ) : (
            <div className="mt-2 flex-1">
              {groups.map((group) => (
                <section key={group.label} className="mt-3 first:mt-1">
                  <h4 className="mb-1.5 flex items-center gap-2 pl-[7.65rem] text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    {group.label}
                    <span className="h-px flex-1 bg-[#EEF3F7]" aria-hidden />
                  </h4>
                  <ol className="relative">
                    <span className="absolute bottom-5 left-[6.025rem] top-5 w-px bg-[#E2EBF2]" aria-hidden />
                    {group.items.map((item, index) => {
                      const Icon = item.icon;
                      const date = parseActivityTimestamp(item.at);
                      const clock = date ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
                      const body = (
                        <>
                          <span className="w-[3.9rem] shrink-0 pt-[3px] text-right leading-tight">
                            <time dateTime={date?.toISOString()} className="block whitespace-nowrap text-[11.5px] font-bold tabular-nums text-[#0A2A43]">
                              {clock}
                            </time>
                            <span className="mt-0.5 block text-[9.5px] font-medium text-slate-400">{relTime(item.at).replace(" ago", "")}</span>
                          </span>
                          <span
                            className={`relative z-[1] mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ring-4 ring-white transition-transform duration-200 group-hover:scale-110 ${TONE[item.tone].icon}`}
                          >
                            <Icon className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1 pb-1">
                            <span className="block text-[13px] font-semibold leading-snug text-[#0A2A43]">
                              <span className={item.wrapMeta ? "line-clamp-2" : "line-clamp-1"}>{item.title}</span>
                            </span>
                            <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500">
                              {item.badge ? (
                                <span className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-px text-[10px] font-semibold ring-1 ring-inset ${TONE[item.badge.tone].badge}`}>
                                  {item.badge.label}
                                </span>
                              ) : null}
                              {item.meta && item.meta !== "System" ? <span className="min-w-0 truncate">{item.meta}</span> : null}
                              {item.source === "system" ? <span className="text-slate-400">Automated</span> : null}
                            </span>
                            {item.origin ? (
                              <span className="mt-1 flex min-w-0 items-center gap-1 text-[10.5px] text-slate-400">
                                <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                                <span className="truncate">{item.origin}</span>
                              </span>
                            ) : null}
                          </span>
                          {item.href ? (
                            <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 -translate-x-1 text-[#0F766E] opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
                          ) : null}
                        </>
                      );
                      const rowClass = "group relative flex items-start gap-3 rounded-2xl px-2 py-2 transition-colors";
                      return (
                        <li key={item.key} className="studio-rise" style={{ animationDelay: `${index * 45}ms` }}>
                          {item.href ? (
                            <Link href={item.href} className={`${rowClass} hover:bg-[#F5FBFA]`}>
                              {body}
                            </Link>
                          ) : (
                            <div className={`${rowClass} hover:bg-[#FAFCFD]`}>{body}</div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ))}
              {feed.length > limit ? (
                <button
                  type="button"
                  onClick={() => setLimit((current) => current + 6)}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#DCE6EE] py-2 text-[12px] font-semibold text-[#0F766E] transition-colors hover:border-[#99E3D8] hover:bg-[#F5FBFA]"
                >
                  Show {Math.min(6, feed.length - limit)} more
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />
                </button>
              ) : null}
            </div>
          )}
        </>
      ) : events.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No upcoming events" hint="Publish an event and it will show up here with a countdown." />
      ) : (
        <ul className="mt-3 space-y-2">
          {events.slice(0, 5).map((event) => {
            const when = eventWhen(event);
            return (
              <li key={event.id}>
                <Link
                  href="/admin/events"
                  className="group flex items-center gap-3 rounded-2xl border border-[#EEF3F7] px-3 py-2.5 transition-all hover:border-[#FBE3B0] hover:bg-[#FFFCF5]"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#FEF3DC] text-[#B45309] ring-1 ring-inset ring-[#FBE3B0]">
                    <span className="text-center leading-none">
                      <span className="block text-[15px] font-bold tabular-nums">{when.day}</span>
                      <span className="block text-[9px] font-semibold uppercase tracking-wider">{when.month}</span>
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-[#0A2A43]">{event.title}</span>
                    <span className="flex items-center gap-1 truncate text-[11.5px] text-slate-500">
                      {when.label}
                      {event.location ? (
                        <>
                          <span aria-hidden>·</span>
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="truncate">{event.location}</span>
                        </>
                      ) : null}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-[#B45309]" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Insights + top amenities                                            */
/* ------------------------------------------------------------------ */

function ProgressRing({ value }: { value: number | null }) {
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const pct = value ?? 0;
  return (
    <svg viewBox="0 0 52 52" className="h-11 w-11 shrink-0 -rotate-90" aria-hidden>
      <circle cx="26" cy="26" r={radius} fill="none" stroke="#E6F4F1" strokeWidth="7" />
      <circle
        cx="26"
        cy="26"
        r={radius}
        fill="none"
        stroke={TEAL}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
        className="transition-all duration-700"
      />
    </svg>
  );
}

function Sparkline({ values, color = TEAL }: { values: number[]; color?: string }) {
  const width = 72;
  const height = 24;
  const peak = Math.max(...values, 1);
  const pts: [number, number][] = values.map((v, i) => [
    2 + (i * (width - 4)) / Math.max(values.length - 1, 1),
    height - 3 - (v / peak) * (height - 8),
  ]);
  const flat = values.every((v) => v === 0);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-6 w-[4.5rem]" aria-hidden>
      <path d={smoothPath(pts)} fill="none" stroke={flat ? "#D8E2EA" : color} strokeWidth="2" strokeLinecap="round" />
      {!flat ? <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.5" fill={color} /> : null}
    </svg>
  );
}

type AmenitySort = "bookings" | "trend" | "name";

function TopAmenities({ items }: { items: AdminDashboardAmenityUsage[] }) {
  const [sort, setSort] = useState<AmenitySort>("bookings");
  const [showAll, setShowAll] = useState(false);
  const total = items.reduce((sum, item) => sum + item.bookings, 0);
  const rows = useMemo(() => {
    const ranked = items.map((item) => {
      const recent = item.weekly.slice(-3).reduce((s, v) => s + v, 0);
      const before = item.weekly.slice(0, 3).reduce((s, v) => s + v, 0);
      return { ...item, trend: recent - before };
    });
    return ranked.sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : sort === "trend" ? b.trend - a.trend || b.bookings - a.bookings : b.bookings - a.bookings,
    );
  }, [items, sort]);
  const peak = Math.max(...rows.map((row) => row.bookings), 1);
  const visible = showAll ? rows : rows.slice(0, 4);

  const header = (
    <CardHeader
      icon={Layers}
      title="Top amenities"
      subtitle="Bookings in the last 30 days"
      action={
        total > 0 ? (
          <Dropdown
            compact
            ariaLabel="Sort amenities"
            value={sort}
            onChange={setSort}
            options={[
              { key: "bookings", label: "Most booked" },
              { key: "trend", label: "Trending up" },
              { key: "name", label: "A – Z" },
            ]}
          />
        ) : (
          <Link href="/admin/amenities" className="group inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F766E] hover:text-[#0A2A43]">
            Manage
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2.4} aria-hidden />
          </Link>
        )
      }
    />
  );

  if (items.length === 0) {
    return (
      <>
        {header}
        <EmptyState icon={Dumbbell} title="No amenities yet" hint="Add amenities so residents can book them; rankings appear here." />
      </>
    );
  }

  if (total === 0) {
    return (
      <>
        {header}
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#F2FBF9] to-[#F5F9FD] px-4 py-3 ring-1 ring-inset ring-[#E2F1EE]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-[#0F766E] shadow-sm ring-1 ring-[#DDF0EC]">
            <CalendarDays className="h-4 w-4" strokeWidth={2.1} aria-hidden />
          </span>
          <p className="min-w-0 text-[12px] leading-snug text-slate-500">
            <span className="font-semibold text-[#0A2A43]">No bookings in the last 30 days.</span> Share your amenities with residents to
            get them used.
          </p>
        </div>
        <ul className="mt-3 flex flex-wrap gap-2">
          {items.slice(0, 8).map((item, index) => {
            const Icon = getAmenityIcon(item.icon_key, item.name);
            const tone = seriesAt(index);
            return (
              <li key={item.id}>
                <Link
                  href="/admin/amenities"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E6EFF5] bg-white py-1 pl-1 pr-3 text-[11.5px] font-medium text-[#33536B] transition-all hover:-translate-y-px hover:border-[#CDEFE8] hover:text-[#0A2A43]"
                >
                  <span className="grid h-6 w-6 place-items-center rounded-full" style={{ background: tone.soft, color: tone.ink }}>
                    <Icon size={12} strokeWidth={2.2} aria-hidden />
                  </span>
                  <span className="max-w-[9rem] truncate">{item.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <>
      {header}
      <ol className="mt-3 space-y-1">
        {visible.map((item, index) => {
          const Icon = getAmenityIcon(item.icon_key, item.name);
          const share = Math.round((item.bookings / total) * 100);
          const tone = seriesAt(index);
          return (
            <li key={item.id} className="studio-rise" style={{ animationDelay: `${index * 50}ms` }}>
              <Link
                href="/admin/amenities"
                className="group grid grid-cols-[1.25rem_2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-[#F5FBFA] sm:grid-cols-[1.25rem_2.25rem_minmax(0,1fr)_4.5rem_4rem]"
              >
                <span className="text-center text-[11px] font-bold tabular-nums" style={{ color: index < 3 ? tone.ink : "#CBD5E1" }}>
                  {index + 1}
                </span>
                <span className="grid h-9 w-9 place-items-center rounded-xl ring-1 ring-inset ring-black/5" style={{ background: tone.soft, color: tone.ink }}>
                  <Icon size={16} strokeWidth={2} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold text-[#0A2A43]">{item.name}</span>
                    <span className="shrink-0 text-[11.5px] tabular-nums text-slate-500">
                      <span className="font-bold text-[#0A2A43]">{item.bookings}</span> · {share}%
                    </span>
                  </span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#EEF4F7]">
                    <span
                      className="block h-full rounded-full transition-[width] duration-700"
                      style={{ width: `${Math.max((item.bookings / peak) * 100, item.bookings > 0 ? 4 : 0)}%`, background: tone.solid }}
                    />
                  </span>
                </span>
                <span className="hidden justify-center sm:flex">
                  <Sparkline values={item.weekly} color={tone.solid} />
                </span>
                <span className="text-right">
                  <DeltaPill value={item.trend} neutralLabel="Steady" />
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {rows.length > 4 ? (
        <button
          type="button"
          onClick={() => setShowAll((current) => !current)}
          className="mt-2 inline-flex items-center gap-1 self-start rounded-full px-2 py-1 text-[11.5px] font-semibold text-[#0F766E] hover:bg-[#F0FBF8]"
        >
          {showAll ? "Show less" : `Show ${rows.length - 4} more`}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAll ? "rotate-180" : ""}`} strokeWidth={2.4} aria-hidden />
        </button>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Studio                                                              */
/* ------------------------------------------------------------------ */

type GrowthRange = "3" | "6";
type MixView = "all" | "top";

function pendingBreakdown(actions: AdminDashboardData["pending_actions"]) {
  const buckets = { Payments: 0, Members: 0, Content: 0, Other: 0 };
  for (const action of actions ?? []) {
    const type = action.type;
    if (type.includes("payment") || type === "amenity_review" || type === "booking") buckets.Payments += 1;
    else if (type.includes("member") || type === "unit_registration" || type === "community_admin") buckets.Members += 1;
    else if (["notice", "event", "alert", "post"].includes(type)) buckets.Content += 1;
    else buckets.Other += 1;
  }
  return [
    { label: "Payments", value: buckets.Payments, color: NAVY },
    { label: "Members", value: buckets.Members, color: TEAL },
    { label: "Content", value: buckets.Content, color: AMBER },
    { label: "Other", value: buckets.Other, color: "#94A3B8" },
  ];
}

export function CommunityDashboardStudio({ data, adminName }: { data: AdminDashboardData; adminName: string }) {
  const stats = data.stats;
  const studio = data.studio ?? EMPTY_DASHBOARD_STUDIO;
  const [growthRange, setGrowthRange] = useState<GrowthRange>("6");
  const [mixView, setMixView] = useState<MixView>("all");

  const growthAll = useMemo(
    () => (data.member_growth ?? []).map((point) => ({ month: point.month.split(" ")[0], count: point.count })),
    [data.member_growth],
  );
  const growth = growthRange === "3" ? growthAll.slice(-3) : growthAll;
  const joinedInView = growth.reduce((sum, point) => sum + point.count, 0);
  const thisMonthJoined = growthAll.at(-1)?.count ?? 0;
  const lastMonthJoined = growthAll.at(-2)?.count ?? 0;

  const mix = useMemo(() => {
    const items = (data.request_mix ?? []).filter((item) => item.count > 0);
    return mixView === "top" ? items.slice(0, 3) : items;
  }, [data.request_mix, mixView]);

  const weekly = studio.requests_weekly;
  const amenityTotal = studio.amenity_usage.reduce((sum, item) => sum + item.bookings, 0);

  const invites = stats.invitation_sent_members ?? 0;
  const inviteShare = stats.total_members + invites > 0 ? (invites / (stats.total_members + invites)) * 100 : 0;
  const suspendedShare = stats.total_members > 0 ? (stats.banned_members / stats.total_members) * 100 : 0;
  const breakdown = useMemo(() => pendingBreakdown(data.pending_actions), [data.pending_actions]);
  const residentsPerUnit = studio.total_units > 0 ? (stats.total_members / studio.total_units).toFixed(1) : null;

  const handleExport = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const rows: (string | number)[][] = [
      ["Section", "Metric", "Value"],
      ["Community", "Name", data.scope.label],
      ["Overview", "Active members", stats.total_members],
      ["Overview", "Pending invitations", invites],
      ["Overview", "Pending approvals", stats.pending_approval_total],
      ["Overview", "Suspended members", stats.banned_members],
      ["Overview", "Units", studio.total_units],
      ["Overview", "Open service requests", stats.open_reports],
      ["Overview", "Resolution rate %", studio.resolution_rate ?? ""],
      ...growthAll.map((p) => ["Member growth", p.month, p.count] as (string | number)[]),
      ...(data.request_mix ?? []).map((p) => ["Requests by type", p.type, p.count] as (string | number)[]),
      ...studio.amenity_usage.map((a) => ["Amenity bookings (30d)", a.name, a.bookings] as (string | number)[]),
      ...weekly.this_month.map((v, i) => ["Requests this month", `Week ${i + 1}`, v] as (string | number)[]),
      ...weekly.last_month.map((v, i) => ["Requests last month", `Week ${i + 1}`, v] as (string | number)[]),
    ];
    downloadCsv(`${data.scope.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-dashboard-${stamp}.csv`, rows);
  };

  return (
    <div className="space-y-5">
      <Hero adminName={adminName} community={data.scope.label} units={studio.total_units} residents={stats.total_members} />

      <Toolbar generatedAt={data.generated_at} onExport={handleExport} />

      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Active members"
          value={stats.total_members}
          icon={Users}
          accent={TEAL_DEEP}
          wash="#E6FAF6"
          href="/admin/members"
          caption={<DeltaPill value={thisMonthJoined} suffix=" this month" neutralLabel="No joins this month" />}
          visual={growthAll.length ? <MiniBars values={growthAll.map((p) => p.count)} labels={growthAll.map((p) => p.month)} accent={TEAL} /> : null}
        />
        <KpiCard
          label="Pending invitations"
          value={invites}
          icon={Mail}
          accent={AMBER}
          wash="#FEF3DC"
          href="/admin/members"
          caption={<span className="text-[11px] font-semibold text-slate-400">{invites > 0 ? "Sent, not joined yet" : "No invites outstanding"}</span>}
          visual={<MiniRing pct={inviteShare} accent={AMBER} caption="of roster invited" />}
        />
        <KpiCard
          label="Pending approvals"
          value={stats.pending_approval_total}
          icon={CheckCircle2}
          accent={NAVY}
          wash="#E8F1FA"
          href="#review-queue"
          alert={stats.pending_approval_total > 0}
          caption={
            <span className={`text-[11px] font-semibold ${stats.pending_approval_total > 0 ? "text-[#1B4F8A]" : "text-slate-400"}`}>
              {stats.pending_approval_total > 0 ? "Review now →" : "All caught up"}
            </span>
          }
          visual={
            stats.pending_approval_total === 0 || breakdown.some((part) => part.value > 0) ? <MiniBreakdown parts={breakdown} /> : null
          }
        />
        <KpiCard
          label="Suspended members"
          value={stats.banned_members}
          icon={ShieldAlert}
          accent="#E11D48"
          wash="#FFEEF1"
          href="/admin/members"
          caption={<span className="text-[11px] font-semibold text-slate-400">{stats.banned_members > 0 ? "Access is paused" : "No one suspended"}</span>}
          visual={<MiniRing pct={suspendedShare} accent="#F43F5E" caption="of members" />}
        />
      </div>

      {/* Growth + request mix */}
      <div id="studio-members" className="grid scroll-mt-24 gap-4 lg:grid-cols-[1.15fr_1fr]">
        <section className={`${card} flex flex-col p-5 sm:p-6`}>
          <CardHeader
            icon={TrendingUp}
            title="Member growth"
            subtitle="New memberships over time"
            action={
              <Dropdown
                compact
                ariaLabel="Member growth range"
                value={growthRange}
                onChange={setGrowthRange}
                options={[
                  { key: "3", label: "Last 3 months" },
                  { key: "6", label: "Last 6 months" },
                ]}
              />
            }
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-[12px] text-slate-500">
              <span className="text-[1.15rem] font-bold tabular-nums text-[#0A2A43]">{joinedInView}</span> joined in view
            </p>
            {lastMonthJoined > 0 || thisMonthJoined > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E6FAF6] px-2 py-0.5 text-[11px] font-bold text-[#0F766E]">
                {thisMonthJoined >= lastMonthJoined ? <ArrowUpRight className="h-3 w-3" strokeWidth={2.8} /> : <ArrowDownRight className="h-3 w-3" strokeWidth={2.8} />}
                {thisMonthJoined - lastMonthJoined >= 0 ? "+" : ""}
                {thisMonthJoined - lastMonthJoined} vs last month
              </span>
            ) : null}
          </div>
          {growth.length === 0 ? (
            <EmptyState icon={UserPlus} title="No growth data yet" hint="Monthly joins will chart here." />
          ) : (
            <div className="relative mt-auto pt-2">
              {joinedInView === 0 ? (
                <div className="pointer-events-none absolute inset-x-0 top-[38%] z-10 flex -translate-y-1/2 justify-center">
                  <Link
                    href="/admin/members"
                    className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-[#DDF3EF] bg-white/95 py-1.5 pl-1.5 pr-3.5 text-[11.5px] font-semibold text-[#33536B] shadow-[0_10px_24px_-16px_rgba(10,42,67,0.45)] backdrop-blur transition-colors hover:text-[#0F766E]"
                  >
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br from-[#14B8A6] to-[#0F766E] text-white">
                      <UserPlus className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />
                    </span>
                    No new members yet. Invite residents
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />
                  </Link>
                </div>
              ) : null}
              <div className={joinedInView === 0 ? "opacity-45" : ""}>
                <MemberGrowthChart points={growth} quiet={joinedInView === 0} />
              </div>
            </div>
          )}
        </section>

        <section id="studio-requests" className={`${card} flex scroll-mt-24 flex-col p-5 sm:p-6`}>
          <CardHeader
            icon={PieChart}
            title="Requests by type"
            subtitle="Service requests and bills, all time"
            action={
              <Dropdown
                compact
                ariaLabel="Request types shown"
                value={mixView}
                onChange={setMixView}
                options={[
                  { key: "all", label: "All types" },
                  { key: "top", label: "Top 3 types" },
                ]}
              />
            }
          />
          <div className="mt-5 flex flex-1">
            <RequestsDonut items={mix} />
          </div>
        </section>
      </div>

      {/* Amenities + engagement */}
      <div id="studio-amenities" className="grid scroll-mt-24 gap-4 lg:grid-cols-[1.05fr_1fr]">
        <section className={`${card} flex flex-col p-5 sm:p-6`}>
          <CardHeader
            icon={Dumbbell}
            title="Amenity utilization"
            subtitle="Share of bookings across amenities"
            action={
              <span className="inline-flex h-7 items-center rounded-full border border-[#E3ECF3] bg-white px-2.5 text-[11px] font-semibold text-[#0A2A43]">
                Last 30 days · <span className="ml-1 tabular-nums text-[#0F766E]">{amenityTotal}</span>
              </span>
            }
          />
          <div className="mt-4 flex min-w-0 flex-1">
            <AmenityBars items={studio.amenity_usage} />
          </div>
        </section>

        <section className={`${card} flex flex-col p-5 sm:p-6`}>
          <CardHeader icon={Users} title="Community engagement" subtitle="Member activity by day & time" />
          <div className="mt-4 flex min-w-0 flex-1">
            <EngagementHeatmap cells={data.engagement ?? []} />
          </div>
        </section>
      </div>

      {/* Request trend + activity */}
      <div id="studio-activity" className="grid scroll-mt-24 gap-4 lg:grid-cols-[1fr_1.05fr]">
        <section className={`${card} flex flex-col p-5 sm:p-6`}>
          <CardHeader icon={TrendingUp} title="Service requests" subtitle="Daily volume, compared with the period before" />
          <div className="mt-5 flex flex-1 flex-col">
            <ServiceRequestsChart
              daily={studio.requests_daily ?? []}
              open={studio.requests_open ?? 0}
              resolved={studio.requests_resolved}
              tracked={studio.requests_tracked}
            />
          </div>
        </section>

        <section className={`${card} flex flex-col p-5 sm:p-6`}>
          <CardHeader
            icon={Zap}
            title="Recent activity & upcoming"
            subtitle="What just happened and what is next"
            action={
              <Link href="/admin/activity" className="group inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F766E] hover:text-[#0A2A43]">
                View all
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2.4} aria-hidden />
              </Link>
            }
          />
          <ActivityPanel requests={studio.recent_requests} logs={studio.activity_feed ?? data.recent_activity ?? []} events={studio.upcoming_events} />
        </section>
      </div>

      {/* Insights + top amenities */}
      <div className="grid gap-4 lg:grid-cols-[0.95fr_1.25fr]">
        <section className={`${card} flex flex-col p-5 sm:p-6`}>
          <CardHeader icon={ClipboardList} title="Community insights" subtitle="Key metrics at a glance" />
          <div className="mt-4 grid flex-1 grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
            {[
              {
                icon: Users,
                tone: SERIES[0],
                value: String(stats.total_members),
                label: "Total residents",
                extra: thisMonthJoined ? <DeltaPill value={thisMonthJoined} suffix=" new" /> : null,
                href: "/admin/members",
              },
              {
                icon: Building2,
                tone: SERIES[1],
                value: String(studio.total_units),
                label: "Total units",
                extra: residentsPerUnit ? <span className="text-[10.5px] font-semibold text-slate-400">{residentsPerUnit}/unit</span> : null,
                href: "/admin/members",
              },
              {
                icon: Wrench,
                tone: SERIES[2],
                value: String(studio.requests_tracked),
                label: "Service requests",
                extra: (studio.requests_open ?? 0) > 0 ? <span className="text-[10.5px] font-bold text-[#B45309]">{studio.requests_open} open</span> : null,
                href: "/admin/complaints",
              },
              {
                icon: null,
                tone: SERIES[0],
                value: studio.resolution_rate == null ? "—" : `${studio.resolution_rate}%`,
                label: "Resolution rate",
                extra: null,
                href: "/admin/complaints",
              },
            ].map((tile) => (
              <Link
                key={tile.label}
                href={tile.href}
                className="group flex items-center gap-3 rounded-2xl border border-[#EEF3F7] bg-[#FBFDFE] p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#DCEBF2] hover:bg-white hover:shadow-[0_14px_26px_-20px_rgba(10,42,67,0.45)]"
              >
                {tile.icon ? (
                  <span
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-105"
                    style={{ background: tile.tone.soft, color: tile.tone.ink }}
                  >
                    <tile.icon className="h-5 w-5" strokeWidth={2} aria-hidden />
                  </span>
                ) : (
                  <ProgressRing value={studio.resolution_rate} />
                )}
                <div className="min-w-0">
                  <p className="flex flex-wrap items-baseline gap-x-1.5">
                    <span className="text-[1.35rem] font-bold leading-none tracking-[-0.02em] tabular-nums text-[#0A2A43]">{tile.value}</span>
                    {tile.extra}
                  </p>
                  <p className="mt-1 truncate text-[11.5px] font-medium text-slate-500">{tile.label}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className={`${card} flex flex-col p-5 sm:p-6`}>
          <TopAmenities items={studio.amenity_usage} />
        </section>
      </div>
    </div>
  );
}
