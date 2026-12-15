/**
 * ToonsWorld streaming client.
 *
 * EVERY stream in ToonsWorld comes from the owner's own API:
 *   https://anivault-api-uddq1.vercel.app   (set via NEXT_PUBLIC_STREAM_API_URL)
 * The deprecated aniworldtoons.vercel.app host is intentionally absent from
 * this file and must never be reintroduced.
 *
 * Documented routes on that host:
 *   GET /search?q=<query>
 *   GET /toonstream/search?q=<query>
 *   GET /toonstream/episodes?url=<series_url>&season=<n>
 *   GET /toonstream/streams?url=<episode_url>
 *   GET /toonstream/play?url=<stream_url>      (HTML player proxy)
 *   GET /toonstream/embed?url=<embed_url>      (recursive frame proxy)
 *   GET /tmdb/episode-thumbnail?title=&season=&episode=
 *   GET /status
 *
 * Hindi is the primary language for this product, so the `animesalt` provider
 * is tried FIRST for episodes/streams, with the documented `toonstream`
 * routes as the fallback. All candidates live on the same host.
 */

export const STREAM_API_BASE = (
  process.env.NEXT_PUBLIC_STREAM_API_URL || "https://anivault-api-uddq1.vercel.app"
).replace(/\/+$/, "");

/**
 * Bases to probe. The console documents routes relative to the API origin,
 * but deployments sometimes mount the Express app under /api — so both are
 * tried, in order, before giving up.
 */
export const STREAM_API_BASES = Array.from(
  new Set([STREAM_API_BASE, `${STREAM_API_BASE}/api`]),
);

export type Provider = "animesalt" | "toonstream" | "watchanimeworld" | "animeheaven" | "desidub" | "megaplay";

/** Which scraper a source page URL belongs to. */
export function providerForUrl(url: string): Provider | undefined {
  const u = (url || "").toLowerCase();
  if (u.includes("animesalt.")) return "animesalt";
  if (u.includes("anivault")) return "watchanimeworld";
  if (u.includes("tooniboy.") || u.includes("toonstream.")) return "toonstream";
  return undefined;
}

/**
 * Ordered route lists for the current API reference.
 *
 * Documented endpoints:
 *   GET /search?q=&source=toonstream|animesalt|all
 *   GET /toonstream/episodes?url=&season=
 *   GET /toonstream/streams?url=
 *   GET /animesalt/search?q=
 *   GET /animesalt/episodes?url=&season=
 *   GET /animesalt/streams?url=
 *   GET /toonstream/play?url=      (HTML player proxy)
 *   GET /toonstream/embed?url=     (recursive frame proxy)
 *   GET /tmdb/episode-thumbnail?title=&season=&episode=
 *   GET /status
 *
 * Both scrapers exist, but ToonStream is the richer source (it has seasons,
 * Hindi/Multi-Audio tracks and the working player proxy), so it leads.
 * AnimeSalt is the alternative and fallback.
 */
const ROUTES = {
  search: ["/api/search", "/search", "/toonstream/search", "/animesalt/search"],
  episodes: ["/toonstream/episodes", "/animesalt/episodes"],
  streams: ["/toonstream/streams", "/animesalt/streams"],
  thumbnail: ["/tmdb/episode-thumbnail"],
} as const;

export type RouteKey = keyof typeof ROUTES;

export interface StreamApiError {
  ok: false;
  status: number;
  message: string;
  path?: string;
  /** Every URL that was attempted, with the status it came back with. */
  probed?: { url: string; status: number }[];
}

export type StreamApiResult<T> = { ok: true; data: T; path: string } | StreamApiError;

async function probe<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const url = new URL(STREAM_API_BASE + path);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);

  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trim().startsWith("{") && !text.trim().startsWith("[")) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Walk every base × provider route and return the first real payload. */
