"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ChevronRight, FileText, MessageSquare, Receipt } from "lucide-react";
import { LandlordTablePager } from "@/components/landlord/table-pager";
import {
  emitNotificationsRefresh,
  fetchNotifications,
  markAllRead,
  markNotificationRead,
  NOTIFICATIONS_REFRESH_EVENT,
  type NotificationListMeta,
} from "@/lib/api/notifications";
import { apiError } from "@/lib/api/client";
import { formatConversationTime } from "@/lib/admin/message-time";
import { confirmMarkAllNotificationsRead } from "@/lib/admin/dashboard-confirmations";
import { toastError } from "@/lib/alert";
import { ShimmerBlock } from "@/components/shared/loaders";
import { notificationPreviewText } from "@/lib/notifications/notification-preview";
import { resolveLandlordNotificationHref } from "@/lib/notifications/resolve-landlord-notification-href";
import type { AppNotification } from "@/components/shared/notification-bell";

const PAGE_SIZE = 10;

type Note = AppNotification & { postId: number | null; billId: number | null; kind: string };

function readData(row: Record<string, unknown>): Record<string, unknown> {
  const raw = row.data;
  if (!raw) return {};
  if (typeof raw === "object") return raw as Record<string, unknown>;
  if (typeof raw !== "string") return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function toNote(row: Record<string, unknown>): Note {
  const data = readData(row);
  const createdAt = (row.created_at as string) ?? (row.time as string) ?? "";
  const actionUrl = (row.action_url as string) ?? "";
  const postFromData = Number(data.post_id ?? 0);
  const billFromData = Number(data.bill_id ?? 0);
  const postFromUrl = actionUrl.match(/postId=(\d+)/)?.[1];
  const billFromUrl = actionUrl.match(/billId=(\d+)/)?.[1];
  return {
    id: row.id as number,
    type: (row.type as AppNotification["type"]) ?? "info",
    title: String(row.title ?? "Notification"),
    body: row.body as string | undefined,
    time: formatConversationTime(createdAt) || createdAt,
    read: !!row.read_at || !!row.read,
    actionUrl,
    postId: postFromData > 0 ? postFromData : (postFromUrl ? Number(postFromUrl) : null),
    billId: billFromData > 0 ? billFromData : (billFromUrl ? Number(billFromUrl) : null),
    kind: String(data.kind ?? ""),
  };
}

function noteIcon(note: Note) {
  const label = `${note.title} ${note.kind} ${note.actionUrl ?? ""}`.toLowerCase();
  if (label.includes("bill") || label.includes("payment") || label.includes("service")) return Receipt;
  if (label.includes("message")) return MessageSquare;
  return FileText;
}

function NotificationListSkeleton() {
  return (
    <ul aria-hidden>
      {Array.from({ length: 6 }, (_, index) => (
        <li key={index} className="border-t border-slate-100 px-4 py-3.5 first:border-t-0 sm:px-5">
          <div className="flex items-start gap-3">
            <ShimmerBlock className="h-9 w-9 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-3">
                <ShimmerBlock className="h-4 w-16 rounded-full" />
                <ShimmerBlock className="h-3 w-10" />
              </div>
              <ShimmerBlock className="h-3.5 w-40" />
              <ShimmerBlock className="h-3 w-full max-w-md" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function noteLabel(note: Note) {
  const label = `${note.title} ${note.kind}`.toLowerCase();
  if (label.includes("bill") || label.includes("payment") || label.includes("service")) return "Bill";
  if (label.includes("post")) return "Community";
  if (label.includes("message")) return "Message";
  return "Update";
}

export default function LandlordNotificationsPage() {
  const router = useRouter();
  const [notes, setNotes] = useState<Note[]>([]);
  const [meta, setMeta] = useState<NotificationListMeta | null>(null);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await fetchNotifications({
        page,
        per_page: PAGE_SIZE,
        unread_only: filter === "unread" ? true : undefined,
        property_only: true,
      });
      setNotes(((data?.data ?? []) as Record<string, unknown>[]).map(toNote));
      setMeta(data.meta ?? null);
      setUnread(data.unread ?? 0);
    } catch (err) {
      toastError(apiError(err));
      setNotes([]);
      setMeta(null);
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, refresh);
  }, [load]);

  const total = meta?.total ?? notes.length;

  function changePage(next: number) {
    if (loading || next === page) return;
    setLoading(true);
    setNotes([]);
    setPage(next);
  }

  async function openNote(note: Note) {
    if (!note.read) {
      setNotes((current) => current.map((item) => (item.id === note.id ? { ...item, read: true } : item)));
      setUnread((count) => Math.max(0, count - 1));
      try {
        await markNotificationRead(note.id);
        emitNotificationsRefresh();
      } catch {
        /* The row already looks read. */
      }
    }
    router.push(resolveLandlordNotificationHref(note.actionUrl, note.type, {
      title: note.title,
      body: note.body,
      postId: note.postId,
      billId: note.billId,
    }));
  }

  async function markEveryRead() {
    if (unread === 0) return;
    const result = await confirmMarkAllNotificationsRead(unread);
    if (!result.isConfirmed) return;
    setNotes((current) => current.map((item) => ({ ...item, read: true })));
    setUnread(0);
    try {
      await markAllRead(true);
      emitNotificationsRefresh();
    } catch (err) {
      toastError(apiError(err));
      void load();
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
        <p className="text-[13px] text-slate-500">Bills, occupancy, and messages for the units you own or live in.</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label="Notification filter">
            {(["all", "unread"] as const).map((value) => {
              const selected = filter === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    if (value === filter && page === 1) return;
                    setLoading(true);
                    setNotes([]);
                    setPage(1);
                    setFilter(value);
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition ${
                    selected
                      ? "bg-[#0F766E] text-white"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {value === "all" ? "All" : "Unread"}
                  {value === "unread" && unread > 0 ? (
                    <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${
                      selected ? "bg-white/20 text-white" : "bg-[#E7F8F4] text-[#0F766E]"
                    }`}
                    >
                      {unread}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => { void markEveryRead(); }}
            disabled={unread === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 transition hover:border-slate-300 disabled:opacity-40"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </button>
        </div>
      </div>

      {loading ? (
        <NotificationListSkeleton />
      ) : notes.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-16 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F8F4] text-[#0F766E]">
            <Bell className="h-5 w-5" />
          </span>
          <p className="mt-3 text-[14px] font-semibold text-[#0A2A43]">You&apos;re all caught up</p>
          <p className="mt-1 text-[13px] text-slate-500">New bills and unit updates will show up here.</p>
        </div>
      ) : (
        <ul>
          {notes.map((note) => {
            const Icon = noteIcon(note);
            return (
              <li key={note.id} className="border-t border-slate-100 first:border-t-0">
                <button
                  type="button"
                  onClick={() => { void openNote(note); }}
                  className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-slate-50 sm:px-5 ${note.read ? "" : "bg-[#F7FBFA]"}`}
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E7F8F4] text-[#0F766E]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="mr-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          {noteLabel(note)}
                        </span>
                        {!note.read ? <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#0F766E]" /> : null}
                        <span className="mt-1 block text-[13.5px] font-semibold text-[#0A2A43]">{note.title}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-400">{note.time}</span>
                    </span>
                    {note.body ? (
                      <span className="mt-1 block text-[12.5px] leading-relaxed text-slate-500">
                        {notificationPreviewText(note.body, 120)}
                      </span>
                    ) : null}
                  </span>
                  <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-slate-300" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {total > 0 ? (
        <LandlordTablePager page={page} total={total} pageSize={PAGE_SIZE} onPageChange={changePage} />
      ) : null}
    </section>
  );
}
