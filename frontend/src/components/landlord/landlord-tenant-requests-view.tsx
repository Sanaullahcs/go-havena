"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Clock3, Inbox, MoreHorizontal, Search, UserRound, X } from "lucide-react";
import { apiError } from "@/lib/api/client";
import { confirmAction, confirmRejectWithReason, toastError, toastSuccess } from "@/lib/alert";
import {
  decideLandlordAdvisory,
  fetchLandlordTenantRequests,
  type LandlordTenantRequest,
  type LandlordTenantRequestSummary,
} from "@/lib/api/landlord";
import { LandlordTablePager, pageSlice } from "@/components/landlord/table-pager";

const EMPTY_SUMMARY: LandlordTenantRequestSummary = {
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
};

type StatusFilter = "all" | "pending" | "approved" | "rejected";

const STATUS = {
  pending: { label: "Pending", className: "bg-amber-50 text-amber-800", dot: "bg-amber-400" },
  approved: { label: "Approved", className: "bg-[#E7F8F4] text-[#0F766E]", dot: "bg-emerald-500" },
  rejected: { label: "Rejected", className: "bg-rose-50 text-rose-700", dot: "bg-rose-500" },
} as const;

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

function residentName(request: LandlordTenantRequest) {
  return request.display_name?.trim() || request.email || "Resident";
}

function formatRequestDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function statusOf(status: string) {
  if (status === "approved" || status === "rejected") return STATUS[status];
  return STATUS.pending;
}

function MetricCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-slate-100 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-[1.7rem] font-bold leading-none tabular-nums tracking-tight text-slate-900">{value}</p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F8F4] text-[#0F766E]">
          {icon}
        </span>
      </div>
      <p className="mt-3 text-[12px] text-slate-400">{hint}</p>
    </article>
  );
}

