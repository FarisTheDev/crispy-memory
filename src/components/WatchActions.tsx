"use client";

import { useEffect, useState } from "react";
import { Check, CircleDot, Loader2, Moon } from "lucide-react";

type State = "PLANNING" | "WATCHING" | "COMPLETED";

const OPTIONS: { key: State; label: string; icon: typeof Check }[] = [
  { key: "PLANNING", label: "Plan to watch", icon: Moon },
  { key: "WATCHING", label: "Watching", icon: CircleDot },
  { key: "COMPLETED", label: "Completed", icon: Check },
];

export function WatchActions({
  tmdbId,
  title,
  poster,
  backdrop,
  mediaType = "tv",
  season,
  episode,
  episodeTitle,
  totalEpisodes,
  initial,
}: {
  tmdbId: number;
  title: string;
  poster?: string | null;
  backdrop?: string | null;
  mediaType?: string;
  season: number;
  episode: number;
  episodeTitle?: string | null;
  totalEpisodes?: number | null;
  initial?: State | null;
}) {
  const [state, setState] = useState<State | null>(initial ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setState(initial ?? null), [initial]);

  async function save(next: State) {
    setBusy(true);
    try {
      const res = await fetch("/api/watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tmdbId,
          mediaType,
          title,
          posterUrl: poster,
          backdropUrl: backdrop,
          season,
          episode,
          episodeTitle,
          totalEpisodes,
          state: next,
          progressPct: next === "COMPLETED" ? 100 : 0,
        }),
      });
      if (res.ok) setState(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="micro mr-1 !text-dimmer">Status</span>
      {OPTIONS.map((o) => {
        const active = state === o.key;
        return (
          <button
            key={o.key}
            onClick={() => save(o.key)}
            disabled={busy}
            className={`flex items-center gap-2 border px-3.5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] transition-colors disabled:opacity-60 ${
              active
                ? o.key === "COMPLETED"
                  ? "border-tape bg-tape/10 text-tape"
                  : "border-signal bg-signal/10 text-signal"
                : "border-line text-dim hover:border-line-bright hover:text-bright"
            }`}
          >
            {busy && active ? <Loader2 size={12} className="animate-spin" /> : <o.icon size={12} />}
            {o.label}
          </button>
        );
      })}
      {state === "COMPLETED" && (
        <span className="micro !text-tape">Filed under Completed on your profile</span>
      )}
    </div>
  );
}
