"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserAvatar } from "@/components/admin/user-avatar";
import { useLandlordPortfolio } from "@/hooks/use-landlord-portfolio";
import { apiError } from "@/lib/api/client";
import {
  fetchConversationMessages,
  fetchConversations,
  sendConversationMessage,
  startConversation,
  type Conversation,
} from "@/lib/api/messages";
import type { LandlordPortfolioUnit } from "@/lib/api/landlord";
import { formatConversationTime, formatMessageTime } from "@/lib/admin/message-time";
import { toastError } from "@/lib/alert";
import { getUser } from "@/lib/auth/session";
import { ArrowLeft, MessageSquare, Search, SendHorizontal, X } from "lucide-react";

type ChatLine = {
  id: number;
  senderId: number;
  senderName: string;
  body: string;
  time: string;
};

type DirectoryPerson = {
  id: number;
  name: string;
  detail: string;
  badge: string;
  avatar?: string | null;
};

type ResidentGroup = {
  unitId: number;
  unitNumber: string;
  people: DirectoryPerson[];
};

const ACCENT = "#0F766E";

function neighborConversation(rows: Conversation[], userId: number) {
  return rows.find((row) => row.other_id === userId && row.kind !== "listing") ?? null;
}

function residentGroups(units: LandlordPortfolioUnit[], selfId: number): ResidentGroup[] {
  return [...units]
    .sort((a, b) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true }))
    .map((unit) => ({
      unitId: unit.unit_id,
      unitNumber: unit.unit_number,
      people: (unit.residents ?? [])
        .filter((resident) => resident.status === "active" && resident.id !== selfId)
        .map((resident) => ({
          id: resident.id,
          name: resident.name?.trim() || resident.email || "Resident",
          detail: `Unit ${unit.unit_number}`,
          badge: "Resident",
          avatar: null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((group) => group.people.length > 0);
}

export function LandlordMessagesView() {
  const selfId = getUser()?.id ?? 0;
  const { payload, loading: portfolioLoading } = useLandlordPortfolio();
  const [query, setQuery] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [active, setActive] = useState<DirectoryPerson | null>(null);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [thread, setThread] = useState<ChatLine[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const ownedUnits = payload?.owned_units ?? [];

  const loadConversations = useCallback(async () => {
    try {
      setConversations(await fetchConversations());
    } catch {
      /* The directory can still open a new chat. */
    }
  }, []);

  const loadThread = useCallback(async (id: number) => {
    setThreadLoading(true);
    try {
      const { messages } = await fetchConversationMessages(id);
      setThread(messages.map((message) => ({
        id: message.id,
        senderId: message.sender_id,
        senderName: message.sender_name,
        body: message.body,
        time: formatMessageTime(message.created_at),
      })));
    } catch (err) {
      toastError(apiError(err));
    } finally {
      setThreadLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread]);

  const groups = useMemo(() => residentGroups(ownedUnits, selfId), [ownedUnits, selfId]);
  const needle = query.trim().toLowerCase();

  const visibleGroups = useMemo(() => {
    if (!needle) return groups;
    return groups
      .map((group) => {
        const unitMatch = group.unitNumber.toLowerCase().includes(needle);
        if (unitMatch) return group;
        return {
          ...group,
          people: group.people.filter((person) => person.name.toLowerCase().includes(needle)),
        };
      })
      .filter((group) => group.people.length > 0);
  }, [groups, needle]);

  async function openPerson(person: DirectoryPerson) {
    setActive(person);
    setDraft("");
    const existing = neighborConversation(conversations, person.id);
    if (existing) {
      setConversationId(existing.id);
      await loadThread(existing.id);
      return;
    }
    setConversationId(null);
    setThread([]);
    setThreadLoading(true);
    try {
      const id = await startConversation(person.id);
      setConversationId(id);
      await loadConversations();
      await loadThread(id);
    } catch (err) {
      toastError(apiError(err));
      setThreadLoading(false);
    }
  }

  function closeChat() {
    setActive(null);
    setDraft("");
  }

  async function send() {
    const body = draft.trim();
    if (!body || !conversationId || sending) return;
    setSending(true);
    setDraft("");
    try {
      const sent = await sendConversationMessage(conversationId, body);
      setThread((current) => [
        ...current,
        {
          id: sent.id,
          senderId: sent.sender_id,
          senderName: sent.sender_name,
          body: sent.body,
          time: formatMessageTime(sent.created_at),
        },
      ]);
      void loadConversations();
    } catch (err) {
      setDraft(body);
      toastError(apiError(err));
    } finally {
      setSending(false);
    }
  }

  const residentCount = groups.reduce((total, group) => total + group.people.length, 0);

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-[1.35rem]">Messages</h1>
        <p className="mt-1 text-[13px] text-slate-500">
          Message residents living in the units you own.
        </p>
      </div>

      <div className="flex h-[calc(100vh-11.5rem)] min-h-[560px] overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <aside className={`${active ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col bg-[#F8FAFC] md:w-[340px] md:border-r md:border-slate-200`}>
          <div className="p-3 pb-2">
            <p className="px-1 text-[12px] font-semibold text-[#0A2A43]">Residents in your units</p>
            <p className="mt-1 px-1 text-[11px] leading-snug text-slate-400">
              {residentCount} current resident{residentCount === 1 ? "" : "s"}, grouped by unit.
            </p>
          </div>

          <div className="px-3 pb-3">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search residents or units"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#99F6E4] focus:ring-2 focus:ring-[#CCFBF1]"
              />
            </label>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            <ResidentList
              loading={portfolioLoading && !payload}
              groups={visibleGroups}
              conversations={conversations}
              activeId={active?.id ?? null}
              onOpen={openPerson}
            />
          </div>
        </aside>

        <section className={`${active ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col bg-white`}>
          {active ? (
            <>
              <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
                <button
                  type="button"
                  onClick={closeChat}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 md:hidden"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <UserAvatar name={active.name} src={active.avatar} size={40} color={ACCENT} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold leading-5 text-[#0F172A]">{active.name}</p>
                  <p className="truncate text-[12px] font-medium leading-5 text-slate-500">
                    {active.badge} · {active.detail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeChat}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Close chat"
                >
                  <X className="h-4 w-4" />
                </button>
              </header>
              <div className="flex-1 overflow-y-auto bg-[#F7F8FA]">
                {threadLoading ? (
                  <p className="py-16 text-center text-[13px] text-slate-400">Loading messages…</p>
                ) : thread.length === 0 ? (
                  <EmptyThread name={active.name} badge={active.badge} />
                ) : (
                  <div className="flex min-h-full flex-col justify-end gap-2 px-4 py-4">
                    {thread.map((message, index) => {
                      const mine = message.senderId === selfId;
                      const previous = thread[index - 1];
                      const stacked = previous?.senderId === message.senderId;
                      return (
                        <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"} ${stacked ? "" : "mt-1"}`}>
                          {!mine ? (
                            <div className={`mr-2 w-7 shrink-0 ${stacked ? "invisible" : ""}`}>
                              <UserAvatar name={message.senderName || active.name} size={28} color={ACCENT} />
                            </div>
                          ) : null}
                          <div className={`flex max-w-[75%] flex-col ${mine ? "items-end" : "items-start"}`}>
                            <div className={`px-3.5 py-2 text-[13.5px] leading-relaxed ${
                              mine
                                ? "rounded-[18px] rounded-br-md bg-[#0F766E] text-white"
                                : "rounded-[18px] rounded-bl-md border border-slate-200/80 bg-white text-slate-800"
                            }`}
                            >
                              {message.body}
                            </div>
                            <span className="mt-1 px-1 text-[10.5px] text-slate-400">{message.time}</span>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={bottomRef} />
                  </div>
                )}
              </div>
              <form
                className="border-t border-slate-100 bg-white px-4 py-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <div className="flex items-end gap-2">
                  <textarea
                    rows={1}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={`Message ${active.name.split(" ")[0] || "them"}`}
                    className="max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-[13.5px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#99F6E4] focus:bg-white focus:ring-2 focus:ring-[#CCFBF1]"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending || !conversationId}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0F766E] text-white transition hover:bg-[#0D655E] disabled:opacity-40"
                    aria-label="Send message"
                  >
                    <SendHorizontal className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </>
          ) : (
            <InboxEmpty />
          )}
        </section>
      </div>
    </div>
  );
}

function PersonRow({
  person,
  preview,
  time,
  active,
  onOpen,
}: {
  person: DirectoryPerson;
  preview: string;
  time: string;
  active: boolean;
  onOpen: (person: DirectoryPerson) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(person)}
      className={`mb-1 flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition ${
        active ? "bg-[#E7F8F4]" : "hover:bg-white"
      }`}
    >
      <UserAvatar name={person.name} src={person.avatar} size={38} color={ACCENT} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-semibold text-slate-900">{person.name}</span>
          {time ? <span className="shrink-0 text-[11px] text-slate-400">{time}</span> : null}
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-slate-500">{preview || person.detail}</span>
      </span>
    </button>
  );
}

function ResidentList({
  loading,
  groups,
  conversations,
  activeId,
  onOpen,
}: {
  loading: boolean;
  groups: ResidentGroup[];
  conversations: Conversation[];
  activeId: number | null;
  onOpen: (person: DirectoryPerson) => void;
}) {
  if (loading) return <p className="px-3 py-10 text-center text-[13px] text-slate-400">Loading residents…</p>;
  if (groups.length === 0) {
    return <p className="px-3 py-10 text-center text-[13px] text-slate-400">No residents are currently living in your units.</p>;
  }
  return (
    <div>
      {groups.map((group) => (
        <div key={group.unitId}>
          <ListLabel>Unit {group.unitNumber}</ListLabel>
          {group.people.length === 0 ? (
            <p className="px-4 py-3 text-[12px] text-slate-400">No current residents.</p>
          ) : (
            group.people.map((person) => {
              const chat = neighborConversation(conversations, person.id);
              return (
                <PersonRow
                  key={`${group.unitId}-${person.id}`}
                  person={{ ...person, detail: `Unit ${group.unitNumber}` }}
                  preview={chat?.last_message || `Unit ${group.unitNumber}`}
                  time={formatConversationTime(chat?.last_message_at)}
                  active={activeId === person.id}
                  onOpen={onOpen}
                />
              );
            })
          )}
        </div>
      ))}
    </div>
  );
}

function ListLabel({ children }: { children: string }) {
  return (
    <p className="px-2.5 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
      {children}
    </p>
  );
}

function EmptyThread({ name, badge }: { name: string; badge: string }) {
  const first = name.split(" ")[0] || name;
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <UserAvatar name={name} size={56} color={ACCENT} />
      <p className="mt-4 text-[15px] font-semibold text-slate-900">Say hello to {first}</p>
      <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-slate-500">
        {badge} messages stay between the two of you and are about the unit they live in.
      </p>
    </div>
  );
}

function InboxEmpty() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E7F8F4] text-[#0F766E]">
        <MessageSquare className="h-6 w-6" />
      </span>
      <p className="mt-4 text-[15px] font-semibold text-slate-900">Pick a resident from your units</p>
      <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-slate-500">
        Residents are grouped by the unit they live in, so each property stays easy to scan.
      </p>
      <span className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-400">
        <MessageSquare className="h-3.5 w-3.5" />
        Conversations open on the right
      </span>
    </div>
  );
}