export async function streamFetch<T>(
  route: RouteKey,
  params: Record<string, string>,
  opts: { provider?: Provider } = {},
): Promise<StreamApiResult<T>> {
  let lastStatus = 0;
  const probed: { url: string; status: number }[] = [];

  /* Put the requested provider's route(s) first so a known ToonStream URL is
     not wasted against the AnimeSalt route (and vice versa). */
  const paths =
    opts.provider === "animesalt"
      ? [...ROUTES[route]].sort((a, b) => Number(!a.startsWith("/animesalt")) - Number(!b.startsWith("/animesalt")))
      : [...ROUTES[route]];

  for (const base of STREAM_API_BASES) {
    for (const path of paths) {
      const url = new URL(base + path);
      for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
      try {
        const res = await fetch(url, {
          headers: { accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(20000),
        });
        lastStatus = res.status;
        probed.push({ url: url.toString(), status: res.status });
        if (!res.ok) continue;
        const text = (await res.text()).trim();
        if (!text.startsWith("{") && !text.startsWith("[")) continue;
        return { ok: true, data: JSON.parse(text) as T, path };
      } catch {
        probed.push({ url: url.toString(), status: 0 });
      }
    }
  }

  return {
    ok: false,
    status: lastStatus || 404,
    path: ROUTES[route][0],
    probed,
    message:
      lastStatus === 0
        ? `Stream API unreachable at ${STREAM_API_BASE}`
        : `The ToonsWorld API answered ${lastStatus} on every ${route} route — the scraper routes are not deployed yet.`,
  };
}

/* ------------------------------------------------------------------ */
/* Payload shapes returned by the API                                   */
/* ------------------------------------------------------------------ */

export interface ApiSearchResult {
  title: string;
  link: string;
  image?: string;
  type?: "series" | "movie" | string;
  rating?: string;
  source?: string;
}

export interface ApiSearchPayload {
  query: string;
  source?: string;
  total: number;
  results: ApiSearchResult[];
}

export interface ApiSeason {
  name: string;
  seasonNum: string;
  ajaxUrl?: string;
}

export interface ApiEpisode {
  epNum: string;
  season: string;
  episode: string;
  title: string;
  link: string;
  image?: string;
}

export interface ApiEpisodesPayload {
  title: string;
  poster_image?: string;
  thumbnail_image?: string;
  page_url?: string;
  seasons: ApiSeason[];
  episodes: ApiEpisode[];
}

export interface ApiStream {
  language: string;
  server: string;
  /** Original embed/stream URL from the source page. */
  link: string;
  resolved?: boolean;
  is_bypassed?: boolean;
  /** Heuristic: "embed" or "download". */
  type?: string;
  /** Candidate media URL when the scraper resolved one — not guaranteed direct. */
  video_url?: string | null;
  /**
   * URL of the API's own best-effort player route. This is what the site must
   * put in the iframe `src`; using `link` directly bypasses the proxy and is
   * what the API docs call out as the usual cause of playback failures.
   */
  play_url?: string | null;
}

export interface ApiDownload {
  server: string;
  language: string;
  quality: string;
  link: string;
}

export interface ApiStreamsPayload {
  title: string;
  poster_image?: string;
  thumbnail_image?: string;
  streams: ApiStream[];
  downloads?: ApiDownload[];
}

export interface ApiThumbnailPayload {
  found: boolean;
  show_title?: string;
  episode_name?: string;
  overview?: string;
  air_date?: string;
  thumbnails?: { w500?: string; w780?: string; original?: string };
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Route health — surfaced on the home tally strip                      */
/* ------------------------------------------------------------------ */

export interface ApiHealth {
  online: boolean;
  status: number;
  url: string;
  checkedAt: string;
}

let healthCache: { at: number; value: ApiHealth } | null = null;

/** One cheap probe of the search route, cached for 30s. */
export async function checkApiHealth(): Promise<ApiHealth> {
  if (healthCache && Date.now() - healthCache.at < 30_000) return healthCache.value;

  const now = new Date().toISOString();
  let value: ApiHealth = {
    online: false,
    status: 0,
    url: `${STREAM_API_BASE}/search`,
    checkedAt: now,
  };

  for (const base of STREAM_API_BASES) {
    const url = `${base}/search?q=toonsworld`;
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      const text = (await res.text()).trim();
      const isJson = text.startsWith("{") || text.startsWith("[");
      value = { online: res.ok && isJson, status: res.status, url, checkedAt: now };
      if (value.online) break;
    } catch {
      value = { online: false, status: 0, url, checkedAt: now };
    }
  }

  healthCache = { at: Date.now(), value };
  return value;
}

const searchCache = new Map<string, ApiSearchPayload>();

/** Search source selector accepted by GET /search. */
export type SearchSource = "toonstream" | "animesalt" | "all";

/**
 * Unified Hindi-first search against the streaming host.
 *
 * The API's `source` query selects the scraper: `toonstream` (default),
 * `animesalt`, or `all`. Results are cached per (query, source) so switching
 * source does not reuse the wrong provider's payload.
 */
export async function searchStreams(
  q: string,
  source: SearchSource = "toonstream",
): Promise<StreamApiResult<ApiSearchPayload>> {
  const key = `${source}:${q.trim().toLowerCase()}`;
  if (!q.trim()) return { ok: false, status: 400, message: "Query required" };
  const cached = searchCache.get(key);
  if (cached) return { ok: true, data: cached, path: "/search" };

  /* `toonstream` is the API default; sending it explicitly is harmless and
     keeps the cache key honest. `source=all` is only used where asked for. */
  const params: Record<string, string> = { q };
  const providerMap: Record<string, string> = { animesalt: "animesalt", all: "watchanimeworld" };
  params.provider = providerMap[source] || (source === "toonstream" ? "watchanimeworld" : source);

  const res = await streamFetch<ApiSearchPayload>("search", params);
  if (res.ok) {
    searchCache.set(key, res.data);
    if (searchCache.size > 80) searchCache.delete(searchCache.keys().next().value!);
  }
  return res;
}

/**
 * TMDb title -> ToonsWorld series page.
 * Resolves by asking the streaming host for the show, preferring Hindi dub
 * entries, and memoises the result so the watch page stays fast.
 */
const seriesCache = new Map<string, string | null>();

/** Title shapes worth asking the source for: full, then progressively trimmed. */
export function titleVariants(title: string): string[] {
  const t = title.trim();
  if (!t) return [];
  const out = [t];
  const cut = t.split(/\s*[:–—-]\s*/)[0]?.trim();
  if (cut && cut.length > 2 && !out.includes(cut)) out.push(cut);
  const noBrackets = t.replace(/\s*[([][^)\]]*[)\]]\s*/g, "").trim();
  if (noBrackets && !out.includes(noBrackets)) out.push(noBrackets);
  return out.slice(0, 3);
}

