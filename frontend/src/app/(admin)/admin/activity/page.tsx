"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminPanel, DtPagination, StatTile } from "@/components/admin/ui";
import { ActivityFilters, activityRangeBounds, type ActivityGroup, type ActivityRangePreset } from "@/components/admin/activity/activity-filters";
import { ActivityLogRow } from "@/components/admin/activity/activity-log-row";
import { DashboardEmptyState, DashboardHero } from "@/components/admin/dashboard/dashboard-shared";
import { PageLoader } from "@/components/shared/page-states";
import { TableLoadingOverlay, TableProgressBar } from "@/components/shared/loaders";
import {
  fetchActivityLogStats,
  fetchActivityLogs,
  relLogTime,
  type ActivityLog,
  type ActivityLogStats,
  type ActivityLogTab,
  type ActivitySeverity,
} from "@/lib/api/activity-logs";
import { fetchAdminCommunities, type AdminCommunityOption } from "@/lib/api/communities";
import { NL } from "@/lib/design-tokens";
import { toastInfo, toastSuccess } from "@/lib/alert";
import { ADMIN_TABLE_PAGE_SIZE } from "@/lib/admin/table-pagination";
import { isAdminSearchPending, shouldSkipStalePageFetch } from "@/lib/admin/table-loading";

type SeverityFilter = ActivitySeverity | "all";

const TABS: { key: ActivityLogTab; label: string }[] = [
  { key: "all", label: "All Activity" },
  { key: "residents", label: "Residents" },
  { key: "community_admins", label: "Community Admins" },
  { key: "guests", label: "Guests" },
  { key: "system", label: "System Activity" },
];

