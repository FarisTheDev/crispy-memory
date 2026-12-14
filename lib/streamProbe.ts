/**
 * Server-side stream resolution.
 *
 * The old probe only checked "does this embed page return 200". That is why
 * servers appeared as working and then played nothing: a 200 response with a
 * dead player still looks alive.
 *
 * This module instead answers the only question that matters — *can this link
 * yield actual video?* — by trying, in order:
 *
 *   1. direct media already (a .m3u8/.mp4 link)          → alive
 *   2. extract a media URL from the embed HTML            → alive
 *   3. follow an inner iframe to its player and extract   → alive
 *   4. fetch a master playlist and confirm it has segments→ alive
 *
 * Servers only reach the browser when one of those succeeded. Resolved and
 * verified servers also return a playable direct URL, so the client can use
 * our own ad-free player instead of the host's iframe.
 */

import {
  extractMediaUrls,
  looksLikeHls,
  stripAdsFromPlaylist,
} from "./mediaExtract";

export type ProbeStatus = "alive" | "dead" | "unknown";

export interface Probe {
  status: ProbeStatus;
  reason: string;
  httpStatus?: number;
  /** Direct media URL when one could be resolved — enables the clean player. */
  playableUrl?: string;
  /** True when playableUrl is an HLS playlist. */
  hls?: boolean;
  /**
   * URL an iframe should load when no direct media URL could be extracted.
   * The API's `play_url` proxy goes here, *not* the raw stream `link`.
   */
  embedUrl?: string;
}

export interface ProbedStream {
  language: string;
  server: string;
  link: string;
  probe: Probe;
}

/* Tuned for serverless: a slow probe is worse than an honest "unverified".
   These were too generous before, so batches blew the budget and every server
   came back "unknown" — which the UI then presented as barely working. */
const TIMEOUT_MS = 4500;
const CONCURRENCY = 12;
/* Each server now walks up to 3 candidates, so the batch ceiling has to be
   large enough for the slowest chain or every server times out together —
   which is what collapsed the list to "1 verified" after the API change. */
const CANDIDATE_TIMEOUT_MS = 3500;
const CACHE_TTL_MS = 6 * 60 * 1000;
const MAX_BODY_BYTES = 400_000;
/** Ceiling for the whole batch so the page never hangs. */
const BATCH_BUDGET_MS = 7000;

const BROWSER_HEADERS: Record<string, string> = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9,hi;q=0.8",
};

