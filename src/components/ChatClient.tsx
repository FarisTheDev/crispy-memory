"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ArrowUp,
  Hash,
  Loader2,
  Plus,
  Send,
  Users,
  X,
} from "lucide-react";
import { Mark } from "@/components/Logo";

type Person = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
  online?: boolean;
};

type DM = {
  id: string;
  peer: Person;
  last: { body: string; createdAt: string; senderId: string } | null;
  lastMessageAt: string;
};

type Group = {
  id: string;
  name: string;
  description?: string | null;
  iconUrl?: string | null;
  owner: Person;
  members: { user: Person; role: string }[];
  memberCount?: number;
  myRole?: string;
  last?: { body: string; createdAt: string } | null;
};

type Msg = {
  id: string;
  body: string;
  senderId: string;
  createdAt: string;
  sender?: Person;
};

const MIN = 2;
const MAX = 10;

export function ChatClient({ me }: { me: Person }) {
  const params = useSearchParams();
  const router = useRouter();

  const [dms, setDms] = useState<DM[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [peer, setPeer] = useState<string | null>(params.get("user"));
  const [groupId, setGroupId] = useState<string | null>(params.get("group"));
  const [messages, setMessages] = useState<Msg[]>([]);
  const [thread, setThread] = useState<Group | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [newGroup, setNewGroup] = useState(false);
  const [tab, setTab] = useState<"dm" | "group">(params.get("group") ? "group" : "dm");
  const bottom = useRef<HTMLDivElement>(null);

  const loadLists = useCallback(async () => {
    const [c, f, g] = await Promise.all([
      fetch("/api/chat", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { conversations: [] })),
      fetch("/api/friends/list", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { friends: [] })),
      fetch("/api/groups", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { groups: [] })),
    ]);
    setDms(c.conversations ?? []);
    setFriends(f.friends ?? []);
    setGroups(g.groups ?? []);
  }, []);

  useEffect(() => {
    loadLists();
  }, [loadLists]);

  /* Poll the open thread */
  const loadThread = useCallback(async () => {
    if (!peer && !groupId) {
      setMessages([]);
      setThread(null);
      return;
    }
    try {
      const url = peer ? `/api/chat?user=${encodeURIComponent(peer)}` : `/api/groups?groupId=${groupId}`;
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not load thread");
        setMessages([]);
        return;
      }
      setError(null);
      setMessages(json.messages ?? []);
      if (json.group) setThread(json.group);
    } catch {
      setError("Network hiccup while loading the thread");
    }
  }, [peer, groupId]);

  useEffect(() => {
    loadThread();
    const t = setInterval(loadThread, 4000);
    return () => clearInterval(t);
  }, [loadThread]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const res = await fetch(groupId && !peer ? "/api/groups" : "/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          groupId && !peer ? { action: "send", groupId, body: text } : { to: peer, body: text },
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Send failed");
      setDraft("");
      await loadThread();
      await loadLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Send failed");
    } finally {
      setBusy(false);
    }
  }

  function openDM(username: string) {
    setPeer(username);
    setGroupId(null);
    setTab("dm");
    setComposerOpen(true);
    router.replace(`/chat?user=${username}`);
  }

  function openGroup(id: string) {
    setGroupId(id);
    setPeer(null);
    setTab("group");
    router.replace(`/chat?group=${id}`);
  }

  const title = peer
    ? (dms.find((d) => d.peer.username === peer)?.peer.displayName ?? `@${peer}`)
    : thread?.name ?? "Select a group";

  return (
    <div className="grid grid-cols-12 gap-4">
      {/* Roster */}
      <aside className="col-span-12 lg:col-span-4 xl:col-span-3">
        <div className="flex border border-line">
          {(["dm", "group"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 py-2.5 font-mono text-[10px] uppercase tracking-[0.18em] transition-colors ${
                tab === t ? "bg-signal text-chassis" : "text-dimmer hover:text-bright"
              }`}
            >
              {t === "dm" ? "Direct" : "Groups"}
            </button>
          ))}
        </div>

        {tab === "dm" ? (
          <ul className="mt-3 space-y-1.5">
            {dms.length === 0 && friends.length === 0 && (
              <li className="border border-dashed border-line px-4 py-5 text-[13.5px] text-dimmer">
                No friends yet — send a request from the Inbox.
              </li>
            )}
            {friends.map((f) => {
              const dm = dms.find((d) => d.peer.username === f.username);
              const active = peer === f.username;
              return (
                <li key={f.id}>
                  <button
                    onClick={() => openDM(f.username)}
                    className={`flex w-full items-center gap-3 border p-2.5 text-left transition-colors ${
                      active ? "border-signal/70 bg-signal/8" : "border-line bg-panel hover:border-line-bright"
                    }`}
                  >
                    <span className="relative h-9 w-9 shrink-0 overflow-hidden border border-line bg-chassis">
                      {f.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={f.avatarUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center">
                          <Mark className="h-4 w-4 opacity-70" />
                        </span>
                      )}
                      {f.online && (
                        <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-signal" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] text-bright">{f.displayName}</span>
                        {f.role === "OWNER" && (
                          <span className="bg-tape px-1 font-mono text-[8.5px] text-chassis">OWNER</span>
                        )}
                      </span>
                      <span className="block truncate text-[12px] text-dimmer">
                        {dm?.last?.body ?? "Say hello"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <button
              onClick={() => setNewGroup(true)}
              className="mt-3 flex w-full items-center justify-center gap-2 border border-line px-3 py-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim transition-colors hover:border-signal hover:text-signal"
            >
              <Plus size={13} /> New group · {MIN}–{MAX}
            </button>
            <ul className="mt-3 space-y-1.5">
              {groups.length === 0 && (
                <li className="border border-dashed border-line px-4 py-5 text-[13.5px] text-dimmer">
                  No groups. Create one with 2–10 people.
                </li>
              )}
              {groups.map((g) => {
                const active = groupId === g.id;
                return (
                  <li key={g.id}>
                    <button
                      onClick={() => openGroup(g.id)}
                      className={`flex w-full items-center gap-3 border p-2.5 text-left transition-colors ${
                        active ? "border-signal/70 bg-signal/8" : "border-line bg-panel hover:border-line-bright"
                      }`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-line bg-chassis">
                        <Hash size={15} className="text-signal" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] text-bright">{g.name}</span>
                        <span className="micro tabular">
                          {g.memberCount ?? g.members.length} / {MAX} · {g.myRole ?? "MEMBER"}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </aside>

      {/* Thread */}
      <section className="col-span-12 flex min-h-[60vh] flex-col border border-line bg-panel lg:col-span-8 xl:col-span-9">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <span className="micro block">{peer ? "Direct message" : "Group"}</span>
            <h2 className="truncate text-[15px] text-bright">{title}</h2>
          </div>
          {thread && !peer && (
            <span className="micro flex shrink-0 items-center gap-1.5 tabular">
              <Users size={12} /> {thread.members.length}/{MAX}
            </span>
          )}
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" style={{ maxHeight: "56vh" }}>
          {!peer && !groupId && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <Mark className="h-10 w-10 opacity-70" />
              <p className="micro">Pick a friend or a group to start</p>
            </div>
          )}
          {error && (
            <p className="border border-signal/50 bg-signal/10 px-3 py-2 text-[13px] text-signal-soft">
              {error}
            </p>
          )}
          {messages.map((m) => {
            const mine = m.senderId === me.id;
            return (
              <div key={m.id} className={`flex gap-2.5 ${mine ? "justify-end" : ""}`}>
                {!mine && (
                  <span className="h-8 w-8 shrink-0 overflow-hidden border border-line bg-chassis">
                    {m.sender?.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.sender.avatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center">
                        <Mark className="h-3.5 w-3.5 opacity-70" />
                      </span>
                    )}
                  </span>
                )}
                <div className={`max-w-[76%] ${mine ? "text-right" : ""}`}>
                  {!mine && (
                    <span className="micro mb-1 block">
                      {m.sender?.displayName ?? "member"}
                      {m.sender?.role === "OWNER" && (
                        <span className="ml-1.5 bg-tape px-1 !text-chassis">OWNER</span>
                      )}
                    </span>
                  )}
                  <p
                    className={`inline-block break-words px-3 py-2 text-[14px] leading-relaxed ${
                      mine
                        ? "bg-signal text-chassis"
                        : "border border-line bg-chassis text-bright"
                    }`}
                  >
                    {m.body}
                  </p>
                  <span className="micro mt-1 block tabular">
                    {new Date(m.createdAt).toLocaleTimeString("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </div>
            );
          })}
          <div ref={bottom} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex items-center gap-2 border-t border-line p-3"
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              peer || groupId ? "Type a message…" : "Open a conversation first"
            }
            disabled={!peer && !groupId}
            className="flex-1 border border-line bg-chassis px-3 py-3 text-[14px] text-bright outline-none transition-colors placeholder:text-dimmer focus:border-signal disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!draft.trim() || busy || (!peer && !groupId)}
            className="flex h-[46px] w-[46px] items-center justify-center bg-signal text-chassis transition-colors hover:bg-signal-soft disabled:opacity-40"
            aria-label="Send"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </section>

      {newGroup && (
        <NewGroupModal
          friends={friends}
          onClose={() => setNewGroup(false)}
          onCreated={(id) => {
            setNewGroup(false);
            loadLists().then(() => openGroup(id));
          }}
        />
      )}
    </div>
  );
}

function NewGroupModal({
  friends,
  onClose,
  onCreated,
}: {
  friends: Person[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = picked.length + 1;
  const valid = total >= MIN && total <= MAX && name.trim().length >= 2;

  function toggle(username: string) {
    setPicked((p) =>
      p.includes(username) ? p.filter((x) => x !== username) : p.length + 1 < MAX ? [...p, username] : p,
    );
    setError(null);
  }

  async function create() {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "create", name: name.trim(), members: picked }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not create the group");
      onCreated(json.group.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the group");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-chassis-deep/85 px-4 backdrop-blur">
      <div className="w-full max-w-[520px] border border-line bg-panel p-5">
        <div className="flex items-start justify-between">
          <div>
            <span className="micro block">New group</span>
            <h3 className="display mt-2 text-[30px] text-bright">Open a room</h3>
          </div>
          <button onClick={onClose} className="text-dimmer hover:text-bright">
            <X size={18} />
          </button>
        </div>

        <label className="mt-5 block">
          <span className="micro mb-1.5 block">Group name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="Friday night dub"
            className="w-full border border-line bg-chassis px-3 py-3 text-[14px] text-bright outline-none focus:border-signal"
          />
        </label>

        <div className="mt-4 flex items-center justify-between">
          <span className="micro">Members · friends only</span>
          <span
            className={`font-mono text-[11px] tabular ${
              total < MIN || total > MAX ? "text-signal" : "text-tape"
            }`}
          >
            {total} / {MAX}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap gap-2">
          <span className="flex items-center gap-2 border border-tape/50 bg-tape/10 px-2.5 py-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-tape">
            <Hash size={11} /> you
          </span>
          {friends.map((f) => {
            const on = picked.includes(f.username);
            return (
              <button
                key={f.id}
                onClick={() => toggle(f.username)}
                className={`border px-2.5 py-2 font-mono text-[10.5px] uppercase tracking-[0.14em] transition-colors ${
                  on
                    ? "border-signal bg-signal/12 text-signal"
                    : "border-line text-dim hover:border-line-bright hover:text-bright"
                }`}
              >
                @{f.username}
              </button>
            );
          })}
        </div>
        {friends.length === 0 && (
          <p className="mt-2 text-[13px] text-dimmer">
            Add friends first — a group needs at least {MIN} people.
          </p>
        )}

        <p className="micro mt-4 leading-relaxed">
          Strictly {MIN} minimum, {MAX} maximum — enforced here and on the server.
        </p>

        {error && (
          <p className="mt-3 border border-signal/50 bg-signal/10 px-3 py-2 text-[13px] text-signal-soft">
            {error}
          </p>
        )}

        <div className="mt-5 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 border border-line px-4 py-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim transition-colors hover:text-bright"
          >
            Cancel
          </button>
          <button
            onClick={create}
            disabled={!valid || busy}
            className="flex flex-1 items-center justify-center gap-2 bg-signal px-4 py-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-chassis transition-colors hover:bg-signal-soft disabled:opacity-40"
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <ArrowUp size={13} />}
            Create group
          </button>
        </div>
      </div>
    </div>
  );
}