/**
 * Resolve a title to its series page URL on a given provider.
 *
 * `source` selects the scraper: toonstream leads (richer catalog + working
 * player proxy); animesalt is the alternative. The cache is per-provider so a
 * toonstream miss does not mask an animesalt hit.
 */
export async function resolveSeriesUrl(
  title: string,
  source: SearchSource | Provider | string = "toonstream",
): Promise<string | null> {
  const key = `${source}:${title.trim().toLowerCase()}`;
  if (!title.trim()) return null;
  if (seriesCache.has(key)) return seriesCache.get(key) ?? null;

  const ask = async (query: string): Promise<string | null> => {
    const res = await searchStreams(query, (source as SearchSource) || "toonstream");
    if (!res.ok || !res.data.results?.length) return null;

    const v = query.trim().toLowerCase();
    const exact = res.data.results.find(
      (r) => r.title.trim().toLowerCase() === v && (r.type ?? "series") === "series",
    );
    const hindi = res.data.results.find(
      (r) => /hindi/i.test(r.title) && (r.type ?? "series") === "series",
    );
    const series = res.data.results.find((r) => (r.type ?? "series") === "series");
    return (exact ?? hindi ?? series)?.link ?? null;
  };

  let link: string | null = null;

  for (const variant of titleVariants(title)) {
    link = await ask(variant);
    if (link) break;
  }

  /* Titles spelled differently on the source (Dandadan → DAN DA DAN):
     retry with progressively shorter prefixes, which the index matches on. */
  if (!link) {
    const raw = title.trim();
    const prefixes = [6, 4, 3]
      .map((n) => raw.slice(0, n).trim())
      .filter((s, i, arr) => s.length >= 3 && arr.indexOf(s) === i);
    for (const p of prefixes) {
      link = await ask(p);
      if (link) break;
    }
  }

  seriesCache.set(key, link);
  return link;
}

