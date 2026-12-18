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
  /** Direct media URL recovered server-side — playable without the embed. */
  playableUrl?: string;
  /** API player-proxy URL — the iframe src the API docs prescribe. */
  play_url?: string | null;
  /** URL an iframe should load when no direct media was found. */
  embedUrl?: string | null;
  hls?: boolean;
  /** True when a direct URL is available (no third-party iframe needed). */
  direct?: boolean;
  /** Why the server was considered usable. */
  note?: string;
  /** Embed-only hosts (megaplay.buzz) reject our server-side proxy —
   *  the iframe must load their player URL directly. */
  raw?: boolean;
};

type Resolved = {
  ok: boolean;
  message?: string;
  streams?: Stream[];
  chosen?: Stream | null;
  downloads?: { server: string; quality: string; link: string; language: string }[];
};

const isDirect = (u: string) => /\.(m3u8|mp4|mkv|webm)(\?|$)/i.test(u);

/**
 * The URL we actually play.
 *
 * A server resolved to real media is played through our own player, with HLS
 * routed through /api/hls so ad breaks are stripped and the CDN gets the
 * Referer it expects. Only when nothing could be resolved do we fall back to
 * embedding the provider's iframe (which is where the ads live).
 */
/**
 * The embed URL for a stream.
 *
 * The API reference is explicit: use `play_url` as the iframe `src`, not
 * `link`. Its player route detects direct HLS/MP4 and rewrites nested frames
 * for us, which is why direct `link` embeds broke intermittently.
 *
 * So play_url leads. Its proxy can be slow (upstream up to 25s), which is why
 * the earlier "timeout of 10000ms exceeded" appeared — the raw `link` is kept
 * as the fallback in /api/embed's `f` parameter, and the shell will still
 * remount directly if the proxied page yields no player.
 */
function embedTarget(stream: Stream): { kind: "embed"; url: string; fallback?: string } {
  /* play_url FIRST — the API reference requires it as the iframe src.
     (embedUrl is whatever candidate the *probe* found playable, which may be
     the raw link; it is used only when no play_url exists at all.) */
  const primary = stream.play_url || stream.embedUrl || stream.link || "";
  const fallback =
    stream.embedUrl && stream.embedUrl !== primary
      ? stream.embedUrl
      : stream.link && stream.link !== primary
        ? stream.link
        : undefined;
  return { kind: "embed", url: primary, fallback };
}

