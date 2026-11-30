"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CheckCircle2,
  ShoppingBag,
  UserPlus,
  FileText,
  Calendar,
  AlertTriangle,
  Building2,
  Home,
  X,
  Wallet,
  Users,
  Layers,
  Inbox,
} from "lucide-react";
import type { AdminDashboardPendingAction } from "@/lib/api/dashboard";
import { actionTypeLabel, actionTypeStyle } from "@/components/admin/dashboard/dashboard-shared";
import type { DashboardTone } from "@/components/admin/dashboard/dashboard-shared";
import { formatPhonesInText } from "@/lib/phone/format";



const TYPE_META: Record<
  AdminDashboardPendingAction["type"],
  { tone: DashboardTone; icon: LucideIcon; accent: string; soft: string }
> = {
  membership: { tone: "amber", icon: UserPlus, accent: "#F59E0B", soft: "#FFFBEB" },
  family_add_member: { tone: "amber", icon: UserPlus, accent: "#F59E0B", soft: "#FFFBEB" },
  community_admin: { tone: "blue", icon: UserPlus, accent: "#1B4F8A", soft: "#E8F1FA" },
  post: { tone: "blue", icon: FileText, accent: "#1B4F8A", soft: "#E8F1FA" },
  listing: { tone: "green", icon: ShoppingBag, accent: "#14B8A6", soft: "#F0FDFA" },
  notice: { tone: "blue", icon: FileText, accent: "#1B4F8A", soft: "#E8F1FA" },
  event: { tone: "green", icon: Calendar, accent: "#14B8A6", soft: "#F0FDFA" },
  alert: { tone: "amber", icon: AlertTriangle, accent: "#F59E0B", soft: "#FFFBEB" },
  community_request: { tone: "blue", icon: Building2, accent: "#1B4F8A", soft: "#E8F1FA" },
  business: { tone: "amber", icon: ShoppingBag, accent: "#F59E0B", soft: "#FFFBEB" },
  booking: { tone: "green", icon: Calendar, accent: "#14B8A6", soft: "#F0FDFA" },
  amenity_review: { tone: "green", icon: Building2, accent: "#14B8A6", soft: "#F0FDFA" },
  amenity_payment: { tone: "amber", icon: FileText, accent: "#F59E0B", soft: "#FFFBEB" },
  service_payment: { tone: "amber", icon: FileText, accent: "#F59E0B", soft: "#FFFBEB" },
  unit_registration: { tone: "blue", icon: Home, accent: "#1B4F8A", soft: "#E8F1FA" },
};

type QueueKind = "all" | "payments" | "members" | "content";

function matchesKind(item: AdminDashboardPendingAction, kind: QueueKind) {
  if (kind === "payments") return item.type.includes("payment") || item.type === "amenity_review" || item.type === "booking";
  if (kind === "members") return item.type.includes("member") || item.type === "unit_registration" || item.type === "community_admin";
  if (kind === "content") return item.type === "notice" || item.type === "event" || item.type === "alert" || item.type === "post";
  return true;
}

function rowGroupKey(item: AdminDashboardPendingAction) {
  return `${item.type}\u0000${item.title}`;
}

function CompactUnitLinks({ action }: { action: AdminDashboardPendingAction }) {
  const units = action.units ?? [];
  if (units.length === 0) {
    if (!action.utility_bill_url) return null;
    return (
      <a
        href={action.utility_bill_url}
        target="_blank"
        rel="noreferrer"
        className="font-semibold text-[#1B4F8A] underline decoration-[#1B4F8A]/35 underline-offset-2 hover:decoration-[#1B4F8A]"
      >
        View bill
      </a>
    );
  }
  const links = units.flatMap((unit, index) =>
    (unit.documents ?? []).map((doc) => (
      <a
        key={`${unit.unit_number}-${doc.kind}-${index}`}
        href={doc.file_url}
        target="_blank"
        rel="noreferrer"
        className="font-semibold text-[#1B4F8A] underline decoration-[#1B4F8A]/35 underline-offset-2 hover:decoration-[#1B4F8A]"
      >
        Unit {unit.unit_number}
      </a>
    )),
  );
  if (links.length === 0) return null;
  return <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">{links}</span>;
}

