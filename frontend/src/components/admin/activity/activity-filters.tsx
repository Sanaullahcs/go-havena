"use client";

import { useState } from "react";
import { CalendarRange, ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { ClearableInput } from "@/components/admin/clearable-field";
import type { ActivitySeverity } from "@/lib/api/activity-logs";
import { SEV_CONFIG } from "@/components/admin/activity/activity-log-row";
import { NL } from "@/lib/design-tokens";

export type ActivityRangePreset = "all" | "today" | "yesterday" | "7d" | "30d" | "month" | "custom";
export type ActivityGroup =
  | "all"
  | "switches"
  | "people"
  | "notices"
  | "feed"
  | "amenities"
  | "payments"
  | "marketplace"
  | "access"
  | "documents";

type SeverityFilter = ActivitySeverity | "all";

const PRESETS: { key: ActivityRangePreset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "month", label: "This month" },
  { key: "all", label: "All time" },
  { key: "custom", label: "Custom" },
];

const GROUPS: { key: ActivityGroup; label: string; hint: string }[] = [
  { key: "all", label: "Everything", hint: "Every recorded action" },
  { key: "switches", label: "Switches", hint: "Community and mode switches" },
  { key: "people", label: "People", hint: "Members, admins, guests, and families" },
  { key: "notices", label: "Notices", hint: "Notices, events, and alerts" },
  { key: "feed", label: "Feed", hint: "Posts and comments" },
  { key: "amenities", label: "Amenities", hint: "Amenities and bookings" },
  { key: "payments", label: "Payments", hint: "Bills, bank payments, and Stripe" },
  { key: "marketplace", label: "Marketplace", hint: "Listings, deals, and businesses" },
  { key: "documents", label: "Documents", hint: "Documents and community rules" },
  { key: "access", label: "Sign-ins", hint: "Logins, sign-outs, and verification" },
];

function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function endOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(23, 59, 59, 999);
  return next;
}

function shiftDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

function parseDateInput(value: string, end: boolean) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return end ? endOfDay(date) : startOfDay(date);
}

