"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ChevronDown, CircleCheck, Clock3, Home, MoreHorizontal, Receipt, Wallet, X } from "lucide-react";
import type {
  LandlordBillItem,
  LandlordDashboardStats,
  LandlordPortfolioPayload,
  LandlordPortfolioUnit,
} from "@/lib/api/landlord";
import { LandlordTablePager, pageSlice } from "@/components/landlord/table-pager";

const EMPTY_STATS: LandlordDashboardStats = {
  total_owned_units: 0,
  rented_units: 0,
  vacant_units: 0,
  self_occupied_units: 0,
  tenant_status: {
    is_also_tenant: false,
    summary: "",
    resident_unit_numbers: [],
  },
};

const PAID_STATUSES = new Set(["paid", "acknowledged"]);

const OCCUPANCY = {
  live_here: { label: "Living in", className: "bg-emerald-50 text-emerald-800" },
  rented: { label: "Rented", className: "bg-amber-50 text-amber-800" },
  vacant: { label: "Vacant", className: "bg-slate-100 text-slate-600" },
  billing_contact: { label: "Living in", className: "bg-emerald-50 text-emerald-800" },
} as const;

const RELATIONSHIP = {
  owner: { label: "Owner", className: "bg-[#E7F8F4] text-[#0F766E]" },
  tenant: { label: "Tenant", className: "bg-sky-50 text-sky-800" },
} as const;

type BillRow = {
  key: string;
  unitId: number;
  unitNumber: string;
  relationshipLabel: string;
  relationshipClass: string;
  occupancyLabel: string;
  occupancyClass: string;
  residentLine: string;
  bill: LandlordBillItem | null;
  paid: boolean;
  billingName: string;
  billingEmail: string;
  isYou: boolean;
};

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

function money(amount?: string | null) {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value)) return "0.00";
  return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function isPaidStatus(status?: string | null) {
  return PAID_STATUSES.has(String(status ?? "").toLowerCase());
}

function billingNameFor(unit: LandlordPortfolioUnit) {
  const name = unit.billing_contact?.name?.trim() || "";
  if (name) return unit.is_billing_contact ? `${name} (you)` : name;
  return unit.is_billing_contact ? "You" : "Not assigned";
}

function isTenantUnit(unit: LandlordPortfolioUnit) {
  return unit.unit_role === "tenant" || unit.unit_role === "billing_contact" || unit.occupancy === "billing_contact";
}

function occupancyOf(unit: LandlordPortfolioUnit) {
  if (isTenantUnit(unit)) return OCCUPANCY.live_here;
  if (unit.occupancy === "live_here" || unit.occupancy === "rented" || unit.occupancy === "vacant") {
    return OCCUPANCY[unit.occupancy];
  }
  return OCCUPANCY.vacant;
}

function residentLine(unit: LandlordPortfolioUnit) {
  const listed = (unit.residents ?? []).filter((resident) => resident.status !== "left").length;
  const count = unit.resident_count ?? listed;
  if (count === 0) return "No residents";
  return count === 1 ? "1 resident" : `${count} residents`;
}

function billRowsFor(units: LandlordPortfolioUnit[]): BillRow[] {
  const rows: BillRow[] = [];
  for (const unit of units) {
    const occupancy = occupancyOf(unit);
    const relationship = isTenantUnit(unit) ? RELATIONSHIP.tenant : RELATIONSHIP.owner;
    const shared = {
      unitId: unit.unit_id,
      unitNumber: unit.unit_number,
      relationshipLabel: relationship.label,
      relationshipClass: relationship.className,
      occupancyLabel: occupancy.label,
      occupancyClass: occupancy.className,
      residentLine: residentLine(unit),
      billingName: billingNameFor(unit),
      billingEmail: unit.billing_contact?.email?.trim() || "",
      isYou: Boolean(unit.is_billing_contact),
    };
    const bills = unit.bill_status?.generated_bills ?? unit.bill_status?.bills ?? [];
    if (bills.length === 0) {
      rows.push({ ...shared, key: `unit-${unit.unit_id}`, bill: null, paid: false });
      continue;
    }
    for (const bill of bills) {
      rows.push({
        ...shared,
        key: `${unit.unit_id}-${bill.id}`,
        bill,
        paid: isPaidStatus(bill.status),
      });
    }
  }
  return rows;
}