function QueueActions({
  action,
  busy,
  canInline,
  onApprove,
  onReject,
}: {
  action: AdminDashboardPendingAction;
  busy: boolean;
  canInline: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
      {canInline ? (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={onReject}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E3EDF5] bg-white px-2 text-[10px] font-semibold text-slate-600 hover:border-rose-200 hover:text-rose-700 disabled:opacity-50 sm:px-2.5"
          >
            <X className="h-3.5 w-3.5 sm:hidden" strokeWidth={2.25} aria-hidden />
            <span className="hidden sm:inline">Decline</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onApprove}
            className="inline-flex h-7 items-center gap-1 rounded-full bg-[#14B8A6] px-2 text-[10.5px] font-semibold text-white shadow-[0_6px_14px_-8px_rgba(15,118,110,0.9)] transition-colors hover:bg-[#0F766E] disabled:opacity-50 sm:px-2.5"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />
            <span className="hidden sm:inline">Approve</span>
          </button>
        </>
      ) : null}
      <Link
        href={action.action_href}
        className="inline-flex h-7 items-center gap-0.5 rounded-full border border-[#CFF7F1] bg-[#F0FDFA] px-2 text-[10px] font-semibold text-[#0F766E] hover:bg-[#E6FCF8] sm:px-2.5"
      >
        Open
        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden />
      </Link>
    </div>
  );
}

function ReviewRow({
  action,
  relTime,
  busy,
  canInline,
  onApprove,
  onReject,
  rowVariant = "solo",
}: {
  action: AdminDashboardPendingAction;
  relTime: string;
  busy: boolean;
  canInline: boolean;
  onApprove: () => void;
  onReject: () => void;
  rowVariant?: "solo" | "batch-lead" | "batch-child";
}) {
  const foldTitle = rowVariant === "batch-child";
  const inBatch = rowVariant !== "solo";
  const meta = TYPE_META[action.type] ?? { tone: "slate" as const, icon: FileText, accent: "#64748B", soft: "#F8FAFC" };
  const Icon = meta.icon;
  const title = formatPhonesInText(action.title) || action.title;
  const who = formatPhonesInText(action.subtitle) || action.subtitle;
  const detail = formatPhonesInText(action.detail ?? "") || action.detail;
  const typeClass = actionTypeStyle(action.type);
  const typeLabel = actionTypeLabel(action.type);

  return (
    <article
      className={`nl-review-row group ${foldTitle ? "nl-review-row--folded" : ""} ${inBatch ? "nl-review-row--batch" : ""}`}
      style={{ ["--review-accent" as string]: meta.accent }}
    >
      <span className="nl-review-row-accent" aria-hidden />
      {!inBatch ? (
        <span className="nl-review-row-icon" style={{ background: meta.soft, color: meta.accent }}>
          <Icon className="h-3.5 w-3.5" strokeWidth={2.15} aria-hidden />
        </span>
      ) : null}

      <div className="nl-review-row-body min-w-0 flex-1">
        <div className="mb-0.5 flex items-center justify-between gap-2 sm:hidden">
          {rowVariant === "solo" ? (
            <span className={`shrink-0 ${typeClass} !px-1.5 !py-0.5 !text-[9px] !font-bold`}>{typeLabel}</span>
          ) : null}
          <time className="text-[10px] font-medium tabular-nums text-slate-400" dateTime={action.created_at}>
            {relTime}
          </time>
        </div>
        <div className="flex min-w-0 items-center gap-x-2 gap-y-0.5">
          {rowVariant === "solo" ? (
            <span className={`hidden shrink-0 sm:inline-flex ${typeClass} !px-1.5 !py-0.5 !text-[9px] !font-bold`}>
              {typeLabel}
            </span>
          ) : null}
          <p className="min-w-0 truncate text-[12px] leading-tight text-[#0A2A43] sm:text-[13px]">
            {rowVariant === "solo" ? (
              <>
                <span className="font-semibold">{title}</span>
                {who ? (
                  <>
                    <span className="mx-1.5 text-slate-300" aria-hidden>
                      ·
                    </span>
                    <span className="font-medium text-slate-600">{who}</span>
                  </>
                ) : null}
              </>
            ) : rowVariant === "batch-lead" ? (
              <>
                <span className="font-semibold">{who || title}</span>
                {detail ? (
                  <>
                    <span className="mx-1.5 text-slate-300" aria-hidden>
                      ·
                    </span>
                    <span className="font-medium text-slate-500">{detail}</span>
                  </>
                ) : null}
              </>
            ) : (
              <span className="font-medium text-slate-700">
                <span className="mr-1 text-slate-300" aria-hidden>
                  ↳
                </span>
                {who || title}
                {detail ? (
                  <>
                    <span className="mx-1.5 text-slate-300" aria-hidden>
                      ·
                    </span>
                    <span className="text-slate-500">{detail}</span>
                  </>
                ) : null}
              </span>
            )}
          </p>
        </div>
        {rowVariant === "solo" && (detail || action.units?.length || action.utility_bill_url) ? (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] leading-snug text-slate-500">
            {detail ? <span className="truncate">{detail}</span> : null}
            <CompactUnitLinks action={action} />
          </p>
        ) : null}
      </div>

      <time className="nl-review-row-time hidden w-[4.5rem] shrink-0 text-right sm:block" dateTime={action.created_at}>
        {relTime}
      </time>

      <QueueActions
        action={action}
        busy={busy}
        canInline={canInline}
        onApprove={onApprove}
        onReject={onReject}
      />
    </article>
  );
}