function formatDay(date: Date) {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Local calendar bounds as UTC instants, so “today” means the viewer’s today. */
export function activityRangeBounds(preset: ActivityRangePreset, customFrom: string, customTo: string) {
  if (preset === "all") return { from: undefined, to: undefined, label: "All time", invalid: false };
  if (preset === "today") {
    const start = startOfDay(new Date());
    const end = endOfDay(new Date());
    return { from: start.toISOString(), to: end.toISOString(), label: formatDay(start), invalid: false };
  }
  if (preset === "yesterday") {
    const day = shiftDays(-1);
    const start = startOfDay(day);
    const end = endOfDay(day);
    return { from: start.toISOString(), to: end.toISOString(), label: formatDay(start), invalid: false };
  }
  if (preset === "7d" || preset === "30d") {
    const start = startOfDay(shiftDays(preset === "7d" ? -6 : -29));
    const end = endOfDay(new Date());
    return { from: start.toISOString(), to: end.toISOString(), label: `${formatDay(start)} – ${formatDay(end)}`, invalid: false };
  }
  if (preset === "month") {
    const start = startOfDay(new Date());
    start.setDate(1);
    const end = endOfDay(new Date());
    return { from: start.toISOString(), to: end.toISOString(), label: `${formatDay(start)} – ${formatDay(end)}`, invalid: false };
  }

  const start = customFrom ? parseDateInput(customFrom, false) : null;
  const end = customTo ? parseDateInput(customTo, true) : customFrom ? parseDateInput(customFrom, true) : null;
  if (start && end && start.getTime() > end.getTime()) {
    return { from: undefined, to: undefined, label: "Start date is after the end date", invalid: true };
  }
  if (!start && !end) return { from: undefined, to: undefined, label: "Pick a start and end", invalid: true };
  return {
    from: start?.toISOString(),
    to: end?.toISOString(),
    label: start && end ? `${formatDay(start)} – ${formatDay(end)}` : start ? `From ${formatDay(start)}` : `Through ${formatDay(end as Date)}`,
    invalid: false,
  };
}

export function ActivityFilters({
  search,
  onSearch,
  preset,
  onPreset,
  customFrom,
  customTo,
  onCustomFrom,
  onCustomTo,
  rangeLabel,
  rangeInvalid,
  group,
  onGroup,
  communityId,
  communities,
  onCommunity,
  role,
  onRole,
  severity,
  onSeverity,
  moduleFilter,
  actionFilter,
  statusFilter,
  ipFilter,
  onModule,
  onAction,
  onStatus,
  onIp,
  onClear,
  activeCount,
}: {
  search: string;
  onSearch: (value: string) => void;
  preset: ActivityRangePreset;
  onPreset: (preset: ActivityRangePreset) => void;
  customFrom: string;
  customTo: string;
  onCustomFrom: (value: string) => void;
  onCustomTo: (value: string) => void;
  rangeLabel: string;
  rangeInvalid: boolean;
  group: ActivityGroup;
  onGroup: (group: ActivityGroup) => void;
  communityId: string;
  communities: { id: number; name: string }[];
  onCommunity: (id: string) => void;
  role: string;
  onRole: (role: string) => void;
  severity: SeverityFilter;
  onSeverity: (severity: SeverityFilter) => void;
  moduleFilter: string;
  actionFilter: string;
  statusFilter: string;
  ipFilter: string;
  onModule: (value: string) => void;
  onAction: (value: string) => void;
  onStatus: (value: string) => void;
  onIp: (value: string) => void;
  onClear: () => void;
  activeCount: number;
}) {
  const [more, setMore] = useState(false);
  const severities: SeverityFilter[] = ["all", "info", "warning", "error", "critical"];

  return (
    <div className="mb-5 space-y-4 rounded-3xl border bg-white p-4 shadow-[0_10px_30px_-24px_rgba(10,42,67,0.45)]" style={{ borderColor: "#E6EEF5" }}>
      <div className="nl-search-field">
        <span className="nl-search-icon">
          <Search className="h-3.5 w-3.5" aria-hidden />
        </span>
        <ClearableInput
          type="search"
          placeholder="Search a person, community, action, or detail…"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          className="nl-input h-11 rounded-2xl text-[13px]"
          aria-label="Search activity"
        />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0F766E]">
            <CalendarRange className="h-3.5 w-3.5" aria-hidden />
            When
          </p>
          <p className={`text-[12px] ${rangeInvalid ? "font-medium text-amber-700" : "text-slate-500"}`}>{rangeLabel}</p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-full bg-[#F1F6F9] p-1" role="tablist" aria-label="Date range">
          {PRESETS.map((item) => {
            const active = preset === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onPreset(item.key)}
                className={`h-8 rounded-full px-3 text-[12px] font-semibold transition ${
                  active ? "bg-gradient-to-r from-[#14B8A6] to-[#0F766E] text-white shadow-[0_8px_16px_-10px_rgba(15,118,110,0.9)]" : "text-slate-500 hover:text-[#0A2A43]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        {preset === "custom" ? (
          <div className="mt-3 grid gap-3 rounded-2xl bg-[#F7FDFC] p-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
            <label className="block text-[12px] font-medium text-[#0A2A43]">
              From
              <input type="date" value={customFrom} max={customTo || undefined} onChange={(event) => onCustomFrom(event.target.value)} className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]" />
            </label>
            <span className="hidden pb-2 text-slate-300 sm:block" aria-hidden>
              –
            </span>
            <label className="block text-[12px] font-medium text-[#0A2A43]">
              To
              <input type="date" value={customTo} min={customFrom || undefined} onChange={(event) => onCustomTo(event.target.value)} className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]" />
            </label>
          </div>
        ) : null}
        <p className="mt-2 text-[11px] text-slate-400">Range follows your local timezone, from the first minute of the start day through the last minute of the end day.</p>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0F766E]">Activity</p>
        <div className="flex flex-wrap gap-1.5">
          {GROUPS.map((item) => {
            const active = group === item.key;
            return (
              <button
                key={item.key}
                type="button"
                title={item.hint}
                aria-pressed={active}
                onClick={() => onGroup(item.key)}
                className={`rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1 ring-inset transition ${
                  active ? "bg-[#ECFDF9] text-[#0F766E] ring-[#14B8A6]" : "bg-white text-slate-500 ring-[#E6EEF5] hover:text-[#0A2A43]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1.4fr]">
        <label className="block text-[12px] font-medium text-[#0A2A43]">
          Community
          <select value={communityId} onChange={(event) => onCommunity(event.target.value)} className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]">
            <option value="">All communities</option>
            {communities.map((community) => (
              <option key={community.id} value={community.id}>
                {community.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-[12px] font-medium text-[#0A2A43]">
          Role
          <select value={role} onChange={(event) => onRole(event.target.value)} className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]">
            <option value="">Anyone</option>
            <option value="resident">Resident</option>
            <option value="community_admin">Community admin</option>
            <option value="guest">Guest</option>
            <option value="system_admin">System admin</option>
          </select>
        </label>
        <div>
          <p className="text-[12px] font-medium text-[#0A2A43]">Severity</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {severities.map((option) => {
              const active = severity === option;
              const tone = option !== "all" ? SEV_CONFIG[option] : null;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => onSeverity(option)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-semibold transition"
                  style={
                    active
                      ? option === "all"
                        ? { background: NL.navy, color: "#fff", borderColor: NL.navy }
                        : { background: tone?.color, color: "#fff", borderColor: tone?.color }
                      : { background: "#fff", color: NL.textSecondary, borderColor: "#E6EEF5" }
                  }
                >
                  {tone ? <span className="h-1.5 w-1.5 rounded-full" style={{ background: active ? "#fff" : tone.dot }} /> : null}
                  {option === "all" ? "Any" : tone?.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: "#F1F5F9" }}>
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((open) => !open)}
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0F766E]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
          More filters
          <ChevronDown className={`h-3.5 w-3.5 transition ${more ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {activeCount > 0 ? (
          <button type="button" onClick={onClear} className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-[#0A2A43]">
            <X className="h-3.5 w-3.5" aria-hidden />
            Clear {activeCount} {activeCount === 1 ? "filter" : "filters"}
          </button>
        ) : (
          <span className="text-[12px] text-slate-400">No extra filters</span>
        )}
      </div>

      {more ? (
        <div className="grid gap-3 rounded-2xl bg-[#F8FBFD] p-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-[12px] font-medium text-[#0A2A43]">
            Module
            <ClearableInput value={moduleFilter} onChange={(event) => onModule(event.target.value)} placeholder="Auth, Notice, Booking" className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]" />
          </label>
          <label className="block text-[12px] font-medium text-[#0A2A43]">
            Exact action
            <ClearableInput value={actionFilter} onChange={(event) => onAction(event.target.value)} placeholder="notice_published" className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]" />
          </label>
          <label className="block text-[12px] font-medium text-[#0A2A43]">
            Status
            <ClearableInput value={statusFilter} onChange={(event) => onStatus(event.target.value)} placeholder="approved, pending" className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]" />
          </label>
          <label className="block text-[12px] font-medium text-[#0A2A43]">
            IP address
            <ClearableInput value={ipFilter} onChange={(event) => onIp(event.target.value)} placeholder="192.168…" className="nl-input mt-1 h-10 w-full rounded-xl text-[13px]" />
          </label>
        </div>
      ) : null}
    </div>
  );
}