function FilterMenu({
  label,
  value,
  options,
  open,
  onToggle,
  onSelect,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  open: boolean;
  onToggle: () => void;
  onSelect: (value: string) => void;
}) {
  const selected = options.find((item) => item.value === value);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={onToggle}
        className={`inline-flex h-9 min-w-[10.5rem] items-center justify-between gap-2 rounded-xl border bg-white px-3 text-[13px] font-medium text-slate-700 transition ${
          open ? "border-[#99F6E4] ring-2 ring-[#CCFBF1]" : "border-slate-200 hover:border-slate-300"
        }`}
      >
        <span className="truncate">{selected?.label ?? label}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition duration-150 ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        role="listbox"
        aria-label={label}
        className={`absolute right-0 top-[calc(100%+6px)] z-30 w-56 origin-top-right rounded-xl border border-slate-200 bg-white p-1 shadow-[0_12px_32px_rgba(15,23,42,0.1)] transition duration-150 ${
          open ? "visible scale-100 opacity-100" : "invisible scale-95 opacity-0"
        }`}
      >
        {options.map((item) => {
          const active = value === item.value;
          return (
            <button
              key={item.value}
              type="button"
              role="option"
              aria-selected={active}
              onClick={() => onSelect(item.value)}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
                active ? "bg-[#E7F8F4] font-semibold text-[#0F766E]" : "font-medium text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {active ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LandlordUnitsBillsView({
  payload,
}: {
  payload: LandlordPortfolioPayload;
}) {
  const units = useMemo(() => {
    const owned = payload.owned_units ?? [];
    const tenants = payload.tenant_units ?? payload.billing_units ?? [];
    const source = owned.length || tenants.length ? [...owned, ...tenants] : payload.landlord_units;
    return [...source].sort((a, b) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true }));
  }, [payload]);
  const stats = payload.dashboard_stats ?? EMPTY_STATS;
  const billing = stats.billing_summary;
  const billingContactCount = stats.billing_contact_unit_count
    ?? units.filter((unit) => unit.is_billing_contact).length;
  const totalBills = billing?.total_bills ?? 0;
  const paidBills = billing?.paid_bills ?? 0;
  const pendingBills = billing?.pending_bills ?? 0;
  const outstandingAmount = billing?.outstanding_amount ?? "0.00";

  const rows = useMemo(() => billRowsFor(units), [units]);
  const [unitFilter, setUnitFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [openFilter, setOpenFilter] = useState<"unit" | "status" | null>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ key: string; top: number; left: number; above: boolean } | null>(null);
  const [viewing, setViewing] = useState<BillRow | null>(null);
  const [contact, setContact] = useState<BillRow | null>(null);
  const searchParams = useSearchParams();
  const openedBillId = useRef<number | null>(null);
  const billQuery = Number(searchParams.get("bill") ?? "");

  useEffect(() => {
    if (!Number.isFinite(billQuery) || billQuery < 1 || openedBillId.current === billQuery) return;
    const row = rows.find((item) => item.bill?.id === billQuery);
    if (!row) return;
    openedBillId.current = billQuery;
    setViewing(row);
  }, [billQuery, rows]);

  const unitOptions = [
    { value: "all", label: "All units" },
    ...units.map((unit) => ({ value: String(unit.unit_id), label: `Unit ${unit.unit_number}` })),
  ];
  const statusOptions = [
    { value: "all", label: "All statuses" },
    { value: "paid", label: "Paid" },
    { value: "unpaid", label: "Unpaid" },
  ];

  const billCount = rows.filter((row) => row.bill).length;
  const unitRows = unitFilter === "all" ? rows : rows.filter((row) => String(row.unitId) === unitFilter);
  const visibleRows = unitRows.filter((row) => {
    if (statusFilter === "paid") return Boolean(row.bill) && row.paid;
    if (statusFilter === "unpaid") return Boolean(row.bill) && !row.paid;
    return true;
  });
  const pagedRows = pageSlice(visibleRows, page);
  const menuRow = rows.find((row) => row.key === menu?.key) ?? null;
  const filtersActive = unitFilter !== "all" || statusFilter !== "all";

  useEffect(() => {
    if (!openFilter) return;
    function onPointer(event: MouseEvent) {
      if (filtersRef.current?.contains(event.target as Node)) return;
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
    if (!menu && !viewing && !contact) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenu(null);
      setViewing(null);
      setContact(null);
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
  }, [menu, viewing, contact]);

  function openMenu(row: BillRow, button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    const above = window.innerHeight - rect.bottom < 120;
    setOpenFilter(null);
    setMenu((current) =>
      current?.key === row.key
        ? null
        : { key: row.key, top: above ? rect.top - 6 : rect.bottom + 6, left: rect.right, above },
    );
  }

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-[1.35rem]">My Units & Bills</h1>
        <p className="mt-1 text-[13px] text-slate-500">
          Bills for units you own and units you live in as a tenant.
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <MetricCard
          label="Total bills"
          value={String(totalBills)}
          hint="On units you bill"
          icon={<Receipt className="h-[18px] w-[18px]" />}
        />
        <MetricCard
          label="Paid bills"
          value={String(paidBills)}
          hint={totalBills > 0 ? `${paidBills} of ${totalBills} settled` : "None settled yet"}
          icon={<CircleCheck className="h-[18px] w-[18px]" />}
        />
        <MetricCard
          label="Pending bills"
          value={String(pendingBills)}
          hint={pendingBills === 0 ? "Nothing waiting" : "Still to be paid"}
          icon={<Clock3 className="h-[18px] w-[18px]" />}
        />
        <MetricCard
          label="Outstanding amount"
          value={money(outstandingAmount)}
          hint={pendingBills === 0 ? "No balance due" : "Unpaid and overdue"}
          icon={<Wallet className="h-[18px] w-[18px]" />}
        />
        <MetricCard
          label="Billing contact units"
          value={String(billingContactCount)}
          hint={billingContactCount === 1 ? "1 unit you handle bills for" : `${billingContactCount} units you handle bills for`}
          icon={<Home className="h-[18px] w-[18px]" />}
        />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">Bills</h2>
            <p className="text-[12px] text-slate-400">
              {units.length === 0
                ? "Owned units and units you live in as a tenant"
                : filtersActive
                  ? `${visibleRows.length} of ${rows.length} rows`
                  : `${billCount} ${billCount === 1 ? "bill" : "bills"} across ${units.length} ${units.length === 1 ? "unit" : "units"}`}
            </p>
          </div>
          <div ref={filtersRef} className="flex flex-wrap items-center gap-2">
            <FilterMenu
              label="Filter by unit"
              value={unitFilter}
              options={unitOptions}
              open={openFilter === "unit"}
              onToggle={() => setOpenFilter((current) => (current === "unit" ? null : "unit"))}
              onSelect={(value) => {
                setUnitFilter(value);
                setPage(1);
                setMenu(null);
                setOpenFilter(null);
              }}
            />
            <FilterMenu
              label="Filter by payment status"
              value={statusFilter}
              options={statusOptions}
              open={openFilter === "status"}
              onToggle={() => setOpenFilter((current) => (current === "status" ? null : "status"))}
              onSelect={(value) => {
                setStatusFilter(value);
                setPage(1);
                setMenu(null);
                setOpenFilter(null);
              }}
            />
          </div>
        </div>

        {units.length === 0 ? (
          <p className="px-5 py-12 text-center text-[13px] text-slate-400">No approved units yet.</p>
        ) : visibleRows.length === 0 ? (
          <p className="px-5 py-12 text-center text-[13px] text-slate-400">No bills match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[1080px] w-full text-left">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                  <th className="px-5 py-2.5 font-semibold">Unit</th>
                  <th className="px-5 py-2.5 font-semibold">Relationship</th>
                  <th className="px-5 py-2.5 font-semibold">Unit detail</th>
                  <th className="px-5 py-2.5 font-semibold">Bill</th>
                  <th className="px-5 py-2.5 font-semibold">Period</th>
                  <th className="px-5 py-2.5 font-semibold">Amount</th>
                  <th className="px-5 py-2.5 font-semibold">Due</th>
                  <th className="px-5 py-2.5 font-semibold">Status</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((row) => (
                  <tr key={row.key} className="border-t border-slate-100">
                    <td className="px-5 py-3.5">
                      <span className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E7F8F4] text-[#0F766E]">
                          <Home className="h-4 w-4" strokeWidth={2} />
                        </span>
                        <span className="text-[14px] font-semibold text-slate-900">Unit {row.unitNumber}</span>
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${row.relationshipClass}`}>
                        {row.relationshipLabel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${row.occupancyClass}`}>
                        {row.occupancyLabel}
                      </span>
                      <p className="mt-1 text-[12px] text-slate-400">{row.residentLine}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      {row.bill ? (
                        <span className="block max-w-[240px] truncate text-[13px] font-semibold text-slate-800">{row.bill.title}</span>
                      ) : (
                        <span className="text-[13px] text-slate-400">No bills yet</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-[13px] tabular-nums text-slate-600">{row.bill ? formatDate(row.bill.billing_period) : "—"}</td>
                    <td className="px-5 py-3.5 text-[13px] font-semibold tabular-nums text-slate-900">{row.bill ? money(row.bill.amount) : "—"}</td>
                    <td className="px-5 py-3.5 text-[13px] tabular-nums text-slate-600">{row.bill ? formatDate(row.bill.due_date) : "—"}</td>
                    <td className="px-5 py-3.5">
                      {row.bill ? (
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${row.paid ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                          {row.paid ? "Paid" : "Unpaid"}
                        </span>
                      ) : (
                        <span className="text-[13px] text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        data-row-menu
                        aria-label={`Actions for unit ${row.unitNumber}`}
                        aria-expanded={menu?.key === row.key}
                        onClick={(event) => openMenu(row, event.currentTarget)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {visibleRows.length > 0 ? (
          <LandlordTablePager
            page={page}
            total={visibleRows.length}
            noun={visibleRows.length === 1 ? "row" : "rows"}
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
          className={`fixed z-50 w-56 -translate-x-full rounded-xl border border-slate-200 bg-white py-1 shadow-lg ${menu.above ? "-translate-y-full" : ""}`}
          style={{ top: menu.top, left: menu.left }}
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50"
            onClick={() => {
              setViewing(menuRow);
              setMenu(null);
            }}
          >
            View Details
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50"
            onClick={() => {
              setContact(menuRow);
              setMenu(null);
            }}
          >
            View Billing Contact
          </button>
        </div>
      ) : null}

      {viewing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setViewing(null)}>
          <div
            role="dialog"
            aria-labelledby="bill-view-title"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{viewing.bill ? "Bill details" : "Unit details"}</p>
                <h3 id="bill-view-title" className="mt-1 text-lg font-semibold text-slate-900">{viewing.bill ? viewing.bill.title : `Unit ${viewing.unitNumber}`}</h3>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setViewing(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-4 space-y-3 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Unit</dt>
                <dd className="font-medium text-slate-800">Unit {viewing.unitNumber}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Relationship</dt>
                <dd>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${viewing.relationshipClass}`}>
                    {viewing.relationshipLabel}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Unit detail</dt>
                <dd className="text-right">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${viewing.occupancyClass}`}>
                    {viewing.occupancyLabel}
                  </span>
                  <span className="mt-1 block text-[12px] text-slate-400">{viewing.residentLine}</span>
                </dd>
              </div>
              {viewing.bill ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Amount</dt>
                    <dd className="font-semibold tabular-nums text-slate-900">{money(viewing.bill.amount)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Period</dt>
                    <dd className="font-medium text-slate-800">{formatDate(viewing.bill.billing_period)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Due</dt>
                    <dd className="font-medium text-slate-800">{formatDate(viewing.bill.due_date)}</dd>
                  </div>
                  {viewing.paid && viewing.bill.payment_date ? (
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-slate-400">Paid on</dt>
                      <dd className="font-medium text-slate-800">{formatDate(viewing.bill.payment_date)}</dd>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-400">Payment</dt>
                    <dd>
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${viewing.paid ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                        {viewing.paid ? "Paid" : "Unpaid"}
                      </span>
                    </dd>
                  </div>
                  {viewing.bill.description ? (
                    <div>
                      <dt className="text-slate-400">Description</dt>
                      <dd className="mt-1 text-slate-800">{viewing.bill.description}</dd>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-400">Bills</dt>
                  <dd className="font-medium text-slate-800">No bills yet</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      ) : null}

      {contact ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setContact(null)}>
          <div
            role="dialog"
            aria-labelledby="billing-contact-title"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Billing contact</p>
                <h3 id="billing-contact-title" className="mt-1 text-lg font-semibold text-slate-900">Unit {contact.unitNumber}</h3>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setContact(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-4 space-y-3 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Relationship</dt>
                <dd>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${contact.relationshipClass}`}>
                    {contact.relationshipLabel}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Unit detail</dt>
                <dd>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${contact.occupancyClass}`}>
                    {contact.occupancyLabel}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Name</dt>
                <dd className="font-medium text-slate-800">{contact.billingName}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Email</dt>
                <dd className="font-medium text-slate-800">{contact.billingEmail || "No email"}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Pays this unit</dt>
                <dd className="font-medium text-slate-800">{contact.isYou ? "You" : "Someone else"}</dd>
              </div>
            </dl>
          </div>
        </div>
      ) : null}
    </div>
  );
}
