"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, UserMinus, UserPlus, X } from "lucide-react";

type Relation = { state: string; outgoing: boolean } | null;

export function AddFriend({
  username,
  self,
  relation,
  requestId = null,
}: {
  username: string;
  self: boolean;
  relation: Relation;
  requestId?: string | null;
}) {
  const router = useRouter();
  const [stateRequestId, setId] = useState<string | null>(requestId);
  const [state, setState] = useState<Relation>(relation);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Request failed");
      setId(json.request?.id ?? null);
      setState({ state: "PENDING", outgoing: true });
      setMsg("Request sent");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  async function act(action: "accept" | "decline" | "cancel" | "remove") {
    if (!state) return;
    setBusy(true);
    try {
      const res = await fetch("/api/friends", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: stateRequestId, action }),
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || "Failed");
      }
      setState(action === "accept" ? { state: "ACCEPTED", outgoing: false } : null);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  if (self) return null;

  if (state?.state === "ACCEPTED") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 border border-tape/50 bg-tape/10 px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-tape">
          <Check size={12} /> Friends
        </span>
        <a
          href={`/chat?user=${username}`}
          className="border border-line px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim transition-colors hover:border-signal hover:text-signal"
        >
          Message
        </a>
        <button
          onClick={() => act("remove")}
          disabled={busy}
          className="flex items-center gap-1.5 text-dimmer transition-colors hover:text-signal"
          title="Remove friend"
        >
          <UserMinus size={13} />
        </button>
      </div>
    );
  }

  if (state?.state === "PENDING") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="border border-line px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim">
          {state.outgoing ? "Request pending" : "Wants to be friends"}
        </span>
        {!state.outgoing && stateRequestId && (
          <>
            <button
              onClick={() => act("accept")}
              disabled={busy}
              className="flex items-center gap-1.5 bg-signal px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-chassis"
            >
              {busy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Accept
            </button>
            <button
              onClick={() => act("decline")}
              disabled={busy}
              className="flex items-center gap-1.5 border border-line px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim hover:text-signal"
            >
              <X size={12} /> Decline
            </button>
          </>
        )}
        {state.outgoing && (
          <button
            onClick={() => act("cancel")}
            disabled={busy}
            className="text-dimmer transition-colors hover:text-signal"
            title="Cancel request"
          >
            <X size={14} />
          </button>
        )}
        {msg && <span className="micro !text-signal">{msg}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={send}
        disabled={busy}
        className="flex items-center gap-2 bg-signal px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-chassis transition-colors hover:bg-signal-soft disabled:opacity-60"
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
        Add friend
      </button>
      {msg && <span className="micro">{msg}</span>}
    </div>
  );
}
