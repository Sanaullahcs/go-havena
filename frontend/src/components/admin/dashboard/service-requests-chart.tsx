"use client";

import { useId, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Flame, TrendingUp } from "lucide-react";

type DailyPoint = { date: string; category: string; count: number };
type Range = "7d" | "30d" | "90d" | "month";
type SortMode = "count" | "name";

const TEAL = "#14B8A6";
const NAVY = "#1B4F8A";
const AMBER = "#F59E0B";

const RANGES: { key: Range; label: string }[] = [
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "90d", label: "90D" },
  { key: "month", label: "Month" },
];

const CATEGORY_DOT: Record<string, string> = {
  Maintenance: NAVY,
  Cleaning: "#5EEAD4",
  Amenities: TEAL,
  "Access & security": AMBER,
  Others: "#94A3B8",
};

function dayKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function windowDays(range: Range, today: Date) {
  if (range === "month") return today.getDate();
  return range === "7d" ? 7 : range === "30d" ? 30 : 90;
}

function rangeLabel(range: Range) {
  if (range === "month") return "this month";
  return `the last ${windowDays(range, new Date())} days`;
}

function niceMax(peak: number) {
  if (peak <= 4) return 4;
  const step = Math.ceil(peak / 4);
  return step * 4;
}

/** Monotone-ish smooth path (Catmull-Rom → bezier) in chart coordinates. */
function smooth(points: [number, number][]) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`;
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const t = 0.16;
    const c1y = Math.min(Math.max(p1[1] + (p2[1] - p0[1]) * t, Math.min(p1[1], p2[1])), Math.max(p1[1], p2[1]));
    const c2y = Math.min(Math.max(p2[1] - (p3[1] - p1[1]) * t, Math.min(p1[1], p2[1])), Math.max(p1[1], p2[1]));
    d += ` C ${p1[0] + (p2[0] - p0[0]) * t} ${c1y}, ${p2[0] - (p3[0] - p1[0]) * t} ${c2y}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export function ServiceRequestsChart({
  daily,
  open,
  resolved,
  tracked,
}: {
  daily: DailyPoint[];
  open: number;
  resolved: number;
  tracked: number;
}) {
  const gradientId = useId();
  const [range, setRange] = useState<Range>("30d");
  const [category, setCategory] = useState<string>("all");
  const [sortMode, setSortMode] = useState<SortMode>("count");
  const [hover, setHover] = useState<number | null>(null);

  const model = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const n = windowDays(range, today);
    const days: Date[] = Array.from({ length: n }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (n - 1 - i));
      return d;
    });
    const prevDays: Date[] = days.map((d) => {
      const p = new Date(d);
      p.setDate(d.getDate() - n);
      return p;
    });

    const byDay = new Map<string, Map<string, number>>();
    for (const point of daily) {
      const bucket = byDay.get(point.date) ?? new Map<string, number>();
      bucket.set(point.category, (bucket.get(point.category) ?? 0) + point.count);
      byDay.set(point.date, bucket);
    }
    const count = (d: Date, cat: string) => {
      const bucket = byDay.get(dayKey(d));
      if (!bucket) return 0;
      if (cat === "all") return [...bucket.values()].reduce((s, v) => s + v, 0);
      return bucket.get(cat) ?? 0;
    };

    const categoryTotals = new Map<string, number>();
    for (const d of days) {
      const bucket = byDay.get(dayKey(d));
      bucket?.forEach((value, key) => categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + value));
    }

    const current = days.map((d) => count(d, category));
    const previous = prevDays.map((d) => count(d, category));
    const total = current.reduce((s, v) => s + v, 0);
    const prevTotal = previous.reduce((s, v) => s + v, 0);
    const peakIndex = current.reduce((best, v, i) => (v > current[best] ? i : best), 0);
    return { days, prevDays, current, previous, total, prevTotal, peakIndex, categoryTotals, allTotal: [...categoryTotals.values()].reduce((s, v) => s + v, 0) };
  }, [daily, range, category]);

  const { days, prevDays, current, previous, total, prevTotal, peakIndex, categoryTotals, allTotal } = model;
  const delta = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  const max = niceMax(Math.max(1, ...current, ...previous));
  const W = 1000;
  const H = 300;
  const x = (i: number) => (days.length === 1 ? W / 2 : (i / (days.length - 1)) * W);
  const y = (v: number) => H - (v / max) * (H - 18) - 2;
  const curPts = current.map((v, i) => [x(i), y(v)] as [number, number]);
  const prevPts = previous.map((v, i) => [x(i), y(v)] as [number, number]);
  const curLine = smooth(curPts);
  const area = curPts.length ? `${curLine} L ${x(days.length - 1)} ${H} L ${x(0)} ${H} Z` : "";

  const categories = [...categoryTotals.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => (sortMode === "count" ? b[1] - a[1] || a[0].localeCompare(b[0]) : a[0].localeCompare(b[0])));
  const tickEvery = Math.max(1, Math.ceil(days.length / 6));
  const fmt = (d: Date, long = false) => d.toLocaleDateString(undefined, long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });
  const rate = tracked > 0 ? Math.round((resolved / tracked) * 100) : null;
  const active = hover ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Headline + range */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-baseline gap-2">
            <span className="text-[2.35rem] font-bold leading-none tracking-[-0.04em] tabular-nums text-[#0A2A43]">{total}</span>
            <span className="text-[12.5px] font-medium text-slate-500">requests in {rangeLabel(range)}</span>
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-500">
            {delta != null ? (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  delta > 0 ? "bg-[#FEF3DC] text-[#B45309]" : delta < 0 ? "bg-[#E6FAF6] text-[#0F766E]" : "bg-slate-100 text-slate-500"
                }`}
              >
                {delta > 0 ? <ArrowUpRight className="h-3 w-3" strokeWidth={2.8} /> : delta < 0 ? <ArrowDownRight className="h-3 w-3" strokeWidth={2.8} /> : null}
                {delta > 0 ? "+" : ""}
                {delta}%
              </span>
            ) : null}
            <span>{prevTotal > 0 ? `vs ${prevTotal} in the period before` : "Nothing in the period before to compare"}</span>
            {total > 0 ? (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <span aria-hidden>·</span>
                <Flame className="h-3 w-3 text-[#F59E0B]" aria-hidden />
                Peak {fmt(days[peakIndex])} ({current[peakIndex]})
              </span>
            ) : null}
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-[#F1F6F9] p-1" role="group" aria-label="Date range">
          {RANGES.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={range === option.key}
              onClick={() => {
                setRange(option.key);
                setHover(null);
              }}
              className={`h-7 rounded-lg px-2.5 text-[11px] font-bold transition-all ${
                range === option.key ? "bg-white text-[#0A2A43] shadow-[0_4px_10px_-6px_rgba(10,42,67,0.4)]" : "text-slate-500 hover:text-[#0A2A43]"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {/* Category filter, sortable */}
      <div className="mt-4 flex items-center gap-2">
        <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]" role="group" aria-label="Category">
          <button
            type="button"
            aria-pressed={category === "all"}
            onClick={() => setCategory("all")}
            className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-all ${
              category === "all" ? "bg-[#0A2A43] text-white" : "bg-white text-slate-500 ring-1 ring-inset ring-[#E6EEF5] hover:text-[#0A2A43]"
            }`}
          >
            All
            <span className={`tabular-nums ${category === "all" ? "text-white/60" : "text-slate-400"}`}>{allTotal}</span>
          </button>
          {categories.map(([name, value]) => (
            <button
              key={name}
              type="button"
              aria-pressed={category === name}
              onClick={() => setCategory(category === name ? "all" : name)}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-all ${
                category === name ? "bg-[#0A2A43] text-white" : "bg-white text-slate-500 ring-1 ring-inset ring-[#E6EEF5] hover:text-[#0A2A43]"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_DOT[name] ?? "#94A3B8" }} />
              {name}
              <span className={`tabular-nums ${category === name ? "text-white/60" : "text-slate-400"}`}>{value}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setSortMode((m) => (m === "count" ? "name" : "count"))}
          className="h-7 shrink-0 rounded-full px-2.5 text-[10.5px] font-semibold text-slate-500 ring-1 ring-inset ring-[#E6EEF5] transition-colors hover:text-[#0A2A43]"
          title="Change category order"
        >
          {sortMode === "count" ? "Most first" : "A–Z"}
        </button>
      </div>

      {/* Chart */}
      <div className="mt-4 flex min-h-[13.5rem] flex-1 gap-2">
        <div className="flex w-6 shrink-0 flex-col justify-between pb-6 text-right text-[10px] font-medium tabular-nums text-slate-400" aria-hidden>
          {[max, (max * 3) / 4, max / 2, max / 4, 0].map((tick) => (
            <span key={tick} className="leading-none">
              {Number.isInteger(tick) ? tick : ""}
            </span>
          ))}
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div
            className="relative min-h-0 flex-1"
            onMouseLeave={() => setHover(null)}
            onMouseMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
              setHover(Math.round(ratio * (days.length - 1)));
            }}
            role="img"
            aria-label={`Service requests per day for ${rangeLabel(range)}`}
          >
            {[0, 1, 2, 3, 4].map((line) => (
              <span
                key={line}
                className={`pointer-events-none absolute inset-x-0 h-px ${line === 4 ? "bg-[#E3ECF3]" : "border-t border-dashed border-[#EEF3F7]"}`}
                style={{ top: `${(line / 4) * 100}%` }}
                aria-hidden
              />
            ))}
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={TEAL} stopOpacity="0.32" />
                  <stop offset="70%" stopColor={TEAL} stopOpacity="0.06" />
                  <stop offset="100%" stopColor={TEAL} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={smooth(prevPts)} fill="none" stroke={NAVY} strokeOpacity="0.35" strokeWidth="1.6" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
              <path key={`${range}-${category}`} d={area} fill={`url(#${gradientId})`} className="studio-area" />
              <path
                key={`l-${range}-${category}`}
                d={curLine}
                fill="none"
                stroke={TEAL}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="studio-area"
              />
            </svg>
            {/* Peak marker */}
            {total > 0 && active == null ? (
              <span
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F59E0B] ring-[3px] ring-white shadow-[0_0_0_6px_rgba(245,158,11,0.18)]"
                style={{ left: `${(x(peakIndex) / W) * 100}%`, top: `${(y(current[peakIndex]) / H) * 100}%` }}
                aria-hidden
              />
            ) : null}
            {/* Hover crosshair + tooltip */}
            {active != null ? (
              <>
                <span className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#0A2A43]/15" style={{ left: `${(x(active) / W) * 100}%` }} aria-hidden />
                <span
                  className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-[3px] ring-[#14B8A6]"
                  style={{ left: `${(x(active) / W) * 100}%`, top: `${(y(current[active]) / H) * 100}%` }}
                  aria-hidden
                />
                <div
                  className="pointer-events-none absolute top-1 z-10 w-40 rounded-xl bg-[#0A2A43] px-3 py-2 text-[11px] text-white shadow-[0_16px_30px_-14px_rgba(10,42,67,0.8)]"
                  style={{
                    left: `${(x(active) / W) * 100}%`,
                    transform: `translateX(${x(active) / W > 0.7 ? "calc(-100% - 10px)" : "10px"})`,
                  }}
                >
                  <p className="font-semibold">{fmt(days[active], true)}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-white/70">
                    <span className="h-2 w-2 rounded-full bg-[#14B8A6]" /> Requests
                    <span className="ml-auto font-bold tabular-nums text-white">{current[active]}</span>
                  </p>
                  <p className="flex items-center gap-1.5 text-white/70">
                    <span className="h-0.5 w-2 bg-[#9DB5D3]" /> {fmt(prevDays[active])}
                    <span className="ml-auto font-bold tabular-nums text-white">{previous[active]}</span>
                  </p>
                </div>
              </>
            ) : null}
            {total === 0 ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#DDF3EF] bg-white/95 px-3.5 py-1.5 text-[11.5px] font-semibold text-[#33536B] shadow-[0_10px_24px_-16px_rgba(10,42,67,0.45)]">
                  <TrendingUp className="h-3.5 w-3.5 text-[#14B8A6]" aria-hidden />
                  No requests in {rangeLabel(range)}
                  {category !== "all" ? ` for ${category.toLowerCase()}` : ""}
                </span>
              </div>
            ) : null}
          </div>
          <div className="relative mt-2 h-4 text-[10px] font-medium text-slate-400" aria-hidden>
            {days.map((d, i) =>
              i % tickEvery === 0 || i === days.length - 1 ? (
                i === days.length - 1 || days.length - 1 - i >= tickEvery / 2 ? (
                  <span
                    key={dayKey(d)}
                    className={`absolute whitespace-nowrap ${i === days.length - 1 ? "font-semibold text-[#0F766E]" : ""}`}
                    style={{
                      left: `${(x(i) / W) * 100}%`,
                      transform: i === 0 ? "none" : i === days.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                    }}
                  >
                    {i === days.length - 1 ? "Today" : fmt(d)}
                  </span>
                ) : null
              ) : null,
            )}
          </div>
        </div>
      </div>

      {/* Footer: legend + status */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[#EEF3F7] pt-3">
        <div className="flex items-center gap-3 text-[10.5px] font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded-full bg-[#14B8A6]" /> Selected period
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-[#1B4F8A]/40" /> Period before
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11.5px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
            <span className="font-bold tabular-nums text-[#B45309]">{open}</span> open
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#14B8A6]" />
            <span className="font-bold tabular-nums text-[#0F766E]">{resolved}</span> resolved
          </span>
          {rate != null ? <span className="rounded-full bg-[#E6FAF6] px-2 py-0.5 text-[10.5px] font-bold text-[#0F766E]">{rate}% resolved</span> : null}
        </div>
      </div>
    </div>
  );
}