function playTarget(stream: Stream | null): { kind: "direct" | "embed"; url: string } | null {
  if (!stream) return null;

  const directUrl = stream.playableUrl || stream.link;
  if (isDirect(directUrl)) {
    if (/\.m3u8(\?|$)/i.test(directUrl)) {
      return {
        kind: "direct",
        url: `/api/hls?u=${encodeURIComponent(directUrl)}&r=${encodeURIComponent(stream.link)}`,
      };
    }
    return { kind: "direct", url: directUrl };
  }

  return embedTarget(stream);
}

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
  year,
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
  /** Air year — pins the right season entry for MegaPlay/MAL lookup. */
  year?: number;
}) {
  const videoRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const artRef = useRef<Artplayer | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [data, setData] = useState<Resolved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  /* Tagged with the stream it came from, so a different server (or a retry)
     automatically shows a clean player with no effect needed to reset it. */
  const [playbackFailure, setPlaybackFailure] = useState<{ key: string; message: string } | null>(
    null,
  );
  /* Key of the stream whose direct playback failed and which should be
     retried as an embed instead of dead-ending on the error overlay. */
  const [embedFallback, setEmbedFallback] = useState<string | null>(null);
  /* Key of the stream whose proxied embed produced no player, so the direct
     provider iframe should be used instead. */
  const [directEmbedKey, setDirectEmbedKey] = useState<string | null>(null);
  const reported = useRef(0);

  const streams = data?.streams ?? [];
  const active = streams[index] ?? null;
  /* Identity of the current stream: index + retry + link. Used to scope
     failures and the embed fallback to this exact selection. */
  const activeKey = `${index}|${attempt}|${active?.link ?? ""}`;
  const useEmbedFallback = embedFallback !== null && embedFallback === activeKey;
  const target = useEmbedFallback && active ? embedTarget(active) : playTarget(active);
  const playsDirect = target?.kind === "direct";
  /* Embeds go through /api/embed so the pop-up shim runs on a same-origin
     document; if the proxied page fails to initialise a player, we remount
     the same server directly on the provider's origin (which always plays). */
  const directEmbed = directEmbedKey === activeKey;
  const embedInfo =
    target?.kind === "embed"
      ? (target as ReturnType<typeof embedTarget>)
      : null;
  /* Embed-only hosts (megaplay.buzz) must be framed directly — their
     player refuses our server-side /api/embed fetch context. */
  const useRawIframe = directEmbed || Boolean(active?.raw);
  const iframeSrc = embedInfo
    ? useRawIframe
      ? embedInfo.url
      : `/api/embed?u=${encodeURIComponent(embedInfo.url)}${
          embedInfo.fallback ? `&f=${encodeURIComponent(embedInfo.fallback)}` : ""
        }`
    : null;
  const verifiedCount = streams.filter((s) => s.verified).length;
  const playbackError =
    playbackFailure && playbackFailure.key === activeKey ? playbackFailure.message : null;

  /* Available servers are already verified backend-side. */
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setIndex(0);
    try {
      const res = await fetch("/api/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, season, episode, mediaType, year }),
        cache: "no-store",
      });
      const json = (await res.json()) as Resolved;
      if (!json.ok) throw new Error(json.message || "This episode isn't available yet");

      const list = json.streams ?? [];
      if (!list.length) throw new Error("No working server was found for this episode");

      setData(json);
      setEmbedFallback(null);
      setDirectEmbedKey(null);
      setPlaybackFailure(null);
      const chosenIdx = list.findIndex((s) => s.link === json.chosen?.link);
      setIndex(chosenIdx >= 0 ? chosenIdx : 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "This episode isn't available yet");
    } finally {
      setLoading(false);
    }
  }, [title, season, episode, mediaType, year]);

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

  /* Artplayer for direct media (HLS / MP4) — no third-party iframe, no ads. */
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !target || target.kind !== "direct") return;

    if (artRef.current) {
      artRef.current.destroy();
      artRef.current = null;
    }

    const art = new Artplayer({
      container: el,
      url: target.url,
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
            const hls = new Hls({ maxBufferLength: 30, enableWorker: true });
            hls.loadSource(url);
            hls.attachMedia(video);

            /* A stream that dies mid-way should not strand the viewer: skip to
               the next server once, then give up and show the error state. */
            let recovered = false;
            hls.on(Hls.Events.ERROR, (_event, data) => {
              if (!data.fatal || recovered) return;
              if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                recovered = true;
                hls.startLoad();
              }
            });
          } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
            video.src = url;
          }
        },
      },
    });

    art.on("video:error", () => {
      /* A direct media URL failed (expired token, geo block, dead CDN).
         Rather than dead-ending, fall back to the provider's embed for the
         same server — it often still plays — and only show the error overlay
         if the embed also fails. */
      if (embedFallback !== activeKey && active) {
        setEmbedFallback(activeKey);
        return;
      }
      setPlaybackFailure({
        key: activeKey,
        message: "This server stopped responding. Try another server.",
      });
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
  }, [target, backdrop, poster, report, activeKey, embedFallback, active]);

  /* Self-healing for the proxied embed: same-origin, so we can inspect it.
     If after 4s it has produced neither a video element nor a nested player
     frame (the white-page / "Loading video…" symptoms), remount the SAME
     server directly on the provider's origin, which is known to play. */
  const embedMountRef = useRef(0);
  const handleEmbedLoad = useCallback(() => {
    if (directEmbed) return;
    const mount = ++embedMountRef.current;
    window.setTimeout(() => {
      if (embedMountRef.current !== mount) return;
      const el = iframeRef.current;
      if (!el) return;
      try {
        const doc = el.contentDocument;
        if (!doc) return;
        const hasPlayer =
          !!doc.querySelector("video") ||
          !!doc.querySelector("iframe") ||
          /jwplayer|flowplayer|plyr|hls|m3u8|videojs/i.test(doc.body?.innerHTML || "");
        if (!hasPlayer) setDirectEmbedKey(activeKey);
      } catch {
        /* cross-origin — nothing to inspect */
      }
    }, 4000);
  }, [activeKey, directEmbed]);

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
        {active && !playsDirect && (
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
          className={`${active && !playsDirect ? "" : "ml-auto"} flex items-center justify-center rounded-lg p-1.5 text-dim transition-colors hover:bg-white/5 hover:text-bright`}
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

        {!loading && !error && target?.kind === "embed" && iframeSrc && (
          <iframe
            key={iframeSrc}
            src={iframeSrc}
            title={`${title} ${heading}`}
            ref={iframeRef}
            onLoad={handleEmbedLoad}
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
          className={`absolute inset-0 ${
            !loading && !error && playsDirect && !playbackError ? "" : "hidden"
          }`}
        />

        {!loading && !error && playbackError && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-chassis-deep px-6 text-center">
            <AlertTriangle size={24} className="text-signal" />
            <p className="max-w-[46ch] text-[14px] font-medium text-bright">{playbackError}</p>
            <p className="max-w-[44ch] text-[11.5px] leading-relaxed text-dimmer">
              This source stopped serving video. Switch to another server below, or open the
              source directly in a new tab.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {streams.length > 1 && (
                <button
                  onClick={() => setIndex((i) => (i + 1) % streams.length)}
                  className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-[12px] font-medium text-bright hover:border-white/20"
                >
                  <RefreshCw size={13} /> Next server
                </button>
              )}
              <button
                onClick={() => setAttempt((a) => a + 1)}
                className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-[12px] font-medium text-dim hover:border-white/20 hover:text-bright"
              >
                <RefreshCw size={13} /> Recheck servers
              </button>
              {active && (
                <a
                  href={active.link}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-[12px] font-medium text-dim hover:border-white/20 hover:text-bright"
                >
                  <ExternalLink size={13} /> Open source
                </a>
              )}
            </div>
          </div>
        )}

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
              {verifiedCount} verified {verifiedCount === 1 ? "server" : "servers"}
              {streams.length > verifiedCount && (
                <span className="text-dimmer/70"> · {streams.length - verifiedCount} unverified</span>
              )}
            </span>
            {streams.map((s, i) => {
              const isActive = i === index;
              return (
                <button
                  key={`${s.server}-${s.link}`}
                  onClick={() => {
                    setEmbedFallback(null);
                                  setPlaybackFailure(null);
                    setIndex(i);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-medium transition-all ${
                    isActive
                      ? "border-signal/60 bg-signal/12 text-signal"
                      : "border-white/8 text-dim hover:border-white/15 hover:text-bright"
                  }`}
                >
                  {isActive && <Check size={10} />}
                  {s.server}
                  {s.verified ? (
                    <span
                      className="text-[8px] text-accent/70"
                      title={
                        s.direct
                          ? "Verified — plays directly, no ads"
                          : "Verified — plays in the provider's player"
                      }
                    >
                      ✓
                    </span>
                  ) : (
                    <span className="text-[8px] text-dimmer/70" title="Could not be verified — may not play">
                      ?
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