function FilterMenu({
  label,
  valueLabel,
  open,
  onToggle,
  children,
}: {
  label: string;
  valueLabel: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={onToggle}
        className={`inline-flex h-9 min-w-[9.5rem] items-center justify-between gap-2 rounded-xl border bg-white px-3 text-[13px] font-medium text-slate-700 transition ${
          open ? "border-[#99F6E4] ring-2 ring-[#CCFBF1]" : "border-slate-200 hover:border-slate-300"
        }`}
      >
        <span className="truncate">{valueLabel}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition duration-150 ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        role="listbox"
        aria-label={label}
        className={`absolute right-0 top-[calc(100%+6px)] z-30 max-h-64 w-52 origin-top-right overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-[0_12px_32px_rgba(15,23,42,0.1)] transition duration-150 ${
          open ? "visible scale-100 opacity-100" : "invisible scale-95 opacity-0"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-slate-100 py-2.5 first:border-t-0">
      <dt className="text-[12px] text-slate-400">{label}</dt>
      <dd className="min-w-0 text-right text-[13px] font-semibold text-slate-800">{value}</dd>
    </div>
  );
}

export function LandlordTenantRequestsView({
  communityId,
  onDecided,
}: {
  communityId?: number;
  onDecided?: () => void;
}) {
  const [requests, setRequests] = useState<LandlordTenantRequest[]>([]);
  const [summary, setSummary] = useState<LandlordTenantRequestSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [unitFilter, setUnitFilter] = useState("all");
  const [openFilter, setOpenFilter] = useState<"status" | "unit" | null>(null);
  const [page, setPage] = useState(1);
  const [menu, setMenu] = useState<{ id: number; top: number; left: number; above: boolean } | null>(null);
  const [viewing, setViewing] = useState<LandlordTenantRequest | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await fetchLandlordTenantRequests(communityId);
      setRequests(result.requests);
      setSummary(result.summary);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  }, [communityId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const units = useMemo(() => {
    const numbers = Array.from(new Set(requests.map((request) => request.unit_number).filter(Boolean)));
    return numbers.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [requests]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return requests.filter((request) => {
      if (statusFilter !== "all" && request.status !== statusFilter) return false;
      if (unitFilter !== "all" && request.unit_number !== unitFilter) return false;
      if (!needle) return true;
      const name = residentName(request).toLowerCase();
      return name.includes(needle) || request.email.toLowerCase().includes(needle) || request.unit_number.toLowerCase().includes(needle);
    });
  }, [requests, query, statusFilter, unitFilter]);

  const rows = pageSlice(visible, page);
  const menuRow = requests.find((request) => request.id === menu?.id) ?? null;

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter, unitFilter, communityId]);

  useEffect(() => {
    if (!openFilter) return;
    function onPointer(event: MouseEvent) {
      if (filterRef.current?.contains(event.target as Node)) return;
      setOpenFilter(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenFilter(null);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [openFilter]);

  useEffect(() => {
    if (!menu && !viewing) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenu(null);
      setViewing(null);
    }
    function onPointer(event: MouseEvent) {
      if (!menu) return;
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-row-menu]")) return;
      setMenu(null);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [menu, viewing]);

  function openMenu(request: LandlordTenantRequest, button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    const above = window.innerHeight - rect.bottom < 160;
    setMenu((current) =>
      current?.id === request.id
        ? null
        : { id: request.id, top: above ? rect.top - 6 : rect.bottom + 6, left: rect.right, above },
    );
  }

  async function approve(request: LandlordTenantRequest) {
    const result = await confirmAction({
      title: "Accept this request?",
      text: `Accept ${residentName(request)} for unit ${request.unit_number}? The community admin still makes the final membership decision.`,
      confirmText: "Accept",
      color: "green",
    });
    if (!result.isConfirmed) return;
    setBusyId(request.id);
    try {
      await decideLandlordAdvisory(request.id, "approved");
      toastSuccess("Request accepted");
      setViewing(null);
      await load();
      onDecided?.();
    } catch (err) {
      toastError(apiError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function reject(request: LandlordTenantRequest) {
    const result = await confirmRejectWithReason({
      title: `Reject ${residentName(request)}?`,
      text: `Unit ${request.unit_number}. The community admin will see this reason.`,
      confirmText: "Reject",
      maxLength: 2000,
    });
    if (!result.isConfirmed || typeof result.value !== "string") return;
    setBusyId(request.id);
    try {
      await decideLandlordAdvisory(request.id, "rejected", result.value);
      toastSuccess("Request rejected");
      setViewing(null);
      await load();
      onDecided?.();
    } catch (err) {
      toastError(apiError(err));
    } finally {
      setBusyId(null);
    }
  }

  const statusLabel = STATUS_FILTERS.find((item) => item.value === statusFilter)?.label ?? "All statuses";
  const unitLabel = unitFilter === "all" ? "All units" : `Unit ${unitFilter}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-[1.35rem]">Tenant Requests</h1>
        <p className="mt-1 text-[13px] text-slate-500">Residents who asked to join a unit you own.</p>
      </div>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard label="Total requests" value={loading ? "—" : String(summary.total)} hint="Resident requests on your units" icon={<Inbox className="h-[18px] w-[18px]" />} />
        <MetricCard label="Pending requests" value={loading ? "—" : String(summary.pending)} hint="Waiting for your decision" icon={<Clock3 className="h-[18px] w-[18px]" />} />
        <MetricCard label="Approved requests" value={loading ? "—" : String(summary.approved)} hint="You accepted these residents" icon={<Check className="h-[18px] w-[18px]" />} />
        <MetricCard label="Rejected requests" value={loading ? "—" : String(summary.rejected)} hint="You declined these requests" icon={<X className="h-[18px] w-[18px]" />} />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">Incoming requests</h2>
            <p className="text-[12px] text-slate-400">
              {visible.length === requests.length
                ? "The community admin still approves membership."
                : `${visible.length} of ${requests.length} requests`}
            </p>
          </div>
          <div ref={filterRef} className="flex flex-wrap items-center gap-2">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setMenu(null);
                }}
                placeholder="Search resident or unit"
                className="h-9 w-56 rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-[13px] text-slate-800 outline-none transition focus:border-[#99F6E4] focus:bg-white focus:ring-2 focus:ring-[#CCFBF1]"
              />
            </label>
            <FilterMenu
              label="Filter by unit"
              valueLabel={unitLabel}
              open={openFilter === "unit"}
              onToggle={() => setOpenFilter((current) => (current === "unit" ? null : "unit"))}
            >
              <FilterOption
                selected={unitFilter === "all"}
                label="All units"
                onClick={() => {
                  setUnitFilter("all");
                  setMenu(null);
                  setOpenFilter(null);
                }}
              />
              {units.map((unit) => (
                <FilterOption
                  key={unit}
                  selected={unitFilter === unit}
                  label={unit}
                  onClick={() => {
                    setUnitFilter(unit);
                    setMenu(null);
                    setOpenFilter(null);
                  }}
                />
              ))}
            </FilterMenu>
            <FilterMenu
              label="Filter by status"
              valueLabel={statusLabel}
              open={openFilter === "status"}
              onToggle={() => setOpenFilter((current) => (current === "status" ? null : "status"))}
            >
              {STATUS_FILTERS.map((item) => (
                <FilterOption
                  key={item.value}
                  selected={statusFilter === item.value}
                  label={item.label}
                  dot={item.value === "all" ? "bg-slate-300" : STATUS[item.value].dot}
                  onClick={() => {
                    setStatusFilter(item.value);
                    setMenu(null);
                    setOpenFilter(null);
                  }}
                />
              ))}
            </FilterMenu>
          </div>
        </div>

        {loading ? (
          <p className="px-5 py-12 text-center text-[13px] text-slate-400">Loading requests…</p>
        ) : error ? (
          <div className="px-5 py-12 text-center">
            <p className="text-[13px] text-rose-600">{error}</p>
            <button type="button" onClick={() => { setLoading(true); void load(); }} className="mt-3 text-[13px] font-semibold text-[#0F766E]">
              Try again
            </button>
          </div>
        ) : requests.length === 0 ? (
          <p className="px-5 py-12 text-center text-[13px] text-slate-400">
            No resident requests yet. New requests for your units will show up here.
          </p>
        ) : visible.length === 0 ? (
          <p className="px-5 py-12 text-center text-[13px] text-slate-400">No requests match this search.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[820px] w-full text-left">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                  <th className="px-5 py-2.5 font-semibold">Resident</th>
                  <th className="px-5 py-2.5 font-semibold">Unit</th>
                  <th className="px-5 py-2.5 font-semibold">Request date</th>
                  <th className="px-5 py-2.5 font-semibold">Status</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((request) => {
                  const tone = statusOf(request.status);
                  return (
                    <tr key={request.id} className="border-t border-slate-100">
                      <td className="px-5 py-3.5">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E7F8F4] text-[#0F766E]">
                            <UserRound className="h-4 w-4" strokeWidth={2} />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[14px] font-semibold text-slate-900">{residentName(request)}</span>
                            <span className="block truncate text-[12px] text-slate-400">{request.email}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-[14px] font-semibold text-slate-800">{request.unit_number}</td>
                      <td className="px-5 py-3.5 text-[13px] tabular-nums text-slate-600">{formatRequestDate(request.created_at)}</td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tone.className}`}>
                          {tone.label}
                        </span>
                        {request.status === "rejected" && request.rejection_reason ? (
                          <p className="mt-1 max-w-[220px] truncate text-[12px] text-slate-400" title={request.rejection_reason}>
                            {request.rejection_reason}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          data-row-menu
                          aria-label={`Actions for ${residentName(request)}`}
                          aria-expanded={menu?.id === request.id}
                          disabled={busyId === request.id}
                          onClick={(event) => openMenu(request, event.currentTarget)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {visible.length > 0 ? (
          <LandlordTablePager
            page={page}
            total={visible.length}
            onPageChange={(next) => {
              setMenu(null);
              setPage(next);
            }}
          />
        ) : null}
      </section>

      {menu && menuRow ? (
        <div
          ref={menuRef}
          role="menu"
          className={`fixed z-50 w-44 -translate-x-full rounded-xl border border-slate-200 bg-white py-1 shadow-lg ${menu.above ? "-translate-y-full" : ""}`}
          style={{ top: menu.top, left: menu.left }}
        >
          <MenuItem
            label="View details"
            onClick={() => {
              setViewing(menuRow);
              setMenu(null);
            }}
          />
          {menuRow.status === "pending" && !menuRow.admin_invited ? (
            <>
              <MenuItem
                label="Approve"
                disabled={busyId === menuRow.id}
                onClick={() => {
                  setMenu(null);
                  void approve(menuRow);
                }}
              />
              <MenuItem
                label="Reject"
                disabled={busyId === menuRow.id}
                danger
                onClick={() => {
                  setMenu(null);
                  void reject(menuRow);
                }}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {viewing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setViewing(null)}>
          <div
            role="dialog"
            aria-labelledby="tenant-request-detail-title"
            className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            {viewing.admin_invited ? (
              <span className="absolute right-5 top-5 rounded-full bg-[#E7F8F4] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#0F766E]">
                Admin Invited
              </span>
            ) : null}
            <div className="flex items-start justify-between gap-3">
              <div className={viewing.admin_invited ? "pr-28" : undefined}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Tenant request</p>
                <h3 id="tenant-request-detail-title" className="mt-1 text-lg font-semibold text-slate-900">
                  {residentName(viewing)}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setViewing(null)}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 ${viewing.admin_invited ? "mt-7" : ""}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-4">
              <DetailRow label="Email" value={viewing.email} />
              <DetailRow label="Unit" value={viewing.unit_number} />
              <DetailRow label="Request date" value={formatRequestDate(viewing.created_at)} />
              <DetailRow
                label="Status"
                value={
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusOf(viewing.status).className}`}>
                    {statusOf(viewing.status).label}
                  </span>
                }
              />
              {viewing.status === "rejected" && viewing.rejection_reason ? (
                <DetailRow label="Reason" value={<span className="font-medium text-slate-600">{viewing.rejection_reason}</span>} />
              ) : null}
            </dl>
            <p className="mt-4 text-[12px] leading-relaxed text-slate-400">
              {viewing.admin_invited
                ? "Invited by the community admin. Landlord approval is not required."
                : "The community admin still makes the final membership decision."}
            </p>
            {viewing.status === "pending" && !viewing.admin_invited ? (
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busyId === viewing.id}
                  onClick={() => void reject(viewing)}
                  className="rounded-xl border border-rose-200 px-3.5 py-2 text-[13px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busyId === viewing.id}
                  onClick={() => void approve(viewing)}
                  className="rounded-xl bg-[#0F766E] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#0D6B64] disabled:opacity-50"
                >
                  Approve
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function FilterOption({
  selected,
  label,
  dot,
  onClick,
}: {
  selected: boolean;
  label: string;
  dot?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
        selected ? "bg-[#E7F8F4] font-semibold text-[#0F766E]" : "font-medium text-slate-700 hover:bg-slate-50"
      }`}
    >
      {dot ? <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} /> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {selected ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
    </button>
  );
}

function MenuItem({
  label,
  onClick,
  disabled = false,
  danger = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`block w-full px-3 py-2 text-left text-[13px] font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-300 ${
        danger && !disabled ? "text-rose-700" : "text-slate-700"
      }`}
    >
      {label}
    </button>
  );
}