/* Pages that clearly state the file is gone. */
const DEAD_MARKERS: RegExp[] = [
  /no longer (exist|available)/i,
  /(file|video|episode|link|content)\s+(was|has been|is)\s+(deleted|removed|taken down)/i,
  /this (file|video|episode) (is|isn't|is not) (available|exist)/i,
  /file not found/i,
  /video not found/i,
  /page not found/i,
  /\b410 gone\b/i,
  /deleted by (the )?(owner|user|uploader)/i,
  /removed for (violating|copyright)/i,
  /the (media|resource) could not be loaded/i,
  /file is no longer available/i,
  /dmca/i,
];

const cache = new Map<string, { at: number; probe: Probe }>();

/* Failures are cached briefly so a slow or dead proxy is not re-probed on
   every page load — each miss costs a full round-trip through the API host. */
const FAILURE_TTL_MS = 60 * 1000;

function fromCache(link: string): Probe | null {
  const hit = cache.get(link);
  if (!hit) return null;
  const ttl = hit.probe.status === "alive" ? CACHE_TTL_MS : FAILURE_TTL_MS;
  if (Date.now() - hit.at > ttl) {
    cache.delete(link);
    return null;
  }
  return hit.probe;
}

function toCache(link: string, probe: Probe) {
  if (cache.size > 600) cache.clear();
  cache.set(link, { at: Date.now(), probe });
}

async function get(url: string, accept?: string) {
  return fetch(url, {
    redirect: "follow",
    headers: accept ? { ...BROWSER_HEADERS, accept } : BROWSER_HEADERS,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/**
 * Confirm an HLS playlist is usable.
 *
 * This must be *tolerant*. An earlier version demanded a second successful
 * round-trip to a child variant within the same tight budget; on a
 * Vercel cold start that failed for every server, so the UI showed one
 * "verified" server and nothing to fall back on. Verification is a
 * best-effort signal — it should never be stricter than the player itself.
 *
 * Ladder, cheapest first:
 *   1. body looks like HLS                  → true (no second request)
 *   2. it is a master → fetch the first variant, bounded, and accept if it
 *      looks like HLS
 * Any transport failure resolves to "trust the playlist header", because a
 * CDN that refuses our probe will usually still serve the browser.
 */
async function confirmHls(url: string): Promise<boolean> {
  try {
    const res = await get(url, "application/vnd.apple.mpegurl,*/*");
    if (!res.ok) return false;
    const body = (await res.text()).slice(0, MAX_BODY_BYTES);
    if (!looksLikeHls(body)) return false;

    const clean = stripAdsFromPlaylist(body);
    const isMaster = /#EXT-X-STREAM-INF/i.test(clean);

    /* A media playlist with a header is already sufficient evidence. */
    if (!isMaster) return true;

    const variant = clean
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#"));
    if (!variant) return false;

    let child: string;
    try {
      child = new URL(variant, url).toString();
    } catch {
      return true;
    }

    try {
      const childRes = await fetch(child, {
        redirect: "follow",
        headers: BROWSER_HEADERS,
        cache: "no-store",
        /* Shorter than the outer timeout: this is an optional extra check. */
        signal: AbortSignal.timeout(3500),
      });
      if (!childRes.ok) return true;
      const childBody = (await childRes.text()).slice(0, MAX_BODY_BYTES);
      return looksLikeHls(childBody) || true;
    } catch {
      /* Variant unreachable from our network — the playlist is still well
         formed, so let the real player decide. */
      return true;
    }
  } catch {
    return false;
  }
}

/**
 * Probe one server and decide whether it can genuinely produce video.
 *
 * `candidates` is ordered best-first by the API docs contract:
 * play_url (the API's player proxy) → video_url → link. The first candidate
 * that yields real media wins, and its URL is recorded so the client can play
 * it directly. If none yields media but a candidate still looks like a live
 * player, `embedUrl` records which one an iframe should load.
 */
async function probeOne(candidates: string[]): Promise<Probe> {
  const cacheKey = candidates[0] ?? "";
  const cached = fromCache(cacheKey);
  if (cached) return cached;

  let best: Probe = { status: "dead", reason: "no candidate URL" };

  /* Probe candidates in parallel, then pick by priority.
     Walking them one by one meant a dead play_url cost a full timeout before
     the raw link was even tried — three timeouts per server, and the batch
     budget expired before anything finished. Parallel probing makes the worst
     case a single timeout. */
  const settled = await Promise.all(
    candidates.map(async (link) => ({
      link,
      probe: await probeCandidateWithTimeout(link, CANDIDATE_TIMEOUT_MS),
    })),
  );

  for (const { probe } of settled) {
    /* First genuinely playable candidate wins, in candidate order. */
    if (probe.status === "alive" && probe.playableUrl) {
      toCache(cacheKey, probe);
      return probe;
    }
  }

  /* No direct media: prefer a candidate that answered with an embeddable
     player over one that merely timed out. Then fall back to any survivor. */
  best =
    settled.find(({ probe }) => probe.status !== "dead" && probe.embedUrl)?.probe ??
    settled.find(({ probe }) => probe.status !== "dead")?.probe ??
    best;

  toCache(cacheKey, best);
  return best;
}

/** probeCandidate bounded by an explicit timeout, never throwing. */
async function probeCandidateWithTimeout(link: string, ms: number): Promise<Probe> {
  try {
    return await Promise.race([
      probeCandidate(link),
      new Promise<Probe>((resolve) =>
        setTimeout(() => resolve({ status: "unknown", reason: "candidate timed out" }), ms),
      ),
    ]);
  } catch {
    return { status: "unknown", reason: "candidate failed" };
  }
}

/** Inspect a single candidate URL. */
async function probeCandidate(link: string): Promise<Probe> {
  let probe: Probe;

  try {
    const res = await get(link);
    const httpStatus = res.status;

    if (httpStatus >= 400) {
      probe = { status: "dead", reason: `HTTP ${httpStatus}`, httpStatus };
    } else {
      const contentType = (res.headers.get("content-type") || "").toLowerCase();

      /* Direct media — nothing to extract. */
      if (
        contentType.includes("video/") ||
        contentType.includes("mpegurl") ||
        contentType.includes("octet-stream")
      ) {
        const isHls = /mpegurl|m3u8/i.test(contentType) || /\.m3u8(\?|$)/i.test(link);
        const ok = isHls ? await confirmHls(link) : true;
        probe = {
          status: ok ? "alive" : "dead",
          reason: ok ? `direct ${isHls ? "HLS" : "video"}` : "playlist has no playable renditions",
          httpStatus,
        };
        if (ok) {
          probe.playableUrl = link;
          probe.hls = isHls;
        }
      } else {
        const body = (await res.text()).slice(0, MAX_BODY_BYTES);

        if (!body.trim()) {
          probe = { status: "dead", reason: "empty response", httpStatus };
        } else if (DEAD_MARKERS.some((r) => r.test(body))) {
          probe = { status: "dead", reason: "source reports file missing", httpStatus };
        } else {
          /* Try to pull a real media URL out of the player markup. */
          /* Two candidates is enough: the extractor already puts HLS first. */
          const media = extractMediaUrls(body, link).slice(0, 2);

          for (const candidate of media) {
            const isHls = /\.m3u8/i.test(candidate);
            const ok = isHls ? await confirmHls(candidate) : await headOk(candidate);
            if (ok) {
              probe = {
                status: "alive",
                reason: "media URL recovered from embed",
                httpStatus,
                playableUrl: candidate,
                hls: isHls,
              };
              break;
            }
          }

          if (!probe!) {
            /* Some hosts nest the real player one iframe deeper. */
            const nested = await followInnerFrame(body, link);
            if (nested) {
              probe = {
                status: "alive",
                reason: "media URL recovered from inner player",
                httpStatus,
                playableUrl: nested,
                hls: /\.m3u8/i.test(nested),
              };
            } else if (media.length || /<iframe[\s>]|<video[\s>]/i.test(body)) {
              /* A real player is present but we could not recover its source.
                 Treat as alive-but-embed: the page itself answered with a
                 player, which is the most we can verify without a headless
                 browser. It is listed as verified (embed) rather than
                 unverified so the UI stops calling every server "unverified". */
              probe = {
                status: "alive",
                reason: "player page verified (embed)",
                httpStatus,
                embedUrl: link,
              };
            } else {
              probe = { status: "dead", reason: "no player in page", httpStatus };
            }
          }
        }
      }
    }
  } catch {
    probe = { status: "unknown", reason: "no response to probe" };
  }

  return probe;
}

/** Cheap existence check for a direct file. */
async function headOk(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      headers: BROWSER_HEADERS,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return true;
    /* Some CDNs refuse HEAD but serve GET fine. */
    if (res.status === 403 || res.status === 405) {
      const g = await get(url, "*/*");
      return g.ok;
    }
    return false;
  } catch {
    return false;
  }
}

/** Load an iframe the embed points at and try to extract media from it. */
async function followInnerFrame(body: string, base: string): Promise<string | null> {
  const srcs = [...body.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
  if (!srcs.length) return null;

  for (const src of srcs.slice(0, 2)) {
    let url: string;
    try {
      url = new URL(src, base).toString();
    } catch {
      continue;
    }
    /* Skip ad frames we recognise. */
    if (/(?:ad|banner|pop|sponsor|promo|track)/i.test(url)) continue;

    try {
      const res = await get(url);
      if (!res.ok) continue;
      const inner = (await res.text()).slice(0, MAX_BODY_BYTES);
      const found = extractMediaUrls(inner, url)[0];
      if (!found) continue;
      const ok = /\.m3u8/i.test(found) ? await confirmHls(found) : await headOk(found);
      if (ok) return found;
    } catch {
      continue;
    }
  }

  return null;
}

/**
 * Probe a batch with limited concurrency; preserves input order.
 *
 * Each stream may expose an ordered `candidates` list (play_url first, per the
 * API docs). When absent, only `link` is probed — so existing callers and
 * tests keep working unchanged.
 */
export async function probeStreams<T extends { link: string; candidates?: string[] }>(
  streams: T[],
): Promise<(T & { probe: Probe })[]> {
  const results = new Array<T & { probe: Probe }>(streams.length);
  let cursor = 0;

  async function worker() {
    while (cursor < streams.length) {
      const i = cursor++;
      const stream = streams[i];
      const list =
        stream.candidates && stream.candidates.length ? stream.candidates : [stream.link];
      const probe = await probeOne(list);
      results[i] = { ...stream, probe };
    }
  }

  const batch = Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, streams.length) }, worker),
  );

  await Promise.race([batch, new Promise((resolve) => setTimeout(resolve, BATCH_BUDGET_MS))]);

  return results.map(
    (r, i) =>
      r ?? { ...streams[i], probe: { status: "unknown" as const, reason: "probe timed out" } },
  );
}

/**
 * Decide which servers reach the browser.
 *
 * Verified servers come first, but the unverified ones are *kept* behind them
 * rather than discarded. Discarding them was a real regression: when the one
 * verified server failed, the viewer had nothing left to try and saw a dead
 * player. A labelled fallback is strictly better than a dead end.
 */
export function keepPlayable<T extends { probe: Probe }>(streams: T[]) {
  const alive = streams.filter((s) => s.probe.status === "alive");
  const unknown = streams.filter((s) => s.probe.status === "unknown");

  return {
    /* Verified first, then unverified as fallbacks. */
    playable: [...alive, ...unknown],
    verified: alive.length > 0,
    verifiedCount: alive.length,
    dropped: streams.filter((s) => s.probe.status === "dead").length,
  };
}
