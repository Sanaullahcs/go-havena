"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight,
  Check,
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

const QUEUE_PAGE_SIZE = 8;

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
            className="inline-flex h-7 items-center gap-1 rounded-full bg-[#1B4F8A] px-2 text-[10px] font-semibold text-white hover:bg-[#163E6E] disabled:opacity-50 sm:px-2.5"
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
  const lastPage = Math.max(1, Math.ceil(filtered.length / QUEUE_PAGE_SIZE));

  useEffect(() => {
    if (page > lastPage) setPage(lastPage);
  }, [page, lastPage]);

  const pageItems = useMemo(() => {
    const start = (page - 1) * QUEUE_PAGE_SIZE;
    return filtered.slice(start, start + QUEUE_PAGE_SIZE);
  }, [filtered, page]);

  const clusters = useMemo(() => {
    const groups: { key: string; lead: AdminDashboardPendingAction; items: AdminDashboardPendingAction[] }[] = [];
    for (const item of pageItems) {
      const key = rowGroupKey(item);
      const tail = groups[groups.length - 1];
      if (tail && tail.key === key) {
        tail.items.push(item);
      } else {
        groups.push({ key, lead: item, items: [item] });
      }
    }
    return groups;
  }, [pageItems]);

  const rangeStart = filtered.length === 0 ? 0 : (page - 1) * QUEUE_PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * QUEUE_PAGE_SIZE, filtered.length);

  return (
    <section id={ADMIN_REVIEW_QUEUE_ID} className="nl-review-queue scroll-mt-20 shadow-none">
      <header className="nl-review-queue-head nl-review-queue-head--compact">
        <div className="nl-review-queue-titlebar">
          <Inbox className="h-4 w-4 shrink-0 text-[#1B4F8A]" strokeWidth={2} aria-hidden />
          <h3 className="text-sm font-semibold tracking-tight text-[#0A2A43]">Review queue</h3>
          <span
            className={
              filtered.length > 0 ? "nl-review-queue-count nl-review-queue-count--inline" : "nl-review-queue-count nl-review-queue-count--clear nl-review-queue-count--inline"
            }
          >
            {filtered.length > 0 ? `${filtered.length} waiting` : "Clear"}
          </span>
        </div>
        <div className="nl-review-queue-tabs nl-review-queue-tabs--compact" role="tablist" aria-label="Filter queue">
          {FILTER_TABS.map(({ key, label, icon: Icon }) => {
            const active = kind === key;
            const count = counts[key];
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
                className={active ? "nl-review-queue-tab nl-review-queue-tab--active" : "nl-review-queue-tab"}
              >
                <Icon className="h-3 w-3 shrink-0 opacity-80" strokeWidth={2.1} aria-hidden />
                {label}
                <span className="tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      </header>

      {filtered.length === 0 ? (
        <div className="nl-review-queue-empty">
          <div className="nl-review-queue-empty-art" aria-hidden>
            <CheckCircle2 className="h-5 w-5 text-[#14B8A6]" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0A2A43]">Nothing needs your attention</p>
            <p className="mt-0.5 text-[12px] text-slate-500">New payments, members, and posts will land here.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="nl-review-queue-list">
            {clusters.map((cluster) => {
              const meta = TYPE_META[cluster.lead.type] ?? {
                tone: "slate" as const,
                icon: FileText,
                accent: "#64748B",
                soft: "#F8FAFC",
              };
              const TypeIcon = meta.icon;
              const multi = cluster.items.length > 1;
              return (
                <article key={`${cluster.key}-${cluster.lead.id}`} className="nl-review-cluster">
                  {multi ? (
                    <div className="nl-review-cluster-head" style={{ ["--review-accent" as string]: meta.accent }}>
                      <span className="nl-review-cluster-icon" style={{ background: meta.soft, color: meta.accent }}>
                        <TypeIcon className="h-4 w-4" strokeWidth={2.1} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">
                          {actionTypeLabel(cluster.lead.type)}
                        </p>
                        <p className="truncate text-[13px] font-semibold text-[#0A2A43]">
                          {formatPhonesInText(cluster.lead.title) || cluster.lead.title}
                        </p>
                      </div>
                      <span className="nl-review-cluster-count tabular-nums">{cluster.items.length}×</span>
                    </div>
                  ) : null}
                  <div className={multi ? "nl-review-cluster-rows" : "nl-review-cluster-rows nl-review-cluster-rows--solo"}>
                    {cluster.items.map((action, index) => (
                      <ReviewRow
                        key={`${action.type}-${action.id}`}
                        action={action}
                        relTime={relTime(action.created_at)}
                        busy={actionId === action.id}
                        canInline={inlineTypes.has(action.type)}
                        onApprove={() => onApprove(action)}
                        onReject={() => onReject(action)}
                        rowVariant={multi ? (index === 0 ? "batch-lead" : "batch-child") : "solo"}
                      />
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
          <footer className="nl-review-queue-foot">
            <p className="text-[12px] text-slate-500">
              Showing <span className="font-semibold tabular-nums text-[#0A2A43]">{rangeStart}–{rangeEnd}</span> of{" "}
              <span className="font-semibold tabular-nums text-[#0A2A43]">{filtered.length}</span>
            </p>
            {lastPage > 1 ? (
              <div className="nl-review-queue-pager">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                  className="nl-review-queue-page-btn"
                >
                  Previous
                </button>
                <span className="min-w-[3.25rem] text-center text-[12px] font-semibold tabular-nums text-[#0A2A43]">
                  {page} / {lastPage}
                </span>
                <button
                  type="button"
                  disabled={page >= lastPage}
                  onClick={() => setPage((current) => current + 1)}
                  className="nl-review-queue-page-btn"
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