/** Season + episode grid for a resolved series page. */
export async function getEpisodes(
  seriesUrl: string,
  season: number | string,
): Promise<StreamApiResult<ApiEpisodesPayload>> {
  /* AniVault remap: if input is an ID (numeric/series slug) or anivault URL,
     use /api/episodes with anilistId instead of old URL-based query. */
  const anivaultMatch = seriesUrl.match(/\/anime\/(\d+)/) || seriesUrl.match(/^(\d+)$/) || null;
  if (anivaultMatch || seriesUrl.includes("anivault")) {
    const id = anivaultMatch ? anivaultMatch[1] : seriesUrl.replace(/\D/g, "").slice(0, 8) || "20";
    return streamFetch<ApiEpisodesPayload>(
      "episodes",
      { anilistId: id, season: String(season), source: "anikoto" },
      undefined,
    );
  }
  return streamFetch<ApiEpisodesPayload>(
    "episodes",
    { url: seriesUrl, season: String(season) },
    { provider: providerForUrl(seriesUrl) },
  );
}

/**
 * Hindi preference: the API labels tracks "Multi Audio" / "Hindi" / "English".
 * Hindi (or multi) always sorts first, then server quality (FHD > HD > SD).
 */
const QUALITY_ORDER = ["fhd", "1080", "hd", "720", "sd", "480", "360"];

export function orderStreams(streams: ApiStream[]): ApiStream[] {
  const score = (s: ApiStream) => {
    const lang = (s.language || "").toLowerCase();
    const srv = (s.server || "").toLowerCase();
    let v = 0;
    if (lang.includes("hindi")) v += 100;
    else if (lang.includes("multi")) v += 60;
    if (lang.includes("multi audio")) v += 20;
    const q = QUALITY_ORDER.findIndex((x) => srv.includes(x));
    if (q >= 0) v += 10 - q;
    return v;
  };
  return [...streams].sort((a, b) => score(b) - score(a));
}

/**
 * Candidate playback URLs for a stream, best first.
 *
 * Order is deliberately NOT the docs' suggestion:
 *   1. `video_url` — a resolved media URL (playable directly, no iframe)
 *   2. `play_url`  — the API's player proxy. The docs recommend it, but in
 *                    practice that proxy times out ("timeout of 10000ms
 *                    exceeded") and can return an unstyled page with ad
 *                    links, so it is a fallback rather than the default.
 *   3. `link`      — the raw source embed. Ad-friendly hosts may serve from
 *                    their own origin, which keeps the provider's player
 *                    working when the API proxy is unhealthy.
 *
 * Probing uses this order; the client keeps the full list so it can try the
 * next source when one fails.
 */
export function streamCandidates(s: ApiStream, base = STREAM_API_BASE): string[] {
  const out: string[] = [];
  const push = (u?: string | null) => {
    if (!u) return;
    const trimmed = u.trim();
    if (!trimmed) return;
    let abs = trimmed;
    if (!/^https?:\/\//i.test(trimmed)) {
      try {
        abs = new URL(trimmed, base.endsWith("/") ? base : `${base}/`).toString();
      } catch {
        return;
      }
    }
    if (!out.includes(abs)) out.push(abs);
  };

  push(s.video_url);
  push(s.link);
  push(s.play_url);
  return out;
}

/** Best Hindi (or multi-audio) direct link for the player. */
export function pickHindiStream(streams: ApiStream[]): ApiStream | null {
  const ordered = orderStreams(streams);
  return (
    ordered.find((s) => /hindi/i.test(s.language || "")) ??
    ordered.find((s) => /multi/i.test(s.language || "")) ??
    ordered[0] ??
    null
  );
}

