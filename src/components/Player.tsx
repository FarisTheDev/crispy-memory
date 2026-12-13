"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Artplayer from "artplayer";
import Hls from "hls.js";
import {
  AlertTriangle,
  Check,
  Expand,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
} from "lucide-react";

type Stream = {
  language: string;
  server: string;
  link: string;
  verified?: boolean;
};

type Resolved = {
  ok: boolean;
  message?: string;
  streams?: Stream[];
  chosen?: Stream | null;
  downloads?: { server: string; quality: string; link: string; language: string }[];
};

const isDirect = (u: string) => /\.(m3u8|mp4|mkv|webm)(\?|$)/i.test(u);

export function Player({
  title,
  season,
  episode,
  tmdbId,
  poster,
  mediaType = "tv",
  episodeTitle,
  totalEpisodes,
  backdrop,
}: {
  title: string;
  season: number;
  episode: number;
  tmdbId: number;
  poster?: string | null;
  mediaType?: string;
  episodeTitle?: string | null;
  totalEpisodes?: number | null;
  backdrop?: string | null;
}) {
  const videoRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<Artplayer | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [data, setData] = useState<Resolved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const reported = useRef(0);

  const streams = data?.streams ?? [];
  const active = streams[index] ?? null;

  /* Available servers are already verified backend-side. */
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setIndex(0);
    try {
      const res = await fetch("/api/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, season, episode, mediaType }),
        cache: "no-store",
      });
      const json = (await res.json()) as Resolved;
      if (!json.ok) throw new Error(json.message || "This episode isn't available yet");

      const list = json.streams ?? [];
      if (!list.length) throw new Error("No working server was found for this episode");

      setData(json);
      const chosenIdx = list.findIndex((s) => s.link === json.chosen?.link);
      setIndex(chosenIdx >= 0 ? chosenIdx : 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "This episode isn't available yet");
    } finally {
      setLoading(false);
    }
  }, [title, season, episode, mediaType]);

  useEffect(() => {
    load();
  }, [load, attempt]);

  /* Progress reporting for the profile watchlist. */
  const report = useCallback(
    (pct: number, state: "WATCHING" | "COMPLETED" = "WATCHING") => {
      if (Math.abs(pct - reported.current) < 5 && state !== "COMPLETED") return;
      reported.current = pct;
      fetch("/api/watch", {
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
          progressPct: Math.round(pct),
          state,
        }),
      }).catch(() => {});
    },
    [tmdbId, mediaType, title, poster, backdrop, season, episode, episodeTitle, totalEpisodes],
  );

  /* Artplayer for direct media files (HLS / MP4). */
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !active || !isDirect(active.link)) return;

    if (artRef.current) {
      artRef.current.destroy();
      artRef.current = null;
    }

    const art = new Artplayer({
      container: el,
      url: active.link,
      poster: backdrop || poster || undefined,
      volume: 0.8,
      autoplay: true,
      pip: true,
      fullscreen: true,
      fullscreenWeb: true,
      setting: true,
      playbackRate: true,
      theme: "#FF4EA6",
      lang: "en",
      customType: {
        m3u8: (video: HTMLVideoElement, url: string) => {
          if (Hls.isSupported()) {
            const hls = new Hls({ maxBufferLength: 30 });
            hls.loadSource(url);
            hls.attachMedia(video);
          } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
            video.src = url;
          }
        },
      },
    });

    art.on("video:timeupdate", () => {
      const v = art.video;
      if (v.duration) report((v.currentTime / v.duration) * 100);
    });
    art.on("video:ended", () => report(100, "COMPLETED"));

    artRef.current = art;
    return () => {
      art.destroy();
      artRef.current = null;
    };
  }, [active, backdrop, poster, report]);

  const goFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const legacy = el as HTMLDivElement & { webkitRequestFullscreen?: () => void };
    if (typeof el.requestFullscreen === "function") void el.requestFullscreen();
    else legacy.webkitRequestFullscreen?.();
  }, []);

  const heading = `S${String(season).padStart(2, "0")} E${String(episode).padStart(2, "0")}`;

  return (
    <div
      ref={wrapperRef}
      className="overflow-hidden rounded-2xl border border-white/8 bg-chassis-deep shadow-2xl"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-white/5 px-4 py-2.5">
        <span className="text-[13px] font-medium text-bright">{heading}</span>
        {active && (
          <span className="hidden text-[12px] text-dimmer sm:inline">
            {active.language} · {active.server}
          </span>
        )}
        {active && !isDirect(active.link) && (
          <a
            href={active.link}
            target="_blank"
            rel="noreferrer noopener"
            className="ml-auto flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] font-medium text-dim transition-colors hover:bg-white/5 hover:text-bright"
            title="Open this server in a new tab if the embed is blocked"
          >
            <ExternalLink size={12} /> Open
          </a>
        )}
        <button
          onClick={goFullscreen}
          className={`${active && !isDirect(active.link) ? "" : "ml-auto"} flex items-center justify-center rounded-lg p-1.5 text-dim transition-colors hover:bg-white/5 hover:text-bright`}
          title="Fullscreen"
        >
          <Expand size={14} />
        </button>
      </div>

      <div className="relative aspect-video w-full overflow-hidden bg-black">
        {loading && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-chassis-deep">
            <Loader2 size={22} className="animate-spin text-signal" />
            <span className="text-[12px] text-dimmer">Checking servers…</span>
          </div>
        )}

        {!loading && error && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-chassis-deep px-6 text-center">
            <AlertTriangle size={24} className="text-signal" />
            <p className="max-w-[46ch] text-[14px] font-medium text-bright">{error}</p>
            <button
              onClick={() => setAttempt((a) => a + 1)}
              className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-[12px] font-medium text-bright hover:border-white/20"
            >
              <RefreshCw size={13} /> Check again
            </button>
          </div>
        )}

        {!loading && !error && active && !isDirect(active.link) && (
          <iframe
            key={active.link}
            src={active.link}
            title={`${title} ${heading}`}
            allowFullScreen
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media; gyroscope; accelerometer; clipboard-write"
            /*
              DO NOT add a `sandbox` attribute here.
              Embed providers (VidMoly / VidHide / FileMoon family — the
              "Watch/DL", "Moly" and "Play" servers) detect a sandboxed
              iframe and refuse to serve video, showing:
                "This video is not available due to sandboxed iframe!"
              Removing `sandbox` is the only reliable bypass. Trade-off:
              the embed can open pop-ups — use "Open in new tab" or switch
              servers if that happens. Direct m3u8/mp4 servers (Artplayer
              path above) never hit this issue.
            */
            referrerPolicy="origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        )}

        <div
          ref={videoRef}
          className={`absolute inset-0 ${!loading && !error && active && isDirect(active.link) ? "" : "hidden"}`}
        />

        {!loading && !error && !active && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-chassis-deep">
            <Play size={24} className="text-dimmer" />
            <span className="text-[12px] text-dimmer">No working server found</span>
          </div>
        )}
      </div>

      {!loading && !error && streams.length > 0 && (
        <div className="border-t border-white/5 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[11px] text-dimmer">
              {streams.length} working {streams.length === 1 ? "server" : "servers"}
            </span>
            {streams.map((s, i) => {
              const isActive = i === index;
              return (
                <button
                  key={`${s.server}-${s.link}`}
                  onClick={() => setIndex(i)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-medium transition-all ${
                    isActive
                      ? "border-signal/60 bg-signal/12 text-signal"
                      : "border-white/8 text-dim hover:border-white/15 hover:text-bright"
                  }`}
                >
                  {isActive && <Check size={10} />}
                  {s.server}
                  {s.verified && (
                    <span className="text-[8px] text-accent/70" title="Verified working">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {data?.downloads?.length ? (
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/5 pt-3">
              <span className="text-[10px] text-dimmer">Download</span>
              {data.downloads.slice(0, 4).map((d, i) => (
                <a
                  key={i}
                  href={d.link}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-[10px] text-dim transition-colors hover:text-accent"
                >
                  {d.quality} · {d.server}
                </a>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