const FILTER_TABS: { key: QueueKind; label: string; icon: typeof Inbox }[] = [
  { key: "all", label: "All", icon: Layers },
  { key: "payments", label: "Payments", icon: Wallet },
  { key: "members", label: "Members", icon: Users },
  { key: "content", label: "Content", icon: FileText },
];

export const ADMIN_REVIEW_QUEUE_ID = "review-queue";

const CLUSTERS_PER_PAGE = 5;
const AVATAR_TINTS = ["#14B8A6", "#1B4F8A", "#F59E0B", "#0F766E", "#2E6BAE"];

function initials(name: string) {
  const parts = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function AvatarStack({ names }: { names: string[] }) {
  return (
    <span className="flex -space-x-2" aria-hidden>
      {names.slice(0, 3).map((name, index) => (
        <span
          key={`${name}-${index}`}
          className="grid h-7 w-7 place-items-center rounded-full text-[9.5px] font-bold text-white ring-2 ring-white"
          style={{ background: AVATAR_TINTS[index % AVATAR_TINTS.length] }}
        >
          {initials(name)}
        </span>
      ))}
      {names.length > 3 ? (
        <span className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-[9.5px] font-bold text-slate-500 ring-2 ring-white">
          +{names.length - 3}
        </span>
      ) : null}
    </span>
  );
}

export default function ReviewQueueSection({
  items,
  relTime,
  inlineTypes,
  actionId,
  onApprove,
  onReject,
}: {
  items: AdminDashboardPendingAction[];
  relTime: (ts: string) => string;
  inlineTypes: Set<AdminDashboardPendingAction["type"]>;
  actionId: number | null;
  onApprove: (action: AdminDashboardPendingAction) => void;
  onReject: (action: AdminDashboardPendingAction) => void;
}) {
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState<QueueKind>("all");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const counts = useMemo(
    () => ({
      all: items.length,
      payments: items.filter((item) => matchesKind(item, "payments")).length,
      members: items.filter((item) => matchesKind(item, "members")).length,
      content: items.filter((item) => matchesKind(item, "content")).length,
    }),
    [items],
  );
  const filtered = useMemo(() => items.filter((item) => matchesKind(item, kind)), [items, kind]);

  const clusters = useMemo(() => {
    const byKey = new Map<string, { key: string; lead: AdminDashboardPendingAction; items: AdminDashboardPendingAction[] }>();
    for (const item of filtered) {
      const key = rowGroupKey(item);
      const group = byKey.get(key);
      if (group) group.items.push(item);
      else byKey.set(key, { key, lead: item, items: [item] });
    }
    return [...byKey.values()];
  }, [filtered]);

  const lastPage = Math.max(1, Math.ceil(clusters.length / CLUSTERS_PER_PAGE));
  const safePage = Math.min(page, lastPage);
  const pageClusters = clusters.slice((safePage - 1) * CLUSTERS_PER_PAGE, safePage * CLUSTERS_PER_PAGE);

  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section
      id={ADMIN_REVIEW_QUEUE_ID}
      className="scroll-mt-20 overflow-hidden rounded-[1.35rem] border border-[#E6EFF5] bg-white shadow-[0_18px_40px_-30px_rgba(10,42,67,0.35)]"
    >
      <header className="flex flex-col gap-3 border-b border-[#EEF3F7] bg-gradient-to-r from-[#FAFDFC] to-[#F7FAFD] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#E8F1FA] to-[#ECFDF9] text-[#1B4F8A] ring-1 ring-inset ring-[#D3E3F3]">
            <Inbox className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden />
          </span>
          <div>
            <h3 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-[#0A2A43]">
              Review queue
              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ring-inset ${
                  filtered.length > 0 ? "bg-amber-50 text-amber-700 ring-amber-100" : "bg-emerald-50 text-emerald-700 ring-emerald-100"
                }`}
              >
                {filtered.length > 0 ? `${filtered.length} waiting` : "Clear"}
              </span>
            </h3>
            <p className="text-[12px] text-slate-500">Decisions waiting on you, grouped by item</p>
          </div>
        </div>
        <div className="-mx-1 flex gap-1 overflow-x-auto rounded-full bg-[#F1F6F9] p-1 [scrollbar-width:none]" role="tablist" aria-label="Filter queue">
          {FILTER_TABS.map(({ key, label, icon: Icon }) => {
            const active = kind === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setKind(key);
                  setPage(1);
                }}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-all duration-200 ${
                  active ? "bg-white text-[#0A2A43] shadow-[0_4px_12px_-6px_rgba(10,42,67,0.35)]" : "text-slate-500 hover:text-[#0A2A43]"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-[#0F766E]" : ""}`} strokeWidth={2.1} aria-hidden />
                {label}
                <span className={`rounded-full px-1.5 text-[10.5px] tabular-nums ${active ? "bg-[#ECFDF9] text-[#0F766E]" : "text-slate-400"}`}>
                  {counts[key]}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      {filtered.length === 0 ? (
        <div className="flex items-center gap-3 px-6 py-6">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100">
            <CheckCircle2 className="h-5 w-5" strokeWidth={2} aria-hidden />
          </span>
          <div>
            <p className="text-[13px] font-semibold text-[#0A2A43]">Nothing needs your attention</p>
            <p className="text-[12px] text-slate-500">New payments, members and posts will land here.</p>
          </div>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-[#F1F5F8]">
            {pageClusters.map((cluster) => {
              const meta = TYPE_META[cluster.lead.type] ?? { tone: "slate" as const, icon: FileText, accent: "#64748B", soft: "#F8FAFC" };
              const TypeIcon = meta.icon;
              const multi = cluster.items.length > 1;
              const expanded = open.has(cluster.key);
              const names = cluster.items.map((item) => formatPhonesInText(item.subtitle) || item.subtitle || item.title);
              const newest = cluster.items.reduce((a, b) => (new Date(b.created_at) > new Date(a.created_at) ? b : a));

              if (!multi) {
                const action = cluster.lead;
                const who = formatPhonesInText(action.subtitle) || action.subtitle;
                const detail = formatPhonesInText(action.detail ?? "") || action.detail;
                return (
                  <li key={cluster.key} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-[#FAFCFD] sm:px-6">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1 ring-inset ring-black/5" style={{ background: meta.soft, color: meta.accent }}>
                      <TypeIcon className="h-4 w-4" strokeWidth={2.1} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{actionTypeLabel(action.type)}</span>
                      <span className="block truncate text-[13px] text-[#0A2A43]">
                        <span className="font-semibold">{who || formatPhonesInText(action.title) || action.title}</span>
                        {detail ? <span className="text-slate-500"> · {detail}</span> : null}
                      </span>
                      {action.units?.length || action.utility_bill_url ? (
                        <span className="mt-0.5 block text-[11px]">
                          <CompactUnitLinks action={action} />
                        </span>
                      ) : null}
                    </span>
                    <span className="hidden w-16 shrink-0 text-right text-[11px] tabular-nums text-slate-400 sm:block">{relTime(action.created_at)}</span>
                    <QueueActions
                      action={action}
                      busy={actionId === action.id}
                      canInline={inlineTypes.has(action.type)}
                      onApprove={() => onApprove(action)}
                      onReject={() => onReject(action)}
                    />
                  </li>
                );
              }

              return (
                <li key={cluster.key}>
                  <div className={`flex items-center gap-3 px-5 py-3 transition-colors sm:px-6 ${expanded ? "bg-[#FAFCFD]" : "hover:bg-[#FAFCFD]"}`}>
                    <button
                      type="button"
                      onClick={() => toggle(cluster.key)}
                      aria-expanded={expanded}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1 ring-inset ring-black/5" style={{ background: meta.soft, color: meta.accent }}>
                        <TypeIcon className="h-4 w-4" strokeWidth={2.1} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{actionTypeLabel(cluster.lead.type)}</span>
                        <span className="block truncate text-[13px] font-semibold text-[#0A2A43]">
                          {formatPhonesInText(cluster.lead.title) || cluster.lead.title}
                        </span>
                      </span>
                      <span className="hidden items-center gap-2.5 md:flex">
                        <AvatarStack names={names} />
                        <span className="max-w-[13rem] truncate text-[11.5px] text-slate-500">
                          {names.slice(0, 2).join(", ")}
                          {names.length > 2 ? ` +${names.length - 2}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-amber-700 ring-1 ring-inset ring-amber-100">
                        {cluster.items.length} waiting
                      </span>
                      <span className="hidden w-16 shrink-0 text-right text-[11px] tabular-nums text-slate-400 sm:block">{relTime(newest.created_at)}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-300 ${expanded ? "rotate-180 text-[#0F766E]" : ""}`}
                        strokeWidth={2.4}
                        aria-hidden
                      />
                    </button>
                    <Link
                      href={cluster.lead.action_href}
                      className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-full border border-[#CFF7F1] bg-[#F0FDFA] px-2.5 text-[10.5px] font-semibold text-[#0F766E] transition-colors hover:bg-[#E6FCF8]"
                    >
                      Open
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden />
                    </Link>
                  </div>
                  <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <div className="overflow-hidden">
                      <div className="nl-review-cluster-rows ml-[3.75rem] mr-3 border-l-2 border-[#EEF3F7] pb-2 pl-2 sm:ml-[4.25rem]">
                        {cluster.items.map((action) => (
                          <ReviewRow
                            key={`${action.type}-${action.id}`}
                            action={action}
                            relTime={relTime(action.created_at)}
                            busy={actionId === action.id}
                            canInline={inlineTypes.has(action.type)}
                            onApprove={() => onApprove(action)}
                            onReject={() => onReject(action)}
                            rowVariant="batch-lead"
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <footer className="flex items-center justify-between gap-3 border-t border-[#EEF3F7] px-5 py-3 sm:px-6">
            <p className="text-[12px] text-slate-500">
              <span className="font-semibold tabular-nums text-[#0A2A43]">{filtered.length}</span> item{filtered.length === 1 ? "" : "s"} in{" "}
              <span className="font-semibold tabular-nums text-[#0A2A43]">{clusters.length}</span> group{clusters.length === 1 ? "" : "s"}
            </p>
            {lastPage > 1 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(safePage - 1)}
                  className="h-8 rounded-full border border-[#E3ECF3] px-3 text-[12px] font-semibold text-[#0A2A43] transition-colors hover:bg-[#F6FAFC] disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="min-w-[3rem] text-center text-[12px] font-semibold tabular-nums text-slate-500">
                  {safePage} / {lastPage}
                </span>
                <button
                  type="button"
                  disabled={safePage >= lastPage}
                  onClick={() => setPage(safePage + 1)}
                  className="h-8 rounded-full border border-[#E3ECF3] px-3 text-[12px] font-semibold text-[#0A2A43] transition-colors hover:bg-[#F6FAFC] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            ) : null}
          </footer>
        </>
      )}
    </section>
  );
}
