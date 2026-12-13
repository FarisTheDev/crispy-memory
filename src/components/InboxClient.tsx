"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Check,
  Loader2,
  Mail,
  Search,
  UserPlus,
  X,
} from "lucide-react";
import { Mark } from "@/components/Logo";

type Person = {
  id?: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: string;
  bio?: string | null;
};
type Request = { id: string; createdAt: string; requester?: Person; addressee?: Person };
type Note = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

export function InboxClient({
  initialIncoming,
  initialOutgoing,
  initialNotes,
  me,
}: {
  initialIncoming: Request[];
  initialOutgoing: Request[];
  initialNotes: Note[];
  me: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"requests" | "notifications">("requests");
  const [incoming, setIncoming] = useState(initialIncoming);
  const [outgoing, setOutgoing] = useState(initialOutgoing);
  const [notes, setNotes] = useState(initialNotes);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<
    { username: string; displayName: string; avatarUrl: string | null; role: string; self: boolean; relation: { state: string; outgoing: boolean } | null }[]
  >([]);
  const [searching, setSearching] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/inbox", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setIncoming(json.incoming);
    setOutgoing(json.outgoing);
    setNotes(json.notifications);
  }, []);

  useEffect(() => {
    const t = setInterval(refresh, 12000);
    return () => clearInterval(t);
  }, [refresh]);

  async function respond(id: string, action: "accept" | "decline" | "cancel") {
    setBusy(id);
    try {
      const res = await fetch("/api/friends", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      if (res.ok) await refresh();
    } finally {
      setBusy(null);
      router.refresh();
    }
  }

  async function search(term: string) {
    setQ(term);
    if (term.trim().length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(`/api/friends?q=${encodeURIComponent(term)}`);
      const json = await res.json();
      setResults(json.results ?? []);
    } finally {
      setSearching(false);
    }
  }

  async function add(username: string) {
    setBusy(username);
    try {
      await fetch("/api/friends", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username }),
      });
      await refresh();
      await search(q);
    } finally {
      setBusy(null);
      router.refresh();
    }
  }

  async function markAll() {
    await fetch("/api/inbox", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    setNotes((n) => n.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })));
    router.refresh();
  }

  const unread = notes.filter((n) => !n.readAt).length;

  return (
    <div className="grid grid-cols-12 gap-6">
      {/* Requests */}
      <div className="col-span-12 lg:col-span-7">
        <div className="flex items-center gap-2 border-b border-line pb-3">
          <span className="micro">Friend requests</span>
          <span className="font-mono text-[11px] tabular text-signal">
            {String(incoming.length).padStart(2, "0")}
          </span>
        </div>

        {incoming.length === 0 ? (
          <p className="mt-4 border border-dashed border-line px-4 py-6 text-[13.5px] text-dimmer">
            No pending requests. Search for a username on the right to send one.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {incoming.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-3 border border-line bg-panel p-3"
              >
                <Avatar person={r.requester!} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] text-bright">{r.requester!.displayName}</p>
                  <p className="micro">@{r.requester!.username}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => respond(r.id, "accept")}
                    disabled={busy === r.id}
                    className="flex items-center gap-1.5 bg-signal px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-chassis disabled:opacity-60"
                  >
                    {busy === r.id ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                    Accept
                  </button>
                  <button
                    onClick={() => respond(r.id, "decline")}
                    disabled={busy === r.id}
                    className="flex items-center gap-1.5 border border-line px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-dim hover:text-signal"
                  >
                    <X size={11} /> Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {outgoing.length > 0 && (
          <>
            <div className="mt-8 flex items-center gap-2 border-b border-line pb-3">
              <span className="micro">Sent</span>
              <span className="font-mono text-[11px] tabular text-dimmer">
                {String(outgoing.length).padStart(2, "0")}
              </span>
            </div>
            <ul className="mt-4 space-y-2">
              {outgoing.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center gap-3 border border-line bg-panel/60 p-3"
                >
                  <Avatar person={r.addressee!} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] text-dim">{r.addressee!.displayName}</p>
                    <p className="micro">awaiting · @{r.addressee!.username}</p>
                  </div>
                  <button
                    onClick={() => respond(r.id, "cancel")}
                    className="micro transition-colors hover:!text-signal"
                  >
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Search + notifications */}
      <div className="col-span-12 lg:col-span-5">
        <div className="border border-line bg-panel p-4">
          <span className="micro block">Find by username</span>
          <div className="mt-3 flex items-center gap-2 border border-line bg-chassis px-3">
            <Search size={14} className="text-dimmer" />
            <input
              value={q}
              onChange={(e) => search(e.target.value)}
              placeholder="faris"
              className="w-full bg-transparent py-2.5 text-[14px] text-bright outline-none placeholder:text-dimmer"
            />
            {searching && <Loader2 size={13} className="animate-spin text-signal" />}
          </div>

          <ul className="mt-3 space-y-2">
            {results.map((r) => (
              <li key={r.username} className="flex items-center gap-3">
                <Avatar person={r} small />
                <Link
                  href={`/profile/${r.username}`}
                  className="min-w-0 flex-1 truncate text-[13.5px] text-bright hover:text-signal-soft"
                >
                  {r.displayName} <span className="micro">@{r.username}</span>
                </Link>
                {r.self ? (
                  <span className="micro">you</span>
                ) : r.relation?.state === "ACCEPTED" ? (
                  <Link href={`/chat?user=${r.username}`} className="micro hover:!text-signal">
                    message
                  </Link>
                ) : r.relation?.state === "PENDING" ? (
                  <span className="micro !text-tape">pending</span>
                ) : (
                  <button
                    onClick={() => add(r.username)}
                    disabled={busy === r.username}
                    className="flex items-center gap-1.5 border border-signal/60 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-signal disabled:opacity-60"
                  >
                    {busy === r.username ? <Loader2 size={11} className="animate-spin" /> : <UserPlus size={11} />}
                    Add
                  </button>
                )}
              </li>
            ))}
            {q.length >= 2 && results.length === 0 && !searching && (
              <li className="micro">No account matches “{q}”</li>
            )}
          </ul>
        </div>

        <div className="mt-6 flex items-center justify-between border-b border-line pb-3">
          <span className="flex items-center gap-2">
            <Bell size={13} className={unread ? "text-tape" : "text-dimmer"} />
            <span className="micro">Notifications</span>
            {unread > 0 && (
              <span className="bg-tape px-1.5 py-0.5 font-mono text-[9.5px] tabular text-chassis">
                {unread}
              </span>
            )}
          </span>
          <button
            onClick={markAll}
            className="micro transition-colors hover:!text-signal"
            disabled={unread === 0}
          >
            Mark all read
          </button>
        </div>

        <ul className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
          {notes.length === 0 && (
            <li className="border border-dashed border-line px-4 py-5 text-[13.5px] text-dimmer">
              Nothing yet — friend requests, group invites and DMs land here.
            </li>
          )}
          {notes.map((n) => (
            <li
              key={n.id}
              className={`border p-3 transition-colors ${
                n.readAt ? "border-line bg-panel/50" : "border-tape/40 bg-tape/6"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <Mail size={13} className={`mt-0.5 shrink-0 ${n.readAt ? "text-dimmer" : "text-tape"}`} />
                <div className="min-w-0">
                  <p className="text-[13.5px] leading-snug text-bright">{n.title}</p>
                  {n.body && <p className="mt-1 text-[12.5px] text-dim">{n.body}</p>}
                  <div className="mt-1.5 flex items-center gap-3">
                    <span className="micro tabular">
                      {new Date(n.createdAt).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {n.href && (
                      <Link href={n.href} className="micro hover:!text-signal">
                        open →
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Avatar({ person, small = false }: { person: Person; small?: boolean }) {
  const size = small ? "h-8 w-8" : "h-10 w-10";
  return (
    <span
      className={`${size} relative flex shrink-0 items-center justify-center overflow-hidden border border-line bg-chassis`}
    >
      {person.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.avatarUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        <Mark className="h-4 w-4 opacity-80" />
      )}
      {person.role === "OWNER" && (
        <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-tape" />
      )}
    </span>
  );
}
