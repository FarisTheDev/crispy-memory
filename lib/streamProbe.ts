/**
 * Server-side stream verification.
 *
 * Every server returned by the ToonsWorld API is fetched once and inspected:
 *   • HTTP 4xx/5xx, empty bodies and "file removed" pages  → dead
 *   • video/m3u8 content types or a detected player markup → alive
 *   • timeouts / bot walls where we cannot tell             → unknown
 *
 * The player only receives verified ("alive") servers. Unknowns are used as a
 * last resort if nothing verified, so an episode is never a blank screen.
 */

export type ProbeStatus = "alive" | "dead" | "unknown";

export interface Probe {
  status: ProbeStatus;
  reason: string;
  httpStatus?: number;
}

export interface ProbedStream {
  language: string;
  server: string;
  link: string;
  probe: Probe;
}

const TIMEOUT_MS = 4000;
const CONCURRENCY = 14;
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_BODY_BYTES = 250_000;
/** Hard ceiling for the whole batch so the page never waits long. */
const BATCH_BUDGET_MS = 6500;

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
];

/* Positive signals that a real player is present. */
const ALIVE_MARKERS: RegExp[] = [
  /<video[\s>]/i,
  /\.m3u8/i,
  /\.mp4(\?|"|'|\s|$)/i,
  /<iframe[\s>]/i,
  /jwplayer/i,
  /\bvideojs\b/i,
  /\bplyr\b/i,
  /playerjs/i,
  /\bflowplayer\b/i,
  /sources\s*:\s*\[/i,
  /file\s*:\s*["']https?:/i,
  /<source[\s>]/i,
];

const BROWSER_HEADERS: Record<string, string> = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9,hi;q=0.8",
};

const cache = new Map<string, { at: number; probe: Probe }>();

function fromCache(link: string): Probe | null {
  const hit = cache.get(link);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(link);
    return null;
  }
  return hit.probe;
}

function toCache(link: string, probe: Probe) {
  if (cache.size > 400) cache.clear();
  cache.set(link, { at: Date.now(), probe });
}

async function probeOne(link: string): Promise<Probe> {
  const cached = fromCache(link);
  if (cached) return cached;

  let probe: Probe;

  try {
    const res = await fetch(link, {
      redirect: "follow",
      headers: BROWSER_HEADERS,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const httpStatus = res.status;

    if (httpStatus >= 400) {
      probe = { status: "dead", reason: `HTTP ${httpStatus}`, httpStatus };
    } else {
      const contentType = (res.headers.get("content-type") || "").toLowerCase();

      /* Direct media — playable on its own. */
      if (
        contentType.includes("video/") ||
        contentType.includes("mpegurl") ||
        contentType.includes("octet-stream")
      ) {
        probe = { status: "alive", reason: contentType || "media", httpStatus };
      } else {
        const body = (await res.text()).slice(0, MAX_BODY_BYTES);

        if (!body.trim()) {
          probe = { status: "dead", reason: "empty response", httpStatus };
        } else if (DEAD_MARKERS.some((r) => r.test(body))) {
          probe = { status: "dead", reason: "source reports file missing", httpStatus };
        } else if (ALIVE_MARKERS.some((r) => r.test(body))) {
          probe = { status: "alive", reason: "player detected", httpStatus };
        } else {
          /* Fetched fine but no recognisable player — maybe JS-rendered. */
          probe = { status: "unknown", reason: "no player markup", httpStatus };
        }
      }
    }
  } catch {
    /* Timeout, TLS error, bot wall — we cannot judge, so keep it usable. */
    probe = { status: "unknown", reason: "no response to probe" };
  }

  toCache(link, probe);
  return probe;
}

/** Probe a batch of servers, limited concurrency, preserves Hindi-first order. */
export async function probeStreams<T extends { link: string }>(streams: T[]): Promise<(T & { probe: Probe })[]> {
  const results = new Array<T & { probe: Probe }>(streams.length);
  let cursor = 0;

  async function worker() {
    while (cursor < streams.length) {
      const i = cursor++;
      const stream = streams[i];
      const probe = await probeOne(stream.link);
      results[i] = { ...stream, probe };
    }
  }

  const batch = Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, streams.length) }, worker),
  );

  /* Never hold the page longer than the budget — unfinished probes count as
     unknown rather than blocking playback. */
  await Promise.race([
    batch,
    new Promise((resolve) => setTimeout(resolve, BATCH_BUDGET_MS)),
  ]);

  return results.map((r, i) =>
    r ?? { ...streams[i], probe: { status: "unknown" as const, reason: "probe timed out" } },
  );
}

/**
 * Decide which servers are allowed to reach the player.
 * Verified servers win; if none verify, unverifiable ones are kept so that
 * playback is still possible.
 */
export function keepPlayable<T extends { probe: Probe }>(streams: T[]) {
  const alive = streams.filter((s) => s.probe.status === "alive");
  const unknown = streams.filter((s) => s.probe.status === "unknown");
  return {
    playable: alive.length ? alive : unknown,
    verified: alive.length > 0,
    dropped: streams.filter((s) => s.probe.status === "dead").length,
  };
}
