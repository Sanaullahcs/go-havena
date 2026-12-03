"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

export const LANDLORD_TABLE_PAGE_SIZE = 10;

const TEAL = "#0F766E";

export function LandlordTablePager({
  page,
  total,
  onPageChange,
  pageSize = LANDLORD_TABLE_PAGE_SIZE,
}: {
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  pageSize?: number;
  noun?: string;
}) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(page, 1), lastPage);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = total === 0 ? 0 : Math.min(total, safePage * pageSize);
  const showing = total === 0 ? 0 : end - start + 1;
  const progress = lastPage > 1 ? (safePage / lastPage) * 100 : 100;
  const items = buildPageItems(safePage, lastPage);

  return (
    <div className="border-t border-slate-100 bg-white px-4 py-3.5 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-white" style={{ background: TEAL }} aria-hidden>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <rect x="2" y="3" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" />
                <path d="M5 7h6M5 10h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </span>
            <p className="text-[12.5px] leading-snug text-slate-500">
              Viewing{" "}
              <span className="font-bold tabular-nums text-[#0A2A43]">
                {showing === 0 ? "0" : `${start}–${end}`}
              </span>{" "}
              of <span className="font-bold tabular-nums text-[#0A2A43]">{total}</span> records
            </p>
            <span className="hidden rounded-full border border-slate-200 bg-[#E7F8F4] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#0F766E] sm:inline-flex">
              {pageSize} / page
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className="h-1.5 max-w-[140px] flex-1 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={safePage}
              aria-valuemin={1}
              aria-valuemax={lastPage}
              aria-label={`Page ${safePage} of ${lastPage}`}
            >
              <div className="h-full rounded-full transition-all duration-300 ease-out" style={{ width: `${progress}%`, background: TEAL }} />
            </div>
            <span className="text-[11px] font-semibold tabular-nums text-slate-400">
              Page {safePage} of {lastPage}
            </span>
          </div>
        </div>

        <nav className="inline-flex w-fit items-center gap-1 rounded-xl border border-slate-200 bg-white p-1" aria-label="Pagination">
          <IconButton label="First page" disabled={safePage <= 1} onClick={() => onPageChange(1)}>
            <ChevronsLeft className="h-3.5 w-3.5" strokeWidth={2.25} />
          </IconButton>
          <IconButton label="Previous page" disabled={safePage <= 1} onClick={() => onPageChange(safePage - 1)}>
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.25} />
          </IconButton>
          <div className="mx-0.5 flex items-center gap-0.5">
            {items.map((item, index) =>
              item === "ellipsis" ? (
                <span key={`ellipsis-${index}`} className="flex h-8 w-6 items-center justify-center text-[11px] font-bold tracking-widest text-slate-300" aria-hidden>
                  ···
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => onPageChange(item)}
                  aria-current={item === safePage ? "page" : undefined}
                  className={`relative flex h-8 min-w-[2rem] items-center justify-center rounded-lg px-2 text-[12px] font-bold tabular-nums transition ${
                    item === safePage ? "text-white" : "text-slate-600 hover:bg-slate-50 hover:text-[#0F766E]"
                  }`}
                  style={item === safePage ? { background: TEAL } : undefined}
                >
                  {item}
                </button>
              ),
            )}
          </div>
          <IconButton label="Next page" disabled={safePage >= lastPage} onClick={() => onPageChange(safePage + 1)}>
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.25} />
          </IconButton>
          <IconButton label="Last page" disabled={safePage >= lastPage} onClick={() => onPageChange(lastPage)}>
            <ChevronsRight className="h-3.5 w-3.5" strokeWidth={2.25} />
          </IconButton>
        </nav>
      </div>
    </div>
  );
}

function IconButton({
  children,
  label,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition ${
        disabled ? "cursor-not-allowed opacity-35" : "hover:bg-[#E7F8F4] hover:text-[#0F766E]"
      }`}
    >
      {children}
    </button>
  );
}

function buildPageItems(current: number, last: number): (number | "ellipsis")[] {
  if (last <= 1) return [1];
  if (last <= 7) return Array.from({ length: last }, (_, index) => index + 1);

  const items: (number | "ellipsis")[] = [1];
  if (current > 3) items.push("ellipsis");

  const start = Math.max(2, current - 1);
  const end = Math.min(last - 1, current + 1);
  for (let page = start; page <= end; page += 1) {
    if (!items.includes(page)) items.push(page);
  }

  if (current < last - 2) items.push("ellipsis");
  if (!items.includes(last)) items.push(last);
  return items;
}

export function pageSlice<T>(rows: T[], page: number, pageSize = LANDLORD_TABLE_PAGE_SIZE) {
  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(Math.max(page, 1), lastPage);
  const start = (safePage - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}