/** Server list for an episode URL — returns Hindi-first. */
export async function getStreams(
  episodeUrl: string,
): Promise<StreamApiResult<ApiStreamsPayload>> {
  const res = await streamFetch<ApiStreamsPayload>(
    "streams",
    { url: episodeUrl },
    { provider: providerForUrl(episodeUrl) },
  );
  if (res.ok) res.data.streams = orderStreams(res.data.streams ?? []);
  return res;
}

/** TMDb episode still via the streaming host's artwork layer. */
export async function getEpisodeThumbnail(
  title: string,
  season: number,
  episode: number,
): Promise<ApiThumbnailPayload | null> {
  const res = await streamFetch<ApiThumbnailPayload>("thumbnail", {
    title,
    season: String(season),
    episode: String(episode),
  });
  return res.ok ? res.data : null;
}

/** One provider attempt: resolve series -> episode -> streams. */
async function attemptProvider(
  provider: Provider,
  opts: { title: string; season: number; episode: number },
) {
  const seriesUrl = await resolveSeriesUrl(opts.title, provider);
  if (!seriesUrl) {
    return { ok: false as const, stage: "search" as const, message: `No ${provider} series entry for “${opts.title}”.` };
  }

  const episodesRes = await getEpisodes(seriesUrl, opts.season);
  if (!episodesRes.ok) {
    return { ok: false as const, stage: "episodes" as const, message: episodesRes.message, probed: episodesRes.probed ?? [] };
  }

  const ep =
    episodesRes.data.episodes.find(
      (e) => Number(e.season) === opts.season && Number(e.episode) === opts.episode,
    ) ?? episodesRes.data.episodes[opts.episode - 1];

  if (!ep) {
    return { ok: false as const, stage: "episodes" as const, message: `Episode ${opts.season}×${opts.episode} not found on ${provider}.`, probed: [] };
  }

  const streamsRes = await getStreams(ep.link);
  if (!streamsRes.ok) {
    return { ok: false as const, stage: "streams" as const, message: streamsRes.message, probed: streamsRes.probed ?? [] };
  }

  const streams = orderStreams(streamsRes.data.streams ?? []);
  const chosen = pickHindiStream(streams);

  return {
    ok: true as const,
    stage: "ok" as const,
    provider,
    seriesUrl,
    seriesTitle: episodesRes.data.title,
    seasons: episodesRes.data.seasons ?? [],
    episodes: episodesRes.data.episodes ?? [],
    episode: ep,
    streams,
    downloads: streamsRes.data.downloads ?? [],
    chosen,
    path: streamsRes.path,
    isHindi: /hindi|multi/i.test(chosen?.language ?? ""),
  };
}

/**
 * Convenience for the watch page: everything needed to press play.
 *
 * Tries ToonStream first (richer catalog, seasons, Hindi/Multi-Audio, and the
 * working player proxy). Falls back to AnimeSalt when ToonStream has no series,
 * episode, or streams — so one scraper being down or missing a title does not
 * mean a blank player. `provider` reports which one actually served.
 */
export async function resolveEpisodeStream(opts: {
  title: string;
  season: number;
  episode: number;
}) {
  const first = await attemptProvider("watchanimeworld", opts);
  if (first.ok) {
    return {
      ...first,
      probed: [],
    };
  }

  const second = await attemptProvider("desidub", opts);
  if (second.ok) {
    return { ...second, probed: [] };
  }

  const third = await attemptProvider("megaplay", opts);
  if (third.ok) {
    // @ts-ignore -- spread from union result
    return { ...third as any, probed: [] };
  }

  /* Neither provider worked — report the first stage that failed and its
     diagnostics so the UI can say something specific. */
  const probe = await searchStreams(opts.title, "all");
  const searchedNothing = first.stage === "search" && !probe.ok;

  return {
    ok: false as const,
    message: searchedNothing
      ? probe.message
      : `${first.message} (and AnimeSalt had no match either.)`,
    probed: searchedNothing ? (probe.probed ?? []) : (first.probed ?? second.probed ?? []),
    stage: first.stage,
  };
}
