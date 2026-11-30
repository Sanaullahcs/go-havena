"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Mail,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { useAnchoredPopover } from "@/components/ui/use-anchored-popover";
import type { AdminDashboardData, AdminDashboardEngagementCell, AdminDashboardReportTypePoint } from "@/lib/api/dashboard";
import { DashboardHeroArt } from "@/components/shared/dashboard-hero-art";

const COLORS = ["#1B4F8A", "#14B8A6", "#F59E0B", "#1B4F8A", "#14B8A6"];

const STATUS_CHART_COLORS: Record<string, string> = {
  approved: "#1B4F8A",
  pending: "#14B8A6",
  banned: "#F59E0B",
  invitation_sent: "#38BDF8",
  rejected: "#94A3B8",
};

function statusChartColor(type: string, index: number) {
  const key = type.toLowerCase().replace(/\s+/g, "_");
  for (const [needle, color] of Object.entries(STATUS_CHART_COLORS)) {
    if (key.includes(needle)) return color;
  }
  return COLORS[index % COLORS.length];
}
const MIX_COLOR: Record<string, string> = {
  Amenities: "#14B8A6",
  Maintenance: "#1B4F8A",
  "Access & security": "#F59E0B",
  Cleaning: "#38BDF8",
  Others: "#94A3B8",
};
const ENGAGEMENT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ENGAGEMENT_BANDS = ["Morning", "Afternoon", "Evening", "Night"];
const surface = "studio-panel relative overflow-hidden rounded-[1.35rem] border border-[#E4EEF6] bg-white";

type StudioRange = "7" | "30" | "90" | "365" | "all";
type StudioFocus = "all" | "members" | "requests" | "notices";
type ActivityFeed = "all" | "members" | "requests" | "notices";
type EngageDay = (typeof ENGAGEMENT_DAYS)[number] | "all";
const RANGE_OPTIONS: { key: StudioRange; label: string }[] = [
  { key: "7", label: "7 days" },
  { key: "30", label: "30 days" },
  { key: "90", label: "90 days" },
  { key: "365", label: "1 year" },
  { key: "all", label: "All time" },
];

const FOCUS_OPTIONS: { key: StudioFocus; label: string }[] = [
  { key: "all", label: "All areas" },
  { key: "members", label: "Members" },
  { key: "requests", label: "Requests" },
  { key: "notices", label: "Notices" },
];

function cutoffDaysFor(range: StudioRange) {
  if (range === "7") return 7;
  if (range === "30") return 30;
  if (range === "90") return 90;
  if (range === "365") return 365;
  return 4000;
}

function rangeCaption(range: StudioRange) {
  return RANGE_OPTIONS.find((option) => option.key === range)?.label ?? "All time";
}

function focusCaption(focus: StudioFocus) {
  return FOCUS_OPTIONS.find((option) => option.key === focus)?.label ?? "All areas";
}

function StudioFilterRail({
  range,
  focus,
  onRange,
  onFocus,
}: {
  range: StudioRange;
  focus: StudioFocus;
  onRange: (value: StudioRange) => void;
  onFocus: (value: StudioFocus) => void;
}) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <p className="text-[11px] leading-relaxed text-slate-500">
        <span className="font-semibold text-[#0A2A43]">Viewing</span>{" "}
        <span className="tabular-nums text-[#1B4F8A]">{rangeCaption(range)}</span>
        {focus !== "all" ? (
          <>
            {" · "}
            <span className="text-[#0F766E]">{focusCaption(focus)}</span>
          </>
        ) : null}
        {" — "}
        charts and lists below follow this selection.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-12 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Period</span>
          <div
            className="inline-flex max-w-full flex-wrap rounded-full border border-white/80 bg-white/90 p-0.5 shadow-[0_8px_24px_-18px_rgba(10,42,67,0.45)] backdrop-blur-sm"
            role="group"
            aria-label="Date range"
          >
            {RANGE_OPTIONS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => onRange(key)}
                className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                  range === key ? "bg-[#1B4F8A] text-white" : "text-slate-500 hover:bg-[#F8FBFD] hover:text-[#0A2A43]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <span className="hidden h-8 w-px bg-[#E3EDF5] sm:block" aria-hidden />
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-12 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Focus</span>
          <div
            className="inline-flex max-w-full flex-wrap rounded-full border border-white/80 bg-white/90 p-0.5 shadow-[0_8px_24px_-18px_rgba(10,42,67,0.45)] backdrop-blur-sm"
            role="group"
            aria-label="Focus area"
          >
            {FOCUS_OPTIONS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => onFocus(key)}
                className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                  focus === key ? "bg-[#0F766E] text-white" : "text-slate-500 hover:bg-[#F8FBFD] hover:text-[#0A2A43]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ActiveViewChip({
  range,
  focus,
  mode = "both",
  className = "",
}: {
  range: StudioRange;
  focus: StudioFocus;
  mode?: "both" | "range" | "focus";
  className?: string;
}) {
  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${className}`.trim()}>
      <span className="sr-only">Filtered by</span>
      {(mode === "both" || mode === "range") && (
        <span className="rounded-full border border-[#E3EDF5] bg-[#F8FBFD] px-2 py-0.5 text-[10px] font-semibold text-[#1B4F8A]">
          {rangeCaption(range)}
        </span>
      )}
      {(mode === "both" || mode === "focus") && focus !== "all" ? (
        <span className="rounded-full border border-[#D7F3EE] bg-[#F0FDFA] px-2 py-0.5 text-[10px] font-semibold text-[#0F766E]">
          {focusCaption(focus)}
        </span>
      ) : null}
    </div>
  );
}

function growthSliceCount(range: StudioRange) {
  if (range === "7") return 2;
  if (range === "30") return 3;
  if (range === "90") return 5;
  if (range === "365") return 12;
  return 0;
}

function CardControlStrip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-x-2 gap-y-2 rounded-[14px] bg-gradient-to-b from-[#FAFCFE] to-[#F4F8FB] px-2 py-1.5 ring-1 ring-inset ring-[#E5EDF5] ${className}`.trim()}
    >
      {children}
    </div>
  );
}

function ControlGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="select-none px-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">{label}</span>
      {children}
    </div>
  );
}

function ControlDivider() {
  return <span className="hidden h-6 w-px shrink-0 bg-[#DCE6EF] sm:block" aria-hidden />;
}

function FilterChip({
  active,
  onClick,
  children,
  tone = "blue",
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  tone?: "blue" | "teal";
}) {
  const activeClass =
    tone === "teal"
      ? "bg-[#0F766E] text-white shadow-[0_1px_2px_rgba(15,118,110,0.28)] ring-1 ring-[#0D9488]/40"
      : "bg-[#1B4F8A] text-white shadow-[0_1px_2px_rgba(27,79,138,0.28)] ring-1 ring-[#2563EB]/25";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-7 max-w-full truncate rounded-lg px-2.5 text-[10px] font-semibold tracking-[0.02em] transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4F8A]/30 ${
        active
          ? activeClass
          : "bg-white/80 text-slate-600 shadow-[inset_0_0_0_1px_#E3EDF5] hover:bg-white hover:text-[#0A2A43] hover:shadow-[inset_0_0_0_1px_#CBD5E1]"
      }`}
    >
      {children}
    </button>
  );
}

function StudioDropdown<T extends string>({
  value,
  onChange,
  options,
  "aria-label": ariaLabel,
  minWidth = 156,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { key: T; label: string }[];
  "aria-label": string;
  minWidth?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const selected = options.find((option) => option.key === value);

  const { style: popoverStyle, placement, ready } = useAnchoredPopover(open, triggerRef, {
    popoverRef,
    width: Math.max(minWidth, 168),
    align: "left",
    gap: 8,
  });

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-flex max-w-full">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`inline-flex h-7 max-w-[11rem] items-center gap-1.5 rounded-lg bg-white px-2.5 text-left text-[11px] font-semibold text-[#0A2A43] shadow-[inset_0_0_0_1px_#E3EDF5] transition-all duration-200 ease-out hover:shadow-[inset_0_0_0_1px_#CBD5E1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4F8A]/25 ${
          open ? "shadow-[inset_0_0_0_1px_#94A3B8] ring-2 ring-[#1B4F8A]/10" : ""
        }`}
      >
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? "Choose"}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${open ? "rotate-180 text-[#1B4F8A]" : ""}`}
          strokeWidth={2.25}
          aria-hidden
        />
      </button>

      {open && mounted && ready
        ? createPortal(
            <div
              ref={popoverRef}
              role="listbox"
              aria-label={ariaLabel}
              className="overflow-hidden rounded-xl border border-[#E3EDF5] bg-white p-1 shadow-[0_12px_40px_-8px_rgba(15,42,67,0.18)] ring-1 ring-slate-200/60"
              data-placement={placement}
              style={{ ...popoverStyle, zIndex: 350 }}
            >
              {options.map((option) => {
                const isSelected = option.key === value;
                return (
                  <button
                    key={option.key}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(option.key);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium transition-colors duration-150 ${
                      isSelected
                        ? "bg-[#E8F1FA] text-[#1B4F8A]"
                        : "text-slate-600 hover:bg-[#F8FBFD] hover:text-[#0A2A43]"
                    }`}
                  >
                    <span className="grid h-4 w-4 place-items-center">
                      {isSelected ? <Check className="h-3.5 w-3.5 text-[#1B4F8A]" strokeWidth={2.5} aria-hidden /> : null}
                    </span>
                    <span className="min-w-0 truncate">{option.label}</span>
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

function PeriodSelect({
  value,
  onChange,
  options,
  "aria-label": ariaLabel = "Date range",
}: {
  value: StudioRange;
  onChange: (value: StudioRange) => void;
  options?: StudioRange[];
  "aria-label"?: string;
}) {
  const keys = options ?? RANGE_OPTIONS.map((option) => option.key);
  const dropdownOptions = keys.map((key) => ({ key, label: rangeCaption(key) }));
  return (
    <StudioDropdown value={value} onChange={onChange} options={dropdownOptions} aria-label={ariaLabel} minWidth={148} />
  );
}

function wholePercents(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return counts.map(() => 0);
  const exact = counts.map((count) => (count / total) * 100);
  const floors = exact.map((value) => Math.floor(value));
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - floors[index] }))
    .sort((a, b) => b.fraction - a.fraction);
  const shares = [...floors];
  for (let step = 0; step < left; step += 1) shares[order[step % order.length].index] += 1;
  return shares;
}

function heatColor(amount: number) {
  const stops: [number, number, number][] = [[213, 245, 240], [45, 212, 191], [15, 118, 110]];
  const scaled = Math.min(1, Math.max(0, amount)) * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(scaled));
  const blend = scaled - index;
  const channel = stops[index].map((value, slot) => Math.round(value + (stops[index + 1][slot] - value) * blend));
  return `rgb(${channel.join(", ")})`;
}

type ChartPoint = { month: string; count: number };

function MemberGrowthChart({ data }: { data: ChartPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(...data.map((point) => point.count), 1);
  const joined = data.reduce((sum, point) => sum + point.count, 0);
  const busiest = data.reduce((best, point) => (point.count > best.count ? point : best), data[0]);

  return (
    <div className="studio-canvas relative flex h-56 flex-col px-3 pb-2.5 pt-3 sm:h-60">
      <div className="studio-canvas__grid pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative flex min-h-0 flex-1 items-end gap-1.5 sm:gap-2" role="img" aria-label="New residents by month">
        {data.map((point, index) => {
          const share = point.count / peak;
          const active = hover === index;
          const quiet = point.count === 0;
          const bar = quiet ? 0 : Math.max(share * 78, 10);
          return (
            <button
              key={point.month}
              type="button"
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover(null)}
              className="flex h-full min-w-0 flex-1 flex-col items-center focus-visible:outline-none"
            >
              <span className="relative w-full flex-1">
                <span
                  className="absolute inset-x-[22%] bottom-0 rounded-t-[0.85rem] transition-all duration-500 ease-out sm:inset-x-[26%]"
                  style={{
                    height: quiet ? "3px" : `${bar}%`,
                    background: quiet
                      ? "#E2E8F0"
                      : "linear-gradient(180deg, #5EEAD4 0%, #0F766E 42%, #1B4F8A 100%)",
                    opacity: hover != null && !active ? 0.38 : 1,
                    boxShadow: active ? "0 10px 18px -12px rgba(15,118,110,0.85)" : undefined,
                  }}
                />
                {!quiet ? (
                  <span
                    className="absolute left-1/2 -translate-x-1/2 text-[11px] font-bold tabular-nums text-[#0A2A43]"
                    style={{ bottom: `calc(${bar}% + 6px)` }}
                  >
                    {point.count}
                  </span>
                ) : null}
              </span>
              <span className={`mt-2 text-[10px] font-semibold ${active ? "text-[#0F766E]" : "text-slate-400"}`}>
                {point.month.split(" ")[0]}
              </span>
            </button>
          );
        })}
      </div>
      <p className="relative mt-2 text-center text-[10px] font-semibold text-slate-400">
        <span className="tabular-nums text-[#0A2A43]">{joined}</span> joined
        {busiest && busiest.count > 0 ? (
          <>
            {" · peak "}
            <span className="text-[#0F766E]">{busiest.month.split(" ")[0]}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}

function arcPath(cx: number, cy: number, radius: number, start: number, end: number) {
  const x1 = cx + radius * Math.cos(start);
  const y1 = cy + radius * Math.sin(start);
  const x2 = cx + radius * Math.cos(end);
  const y2 = cy + radius * Math.sin(end);
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2}`;
}

function PremiumDonut({ slices }: { slices: { type: string; count: number }[] }) {
  const total = slices.reduce((sum, item) => sum + item.count, 0);
  const cx = 80;
  const cy = 80;
  const radius = 58;
  const gap = slices.length > 1 ? 0.07 : 0;
  let cursor = -Math.PI / 2;
  const arcs = slices.map((item, index) => {
    const sweep = total > 0 ? (item.count / total) * Math.PI * 2 : 0;
    const span = Math.min(sweep, Math.max(sweep - gap, 0.05));
    const start = cursor + (sweep - span) / 2;
    const end = start + span;
    cursor += sweep;
    return { ...item, index, d: arcPath(cx, cy, radius, start, end) };
  });

  return (
    <svg viewBox="0 0 160 160" className="h-full w-full" role="img" aria-label="Member status">
      <circle cx={cx} cy={cy} r={radius} fill="none" stroke="#EEF3F8" strokeWidth="13" />
      {arcs.map((arc) => (
        <path
          key={arc.type}
          d={arc.d}
          fill="none"
          stroke={statusChartColor(arc.type, arc.index)}
          strokeWidth="13"
          strokeLinecap="butt"
        />
      ))}
    </svg>
  );
}

function PremiumBars({ items }: { items: { name: string; value: number }[] }) {
  const peak = Math.max(...items.map((item) => item.value), 1);
  return (
    <ul className="mt-4 space-y-3">
      {items.map((item, index) => {
        const width = Math.max(8, Math.round((item.value / peak) * 100));
        const color = COLORS[index % COLORS.length];
        return (
          <li key={item.name}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="text-[12px] font-semibold text-[#0A2A43]">{item.name}</span>
              <span className="text-[12px] font-bold tabular-nums text-[#0A2A43]">{item.value}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-[#F1F5F9]">
              <div
                className="h-full rounded-full transition-[width] duration-700 ease-out"
                style={{
                  width: `${width}%`,
                  background: `linear-gradient(90deg, ${color}, color-mix(in srgb, ${color} 55%, #14b8a6))`,
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function InsightsCardShell({
  title,
  subtitle,
  badge,
  badgeTone,
  viewChip,
  children,
}: {
  title: string;
  subtitle: string;
  badge: string;
  badgeTone: "teal" | "blue";
  viewChip?: ReactNode;
  children: ReactNode;
}) {
  const badgeClass = badgeTone === "teal"
    ? "bg-[#F0FDFA] text-[#0F766E]"
    : "bg-[#E8F1FA] text-[#1B4F8A]";
  return (
    <section className={`${surface} flex h-full min-h-[18.5rem] flex-col p-4`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-semibold leading-tight tracking-tight text-[#0A2A43]">{title}</h3>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{subtitle}</p>
          {viewChip ? <div className="mt-1.5">{viewChip}</div> : null}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold leading-none ${badgeClass}`}>{badge}</span>
      </div>
      <div className="mt-3 flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

function InsightsMetricRow({ value, caption, aside }: { value: number | string; caption: string; aside: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xl font-semibold leading-none tabular-nums tracking-tight text-[#0A2A43]">{value}</p>
        <p className="mt-1 text-[11px] text-slate-400">{caption}</p>
      </div>
      <div className="w-[10.5rem] shrink-0 pt-0.5 text-right text-[11px] leading-snug text-slate-500">{aside}</div>
    </div>
  );
}

/** Shared height under the metric row so both insight cards line up. */
const INSIGHTS_BAND_H = "h-2";

function RequestMixCard({
  items,
  viewChip,
}: {
  items: AdminDashboardReportTypePoint[];
  viewChip: ReactNode;
}) {
  const slices = items.filter((item) => item.count > 0);
  const total = slices.reduce((sum, item) => sum + item.count, 0);
  const shares = wholePercents(slices.map((item) => item.count));
  const top = slices[0];
  const peak = slices.reduce((max, item) => Math.max(max, item.count), 0);

  return (
    <InsightsCardShell
      title="Requests by type"
      subtitle="Bills, amenities, and reports"
      badge="Mix"
      badgeTone="teal"
      viewChip={viewChip}
    >
      {total === 0 ? (
        <p className="text-sm text-slate-400">No requests to split yet.</p>
      ) : (
        <>
          <InsightsMetricRow
            value={total}
            caption="requests on record"
            aside={
              top ? (
                <>
                  Leading <span className="font-semibold text-[#0F766E]">{top.type}</span>
                  {" · "}
                  <span className="font-semibold tabular-nums text-[#0A2A43]">{shares[0]}%</span>
                </>
              ) : (
                "—"
              )
            }
          />
          <div
            className={`mt-3 flex ${INSIGHTS_BAND_H} overflow-hidden rounded-full bg-[#EEF2F6]`}
            role="img"
            aria-label="Request mix by type"
          >
            {slices.map((item, index) => (
              <span
                key={item.type}
                title={`${item.type}: ${item.count}`}
                className="h-full"
                style={{
                  width: `${shares[index]}%`,
                  background: MIX_COLOR[item.type] ?? "#94A3B8",
                  minWidth: item.count > 0 ? 3 : 0,
                }}
              />
            ))}
          </div>
          <ul className="mt-3 flex min-h-0 flex-1 flex-col justify-center gap-[0.45rem]">
            {slices.map((item, index) => {
              const color = MIX_COLOR[item.type] ?? "#94A3B8";
              const width = peak > 0 ? Math.round((item.count / peak) * 100) : 0;
              return (
                <li
                  key={item.type}
                  className="grid grid-cols-[7.25rem_minmax(0,1fr)_2.75rem] items-center gap-x-2.5"
                >
                  <span className="truncate text-right text-[11px] font-medium text-slate-500">{item.type}</span>
                  <div className="h-2 overflow-hidden rounded-full bg-[#F4F7FB]">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${Math.max(width, item.count > 0 ? 4 : 0)}%`, background: color }}
                    />
                  </div>
                  <span className="text-right text-[11px] font-semibold tabular-nums text-[#0A2A43]">{shares[index]}%</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </InsightsCardShell>
  );
}

function EngagementCard({ cells, viewChip }: { cells: AdminDashboardEngagementCell[]; viewChip: ReactNode }) {
  const [highlightDay, setHighlightDay] = useState<EngageDay>("all");
  const lookup = new Map(cells.map((cell) => [`${cell.band}:${cell.day}`, cell.count]));
  const max = Math.max(0, ...cells.map((cell) => cell.count));
  const total = cells.reduce((sum, cell) => sum + cell.count, 0);
  const busiest = cells.reduce<AdminDashboardEngagementCell | null>((best, cell) => (cell.count > (best?.count ?? 0) ? cell : best), null);

  return (
    <InsightsCardShell
      title="Community engagement"
      subtitle="When residents are active"
      badge="Heatmap"
      badgeTone="blue"
      viewChip={viewChip}
    >
      <InsightsMetricRow
        value={total}
        caption="active moments"
        aside={
          busiest && busiest.count > 0 ? (
            <>
              Busiest <span className="font-semibold text-[#1B4F8A]">{busiest.day}</span>{" "}
              <span className="font-semibold text-[#0F766E]">{busiest.band.toLowerCase()}</span>
            </>
          ) : (
            "Quiet so far"
          )
        }
      />
      <div className={`mt-3 ${INSIGHTS_BAND_H} shrink-0`} aria-hidden />
      <div className="mt-3 flex min-h-0 flex-1 flex-col">
        <div className="grid flex-1 grid-cols-[7.25rem_repeat(7,minmax(0,1fr))] content-center gap-x-2.5 gap-y-1.5">
          <span className="h-4" aria-hidden />
          {ENGAGEMENT_DAYS.map((day) => (
            <span
              key={day}
              className="flex h-4 items-center justify-center text-center text-[10px] font-medium leading-none text-slate-400"
            >
              {day}
            </span>
          ))}
          {ENGAGEMENT_BANDS.map((band) => (
            <div key={band} className="contents">
              <span className="flex items-center justify-end pr-0.5 text-right text-[11px] leading-tight text-slate-400">
                {band}
              </span>
              {ENGAGEMENT_DAYS.map((day) => {
                const count = lookup.get(`${band}:${day}`) ?? 0;
                const dim = highlightDay !== "all" && highlightDay !== day;
                return (
                  <span
                    key={`${band}-${day}`}
                    title={count > 0 ? `${count} on ${day} ${band.toLowerCase()}` : undefined}
                    className={`h-5 w-full rounded-[5px] transition-opacity ${dim ? "opacity-25" : ""}`}
                    style={{ background: count === 0 ? "#F4F7FB" : heatColor(count / max) }}
                  />
                );
              })}
            </div>
          ))}
        </div>
        <div className="mt-3 flex shrink-0 items-center gap-1 border-t border-[#F1F5F9] pt-3">
          <span className="text-[10px] text-slate-400">Low</span>
          {[0.15, 0.4, 0.65, 0.85, 1].map((step) => (
            <span key={step} className="h-2 w-3.5 rounded-[3px]" style={{ background: heatColor(step) }} />
          ))}
          <span className="text-[10px] text-slate-400">High</span>
        </div>
      </div>
    </InsightsCardShell>
  );
}

function GoalsGlanceSection({
  stats,
  range,
}: {
  stats: AdminDashboardData["stats"];
  range: StudioRange;
}) {
  const goals = useMemo(
    () => [
      {
        value: stats.total_members,
        label: "Residents",
        short: "Roster",
        href: "/admin/members",
        accent: "#1B4F8A",
        wash: "#E8F1FA",
        icon: Users,
      },
      {
        value: stats.published_notices,
        label: "Notices",
        short: "Comms",
        href: "/admin/notices",
        accent: "#0F766E",
        wash: "#F0FDFA",
        icon: Bell,
      },
      {
        value: stats.open_reports,
        label: "Requests",
        short: "Service",
        href: "/admin/complaints",
        accent: "#14B8A6",
        wash: "#ECFDF5",
        icon: ClipboardList,
      },
      {
        value: stats.pending_approval_total,
        label: "Approvals",
        short: "Inbox",
        href: "#review-queue",
        accent: "#D97706",
        wash: "#FFFBEB",
        icon: CheckCircle2,
      },
    ],
    [stats],
  );
  const rangeLabel = rangeCaption(range);

  return (
    <section className="overflow-hidden rounded-2xl border border-[#E3EDF5] bg-white shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F6] bg-[#FAFCFE] px-3 py-2 sm:px-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" strokeWidth={2.25} aria-hidden />
          <h3 className="text-[13px] font-semibold tracking-tight text-[#0A2A43]">Goals at a glance</h3>
          <span className="hidden text-[10px] font-medium text-slate-400 sm:inline">· {rangeLabel} context</span>
        </div>
      </div>
      <div className="grid grid-cols-2 divide-[#EEF2F6] lg:grid-cols-4 lg:divide-x">
        {goals.map((goal, index) => {
          const Icon = goal.icon;
          const urgent = goal.label === "Approvals" && goal.value > 0;
          return (
            <Link
              key={goal.label}
              href={goal.href}
              title={goal.label}
              className={`group relative flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-[#F8FBFD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B4F8A]/25 ${
                index < 2 ? "border-b border-[#EEF2F6] lg:border-b-0" : ""
              } ${index % 2 === 0 ? "border-r border-[#EEF2F6] lg:border-r-0" : ""} ${urgent ? "bg-[#FFFBEB]/40" : ""}`}
            >
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
                style={{ background: goal.wash, color: goal.accent }}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  <p className="text-lg font-semibold leading-none tabular-nums text-[#0A2A43]">{goal.value}</p>
                  <span className="truncate text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{goal.short}</span>
                </div>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{goal.label}</p>
              </div>
              <span
                className="h-9 w-0.5 shrink-0 rounded-full opacity-80 transition-all group-hover:h-10 group-hover:opacity-100"
                style={{ background: goal.accent }}
                aria-hidden
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function rel(value: string) {
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff) || diff < 0) return "just now";
  if (diff < 3600000) return `${Math.max(1, Math.floor(diff / 60000))} min ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} hr ago`;
  return `${Math.floor(diff / 86400000)}d ago`;
}

export function CommunityDashboardStudio({
  data,
  adminName,
}: {
  data: AdminDashboardData;
  adminName: string;
}) {
  const stats = data.stats;
  const [range, setRange] = useState<StudioRange>("90");
  const [focus, setFocus] = useState<StudioFocus>("all");

  const viewChip = <ActiveViewChip range={range} focus={focus} />;
  const activityFeed: ActivityFeed =
    focus === "members" ? "members" : focus === "requests" ? "requests" : focus === "notices" ? "notices" : "all";

  const growth = useMemo(() => {
    const series = (data.member_growth ?? []).map((point) => ({ month: point.month, count: point.count }));
    const slice = growthSliceCount(range);
    return slice ? series.slice(-slice) : series;
  }, [data.member_growth, range]);
  const joined = growth.reduce((sum, point) => sum + point.count, 0);

  const statusSlices = useMemo(
    () =>
      (data.member_status ?? [])
        .filter((item) => item.count > 0)
        .map((item) => ({ type: item.status, count: item.count })),
    [data.member_status],
  );

  const donutTotal = statusSlices.reduce((sum, item) => sum + item.count, 0);

  const bars = useMemo(
    () => [
      { name: "Members" as const, value: stats.total_members },
      { name: "Approvals" as const, value: stats.pending_approval_total },
      { name: "Notices" as const, value: stats.published_notices },
      { name: "Requests" as const, value: stats.open_reports },
    ],
    [stats],
  );

  const visibleBars = useMemo(() => bars.filter((item) => item.value > 0), [bars]);

  const recent = useMemo(() => {
    const cutoffDays = cutoffDaysFor(range);
    return (data.recent_activity ?? [])
      .filter((item) => {
        const age = (Date.now() - new Date(item.created_at).getTime()) / 86400000;
        if (age > cutoffDays) return false;
        const text = `${item.action} ${item.description} ${item.log_type}`.toLowerCase();
        if (activityFeed === "members") return /member|sign|invite|resident|verif/.test(text);
        if (activityFeed === "requests") return /request|bill|service|complaint|payment|paid|listing/.test(text);
        if (activityFeed === "notices") return /notice|event|alert|post|announce/.test(text);
        return true;
      })
      .slice(0, 5);
  }, [data.recent_activity, range, activityFeed]);

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-[1.7rem] border border-[#D7F3EE] bg-gradient-to-r from-[#E7FBFA] via-[#F7FFFE] to-[#EAF4FF] pr-[min(48vw,11rem)] shadow-none sm:pr-[min(40vw,18rem)] lg:pr-[22rem]">
        <DashboardHeroArt tone="community" size="tall" bleedTop fit="hero" className="lg:right-3" />
        <div className="relative z-10 flex flex-col gap-5 px-6 py-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 max-w-xl">
            <p className="text-sm text-slate-500">{greeting()}, {adminName}</p>
            <h2 className="mt-1 text-xl font-semibold leading-tight tracking-tight text-[#0A2A43] sm:text-[1.45rem]">{data.scope.label}</h2>
            <p className="mt-2 text-[13px] text-[#5B7385]">{stats.total_members} residents on the register</p>
          </div>
          <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-white/90 bg-white/85 shadow-none">
            {[
              [stats.published_notices, "Notices"],
              [stats.open_reports, "Requests"],
              [stats.upcoming_events ?? 0, "Events"],
            ].map(([value, label], index) => (
              <div key={String(label)} className={`px-3 py-2 ${index > 0 ? "border-l border-[#E7F3F1]" : ""}`}>
                <p className="text-base font-semibold tabular-nums leading-none text-[#0A2A43]">{value}</p>
                <p className="mt-1 text-[10px] font-medium text-slate-500">{label}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="relative z-10 border-t border-[#D7F3EE]/80 bg-white/55 px-4 py-3 sm:px-6">
          <StudioFilterRail range={range} focus={focus} onRange={setRange} onFocus={setFocus} />
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Active members", value: stats.total_members, note: "On the register", icon: Users, wash: "bg-[#E8F1FA]", accent: "#1B4F8A" },
          { label: "Pending invitations", value: stats.invitation_sent_members ?? 0, note: (stats.invitation_sent_members ?? 0) > 0 ? "Sent, not joined" : "No invites out", icon: Mail, wash: "bg-[#F0FDFA]", accent: "#0F766E" },
          { label: "Pending approvals", value: stats.pending_approval_total, note: stats.pending_approval_total > 0 ? "Waiting on you" : "Nothing to review", icon: CheckCircle2, wash: "bg-[#FFFBEB]", accent: "#D97706" },
          { label: "Suspended members", value: stats.banned_members, note: stats.banned_members > 0 ? "Access is paused" : "No one suspended", icon: ShieldAlert, wash: "bg-[#FFF1F2]", accent: "#BE123C" },
        ].map((card) => (
          <article key={card.label} className={`studio-kpi overflow-hidden ${surface}`} style={{ ["--kpi" as string]: card.accent }}>
            <div className="h-[3px]" style={{ background: `linear-gradient(90deg, ${card.accent}, transparent)` }} />
            <div className="space-y-2 px-3.5 pb-3.5 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className={`grid h-8 w-8 place-items-center rounded-xl ${card.wash}`} style={{ color: card.accent }}>
                  <card.icon className="h-3.5 w-3.5" />
                </span>
                <span className="max-w-[6.75rem] text-right text-[10px] font-semibold leading-tight" style={{ color: card.accent }}>{card.note}</span>
              </div>
              <p className="text-[1.65rem] font-semibold tabular-nums leading-none tracking-tight text-[#0A2A43]">{card.value}</p>
              <p className="text-[12px] font-medium text-slate-500">{card.label}</p>
            </div>
          </article>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-5 lg:items-stretch">
        <section className={`${surface} p-4 lg:col-span-3 lg:p-5`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#0A2A43]">Member growth</h3>
              <p className="mt-0.5 text-[11px] text-slate-400">New residents each month</p>
              {viewChip}
            </div>
            <span className="shrink-0 rounded-full bg-[#E8F1FA] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#1B4F8A]">
              {joined} joined
            </span>
          </div>
          {growth.length === 0 ? (
            <p className="mt-8 text-sm text-slate-400">No growth data for this period yet.</p>
          ) : (
            <div className="mt-3">
              <MemberGrowthChart data={growth} />
            </div>
          )}
        </section>

        <section className={`${surface} flex h-full flex-col p-4 lg:col-span-2 lg:p-5`}>
          <div>
            <h3 className="text-sm font-semibold text-[#0A2A43]">Member status</h3>
            <p className="mt-0.5 text-[11px] text-slate-400">Approved, pending, and suspended</p>
            <ActiveViewChip className="mt-1.5" range={range} focus={focus} mode="focus" />
          </div>
          {statusSlices.length === 0 ? (
            <p className="mt-8 text-sm text-slate-400">No statuses in this slice.</p>
          ) : (
            <div className="relative mt-3 flex min-h-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative mx-auto h-[10.25rem] w-[10.25rem] shrink-0 sm:mx-0">
                <PremiumDonut slices={statusSlices} />
                <div className="pointer-events-none absolute inset-0 grid place-items-center">
                  <div className="rounded-full bg-white/95 px-3 py-2 text-center shadow-[0_8px_24px_-14px_rgba(15,42,67,0.35),inset_0_0_0_1px_#E8EEF4]">
                    <p className="text-xl font-semibold leading-none tabular-nums text-[#0A2A43]">{donutTotal}</p>
                    <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Total</p>
                  </div>
                </div>
              </div>
              <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
                {statusSlices.slice(0, 5).map((item, index) => {
                  const share = donutTotal ? Math.round((item.count / donutTotal) * 100) : 0;
                  const color = statusChartColor(item.type, index);
                  return (
                    <li key={item.type} className="grid grid-cols-[auto_minmax(0,1fr)_1.6rem_2.4rem] items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-semibold capitalize text-[#0A2A43]">{item.type}</span>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#EEF2F6]">
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${Math.max(share, share > 0 ? 6 : 0)}%`, background: color }}
                          />
                        </span>
                      </span>
                      <span className="text-right text-[11px] font-semibold tabular-nums text-slate-500">{item.count}</span>
                      <span className="text-right text-[12px] font-bold tabular-nums text-[#0A2A43]">{share}%</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2 lg:items-stretch">
        <RequestMixCard items={data.request_mix ?? []} viewChip={viewChip} />
        <EngagementCard cells={data.engagement ?? []} viewChip={viewChip} />
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <section className={`${surface} p-4 lg:col-span-3`}>
          <h3 className="text-sm font-semibold text-[#0A2A43]">Community mix</h3>
          <p className="mt-0.5 text-[11px] text-slate-400">Compare areas side by side</p>
          <div className="mt-1.5">{viewChip}</div>
          {visibleBars.length === 0 ? (
            <p className="py-8 text-sm text-slate-400">Nothing to chart for this metric.</p>
          ) : (
            <PremiumBars items={visibleBars} />
          )}
        </section>
        <section className={`${surface} p-4 lg:col-span-2`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-[#0A2A43]">Recent activity</h3>
              <p className="mt-0.5 text-[11px] text-slate-400">Latest updates in your community</p>
              <div className="mt-1.5">{viewChip}</div>
            </div>
            <Link href="/admin/activity" className="shrink-0 text-[11px] font-semibold text-[#1B4F8A]">View all</Link>
          </div>
          <ul className="mt-2">
            {recent.length === 0 ? <li className="py-3 text-xs text-slate-400">No activity matches this feed and period.</li> : null}
            {recent.map((item) => (
              <li key={item.id} className="flex gap-2.5 border-b border-[#F4F7FB] py-2.5 last:border-0">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#14B8A6]" aria-hidden />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#0A2A43]">{item.description || item.action}</p>
                  <p className="truncate text-[11px] text-slate-400">{item.user_name ?? "Community"} · {rel(item.created_at)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <GoalsGlanceSection stats={stats} range={range} />
    </div>
  );
}