export default function ActivityLogsPage() {
  const [tab, setTab] = useState<ActivityLogTab>("all");
  const [severity, setSeverity] = useState<SeverityFilter>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [communityId, setCommunityId] = useState("");
  const [role, setRole] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [rangePreset, setRangePreset] = useState<ActivityRangePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [activityGroup, setActivityGroup] = useState<ActivityGroup>("all");
  const [statusFilter, setStatusFilter] = useState("");
  const [ipFilter, setIpFilter] = useState("");
  const [communities, setCommunities] = useState<AdminCommunityOption[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [stats, setStats] = useState<ActivityLogStats | null>(null);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedOnce = useRef(false);
  const prevFilterKey = useRef("all|all|");

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const isSearchPending = isAdminSearchPending(search, debouncedSearch);
  const listBusy = refreshing;
  const range = useMemo(() => activityRangeBounds(rangePreset, customFrom, customTo), [rangePreset, customFrom, customTo]);
  const activeFilterCount = [
    rangePreset !== "all",
    activityGroup !== "all",
    Boolean(communityId),
    Boolean(role),
    severity !== "all",
    Boolean(moduleFilter.trim()),
    Boolean(actionFilter.trim()),
    Boolean(statusFilter.trim()),
    Boolean(ipFilter.trim()),
    Boolean(search.trim()),
  ].filter(Boolean).length;

  const load = useCallback(async () => {
    if (!hasLoadedOnce.current) setInitialLoading(true);
    else setRefreshing(true);

    try {
      const [logsRes, statsRes] = await Promise.all([
        fetchActivityLogs({
          tab,
          severity,
          search: debouncedSearch,
          page,
          perPage: ADMIN_TABLE_PAGE_SIZE,
          communityId: communityId ? Number(communityId) : undefined,
          role: role || undefined,
          module: moduleFilter || undefined,
          action: actionFilter || undefined,
          status: statusFilter || undefined,
          occurredFrom: range.invalid ? undefined : range.from,
          occurredTo: range.invalid ? undefined : range.to,
          activityGroup,
          ip: ipFilter || undefined,
        }),
        fetchActivityLogStats().catch(() => null),
      ]);

      setLogs(logsRes.data);
      setTotal(logsRes.total);
      setLastPage(logsRes.last_page);
      if (statsRes) setStats(statsRes);
    } catch {
      setLogs([]);
      setTotal(0);
      setLastPage(1);
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
      hasLoadedOnce.current = true;
    }
  }, [tab, severity, debouncedSearch, page, communityId, role, moduleFilter, actionFilter, statusFilter, ipFilter, activityGroup, range.from, range.to, range.invalid]);

  useEffect(() => {
    if (range.invalid) return;
    const filterKey = `${tab}|${severity}|${debouncedSearch}|${communityId}|${role}|${moduleFilter}|${actionFilter}|${statusFilter}|${ipFilter}|${activityGroup}|${range.from ?? ""}|${range.to ?? ""}`;
    if (shouldSkipStalePageFetch(filterKey, page, setPage, prevFilterKey)) return;
    void load();
  }, [tab, severity, debouncedSearch, page, communityId, role, moduleFilter, actionFilter, statusFilter, ipFilter, activityGroup, range.from, range.to, range.invalid, load]);

  useEffect(() => {
    fetchAdminCommunities()
      .then((res) => setCommunities(res.data ?? []))
      .catch(() => setCommunities([]));
  }, []);

  const statCards = useMemo(
    () => [
      {
        label: "Today",
        value: String(stats?.today_total ?? 0),
        hint: `${stats?.user_total ?? 0} user · ${stats?.system_total ?? 0} system`,
        tone: "blue" as const,
        icon: <IcoActivity />,
      },
      {
        label: "Warnings",
        value: String(stats?.warnings ?? 0),
        hint: "Needs attention",
        tone: "amber" as const,
        icon: <IcoWarning />,
      },
      {
        label: "Errors",
        value: String((stats?.errors ?? 0) + (stats?.critical ?? 0)),
        hint: `${stats?.critical ?? 0} critical`,
        tone: "red" as const,
        icon: <IcoAlert />,
      },
      {
        label: "Last Activity",
        value: stats?.last_log ? relLogTime(stats.last_log.created_at) : "—",
        hint: stats?.last_log
          ? `${stats.last_log.user_name ?? "System"} · ${stats.last_log.action.replace(/_/g, " ")}`
          : "No activity yet",
        tone: "green" as const,
        icon: <IcoClock />,
      },
    ],
    [stats],
  );

  if (initialLoading) return <PageLoader skeleton />;

  return (
    <div className="space-y-6">
      <DashboardHero
        eyebrow="Administration"
        title="Activity Logs"
        description="Full audit trail of user actions and system events across the platform."
        variant="system"
        refreshing={refreshing}
        onRefresh={() => load()}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <StatTile key={card.label} {...card} />
        ))}
      </div>

      <AdminPanel
        title="Audit Trail"
        description="Narrow by when it happened, what kind of activity it was, and who did it."
        action={
          <div className="flex items-center gap-2">
            <button type="button" className="nl-btn-secondary" onClick={() => toastSuccess("Log export started. File will be emailed to you.")}>
              <IcoDownload /> Export
            </button>
            <button type="button" className="nl-btn-primary" onClick={() => toastInfo("Live streaming available in the Pro plan.")}>
              <IcoStream /> Live
            </button>
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap gap-2">
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  setPage(1);
                  setSeverity("all");
                }}
                className={[
                  "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition",
                  active ? "text-white shadow-md" : "border bg-white",
                ].join(" ")}
                style={
                  active
                    ? { background: NL.fillCta, boxShadow: "0 4px 12px rgba(27, 79, 138, 0.22)" }
                    : { borderColor: NL.borderCard, color: NL.textSecondary }
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <ActivityFilters
          search={search}
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
          preset={rangePreset}
          onPreset={(next) => {
            setRangePreset(next);
            setPage(1);
          }}
          customFrom={customFrom}
          customTo={customTo}
          onCustomFrom={(value) => {
            setCustomFrom(value);
            setPage(1);
          }}
          onCustomTo={(value) => {
            setCustomTo(value);
            setPage(1);
          }}
          rangeLabel={range.label}
          rangeInvalid={range.invalid}
          group={activityGroup}
          onGroup={(next) => {
            setActivityGroup(next);
            setPage(1);
          }}
          communityId={communityId}
          communities={communities}
          onCommunity={(value) => {
            setCommunityId(value);
            setPage(1);
          }}
          role={role}
          onRole={(value) => {
            setRole(value);
            setPage(1);
          }}
          severity={severity}
          onSeverity={(value) => {
            setSeverity(value);
            setPage(1);
          }}
          moduleFilter={moduleFilter}
          actionFilter={actionFilter}
          statusFilter={statusFilter}
          ipFilter={ipFilter}
          onModule={(value) => {
            setModuleFilter(value);
            setPage(1);
          }}
          onAction={(value) => {
            setActionFilter(value);
            setPage(1);
          }}
          onStatus={(value) => {
            setStatusFilter(value);
            setPage(1);
          }}
          onIp={(value) => {
            setIpFilter(value);
            setPage(1);
          }}
          activeCount={activeFilterCount}
          onClear={() => {
            setSearch("");
            setRangePreset("all");
            setCustomFrom("");
            setCustomTo("");
            setActivityGroup("all");
            setCommunityId("");
            setRole("");
            setSeverity("all");
            setModuleFilter("");
            setActionFilter("");
            setStatusFilter("");
            setIpFilter("");
            setPage(1);
          }}
        />

        <div className="relative min-h-[12rem]" aria-busy={listBusy || isSearchPending || undefined}>
          {listBusy ? <TableLoadingOverlay /> : isSearchPending ? <TableProgressBar /> : null}
          <div className={listBusy ? "pointer-events-none select-none opacity-55 transition-opacity duration-150" : "transition-opacity duration-150"}>
            {logs.length === 0 ? (
              listBusy ? <div className="min-h-[12rem]" /> : (
                <DashboardEmptyState
                  title="No activity logs found"
                  description="Try changing filters or search terms to see more events."
                />
              )
            ) : (
              <div className="space-y-3">
                {logs.map((log) => (
                  <ActivityLogRow key={log.id} log={log} />
                ))}
              </div>
            )}

            <DtPagination
              showing={logs.length}
              total={total}
              page={page}
              lastPage={lastPage}
              onPageChange={setPage}
              pageSize={ADMIN_TABLE_PAGE_SIZE}
            />
          </div>
        </div>
      </AdminPanel>
    </div>
  );
}

function IcoActivity() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M1.5 8h2.5l2-5 2.5 8.5L11 5.5l1.5 3.5H14.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IcoWarning() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M8 3.5L13.5 13H2.5L8 3.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M8 7v3M8 11.5v.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function IcoAlert() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 5v3.5M8 10.5v.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IcoClock() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 5v3.5l2.5 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function IcoUser() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="5.5" r="2.2" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3.5 13c0-2.5 2-4.5 4.5-4.5s4.5 2 4.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function IcoServer() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="1.5" y="3" width="13" height="4" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
      <rect x="1.5" y="9" width="13" height="4" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function IcoDownload() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M8 3v8M5 8l3 3 3-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 13h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IcoStream() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="2.5" fill="currentColor" />
      <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 2" />
    </svg>
  );
}
