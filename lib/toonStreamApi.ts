/**
 * ToonStream API client — the got-scraping scraper API
 * (https://toonstreamapi-six.vercel.app) that now feeds the player.
 *
 * Route map used by this client:
 *   GET /search/:query          → site search results (series + movies)
 *   GET /series/:slug           → series metadata + availableSeasons
 *   GET /episode/:slug          → episode detail + sibling episode list
 *   GET /movies/:path           → movie detail + videoOptions.iframes
 *   GET /api/embed?url=…        → resolves any page/embed URL to a playable
 *                                  iframe (302 → final embed, or proxied HTML)
 *
 * Everything is retried (the API is a cold serverless scraper): transient
 * network errors, 429 and 5xx responses get up to 3 attempts with backoff.
 * Deterministic misses (404/400) fail fast so the UI can say "not yet".
 */

export const TOON_API_BASE = (
  process.env.TOONSTREAM_API_URL || "https://toonstreamapi-six.vercel.app"
).replace(/\/+$/, "");

/** Provider site the API scrapes — used to build absolute links when a
 *  response does not carry its own baseUrl. */
const SITE_FALLBACK = (
  process.env.TOONSTREAM_SITE_URL || "https://tooniboy.xyz"
).replace(/\/+$/, "");

export type ToonResult<T> =
  | { ok: true; data: T; path: string }
  | { ok: false; status: number; message: string; path: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* HTTP                                                               */
/* ------------------------------------------------------------------ */

type FetchOpts = { attempts?: number; timeoutMs?: number };

async function toonFetch<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  opts: FetchOpts = {},
): Promise<ToonResult<T>> {
  const attempts = opts.attempts ?? 3;
  const timeoutMs = opts.timeoutMs ?? 12_000;
  const url = new URL(`${TOON_API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  const finalPath = `${url.pathname}${url.search}`;

  let lastStatus = 0;
  let lastMessage = "";

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = (await res.text()).trim();
      let body: Record<string, unknown> | null = null;
      if (text.startsWith("{") || text.startsWith("[")) {
        try {
          body = JSON.parse(text) as Record<string, unknown>;
        } catch {
          body = null;
        }
      }

      if (res.ok) {
        if (body && body.success === false) {
          return {
            ok: false,
            status: res.status,
            message:
              (body.error as string) ||
              (body.message as string) ||
              `ToonStream API answered ${res.status}.`,
            path: finalPath,
          };
        }
        const data =
          body && typeof body === "object" && "data" in body && body.data !== undefined
            ? (body.data as T)
            : (body as T);
        if (data === null || data === undefined) {
          return {
            ok: false,
            status: res.status,
            message: `ToonStream API returned an empty payload for ${finalPath}.`,
            path: finalPath,
          };
        }
        return { ok: true, data, path: finalPath };
      }

      lastStatus = res.status;
      lastMessage =
        (body?.error as string) ||
        (body?.message as string) ||
        `ToonStream API answered ${res.status}.`;
      /* Deterministic answers — retrying will not change them. */
      if (res.status === 404 || res.status === 400 || res.status === 422) break;
      if (res.status !== 429 && res.status < 500) break;
    } catch (error) {
      lastStatus = 0;
      const detail = error instanceof Error ? error.message : String(error);
      lastMessage = `ToonStream API is unreachable at ${TOON_API_BASE} (${detail})`;
    }
    if (attempt < attempts) await sleep(350 * attempt);
  }

  return {
    ok: false,
    status: lastStatus,
    message: lastMessage || `ToonStream API is unreachable at ${TOON_API_BASE}`,
    path: finalPath,
  };
}

/* ------------------------------------------------------------------ */
/* Search                                                             */
/* ------------------------------------------------------------------ */

export interface ToonSearchItem {
  id: string;
  title: string;
  /** Absolute URL of the title on the provider site (opens in a new tab). */
  link: string;
  image?: string;
  rating?: string | number;
  type: "series" | "movie";
  source: "toonstream";
}

export interface ToonSearchPayload {
  query: string;
  source: "toonstream";
  total: number;
  results: ToonSearchItem[];
}

interface RawSearchItem {
  id?: string;
  title?: string;
  url?: string;
  image?: string;
  rating?: string | number | null;
  contentType?: string;
}

const searchCache = new Map<string, { at: number; payload: ToonSearchPayload }>();

export async function searchToon(
  query: string,
  opts: { page?: number; type?: "series" | "movies" } = {},
): Promise<ToonResult<ToonSearchPayload>> {
  const q = query.trim();
  if (!q) return { ok: false, status: 400, message: "Query required", path: "/search" };

  const page = opts.page && opts.page > 1 ? opts.page : undefined;
  const cacheKey = `${page ?? 1}|${opts.type ?? ""}|${q.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 5 * 60_000) {
    return { ok: true, data: cached.payload, path: `/search/${encodeURIComponent(q)}` };
  }

  const res = await toonFetch<{
    baseUrl?: string;
    results?: RawSearchItem[];
  }>(`/search/${encodeURIComponent(q)}`, { page, type: opts.type });
  if (!res.ok) return res;

  const siteBase = (res.data.baseUrl || SITE_FALLBACK).replace(/\/+$/, "");
  const results: ToonSearchItem[] = (res.data.results ?? [])
    .filter((item) => item && item.id && item.title)
    .map((item) => {
      const slug = String(item.id);
      const path = item.url || `/series/${slug}/`;
      let link = `${siteBase}/${String(path).replace(/^\//, "")}`;
      try {
        link = new URL(path, `${siteBase}/`).toString();
      } /* keep the concatenated fallback on malformed paths */ catch { /* noop */ }
      return {
        id: slug,
        title: String(item.title),
        link,
        image: item.image ? String(item.image) : undefined,
        rating: item.rating ?? undefined,
        type: item.contentType === "movie" ? ("movie" as const) : ("series" as const),
        source: "toonstream" as const,
      };
    });

  const payload: ToonSearchPayload = {
    query: q,
    source: "toonstream",
    total: results.length,
    results,
  };
  if (searchCache.size > 200) searchCache.clear();
  searchCache.set(cacheKey, { at: Date.now(), payload });
  return { ok: true, data: payload, path: res.path };
}

/* ------------------------------------------------------------------ */
/* Title matching                                                      */
/* ------------------------------------------------------------------ */

const STOPWORDS = new Set([
  "the", "of", "and", "a", "an", "movie", "movies", "series", "season",
  "to", "in", "for", "with", "part",
]);

/** Lowercase, strip accents/punctuation, and normalise "×" so
 *  "SPY×FAMILY" and "Spy x Family" tokenise identically. */
export function normalizeTitle(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/×/g, " x ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Full title, part before the first colon/dash, and paren-stripped —
 *  the shapes TMDB titles commonly disagree with on the provider site. */
export function titleVariants(title: string): string[] {
  const value = title.trim();
  if (!value) return [];
  const parts = [
    value,
    value.split(/\s*[:–—-]\s*/)[0] ?? "",
    value.replace(/\s*[([][^)\]]*[)\]]\s*/g, "").trim(),
  ];
  return Array.from(
    new Set(parts.map((part) => part.trim()).filter((part) => part.length > 2)),
  ).slice(0, 3);
}

/** 0..1 relevance of a candidate title against the query. 1 = identical,
 *  ≥0.95 = the candidate contains the whole query, otherwise the share of
 *  significant query tokens present in the candidate. A candidate that is
 *  merely a substring of the query (query "Naruto Shippuden" vs candidate
 *  "Naruto") only earns its token share — half the words missing is not a
 *  match, those are different shows. */
export function matchScore(query: string, candidate: string): number {
  const q = normalizeTitle(query);
  const c = normalizeTitle(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  if (q.length >= 3 && c.includes(q)) return 0.95;

  const qTokens = q.split(" ").filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  if (!qTokens.length) return 0;
  const cTokens = new Set(c.split(" "));
  let hits = 0;
  for (const token of qTokens) if (cTokens.has(token)) hits++;
  return hits / qTokens.length;
}

/** Best search hit for a title: type-filtered, then exact → prefix →
 *  containment → token overlap. Returns null when nothing is close enough
 *  (better to say "not found" than to stream the wrong show). */
export function pickBestMatch<T extends { title: string; type?: string }>(
  results: readonly T[],
  query: string,
  want: "series" | "movie",
): T | null {
  const qNorm = normalizeTitle(query);
  let bestItem: T | null = null;
  let bestRank = -1;
  let bestScore = -1;
  let bestIndex = -1;

  for (let index = 0; index < results.length; index++) {
    const item = results[index];
    if (item.type && item.type !== want) continue;
    const score = matchScore(query, item.title);
    /* Strictly more than half the significant query tokens must be present
       (or the candidate must contain the query) — a coin-flip match would
       stream the wrong show. */
    if (score <= 0.5) continue;
    const cNorm = normalizeTitle(item.title);
    const exact = cNorm === qNorm ? 1 : 0;
    const prefix = !exact && cNorm.startsWith(qNorm) ? 1 : 0;
    const rank = exact * 4 + prefix * 2 + (score >= 0.95 ? 1 : 0);
    if (
      !bestItem ||
      rank > bestRank ||
      (rank === bestRank && score > bestScore) ||
      (rank === bestRank && score === bestScore && index < bestIndex)
    ) {
      bestItem = item;
      bestRank = rank;
      bestScore = score;
      bestIndex = index;
    }
  }

  return bestItem;
}

const slugCache = new Map<string, { id: string; title: string } | null>();

export type SlugResolution =
  | { ok: true; match: { id: string; title: string } | null }
  | { ok: false; message: string };

/**
 * Resolve a human title to the provider's series/movie slug via search,
 * trying title variants in order and stopping at an exact match.
 *
 * Distinguishes "the API answered and nothing matched" (ok, match: null —
 * a genuine absence) from "the API never answered" (ok: false — transport
 * failure the caller should surface verbatim instead of blaming the title).
 */
export async function resolveSeriesSlug(
  title: string,
  want: "series" | "movie",
): Promise<SlugResolution> {
  const key = `${want}:${title.trim().toLowerCase()}`;
  if (slugCache.has(key)) return { ok: true, match: slugCache.get(key) ?? null };

  let fallback: { id: string; title: string } | null = null;
  let answered = false;
  let lastError = "";

  for (const variant of titleVariants(title)) {
    const res = await searchToon(variant);
    if (!res.ok) {
      lastError = res.message;
      continue;
    }
    answered = true;
    if (!res.data.results.length) continue;
    const best = pickBestMatch(res.data.results, variant, want);
    if (!best) continue;
    const entry = { id: best.id, title: best.title };
    if (normalizeTitle(best.title) === normalizeTitle(variant)) {
      slugCache.set(key, entry);
      return { ok: true, match: entry };
    }
    if (!fallback) fallback = entry;
  }

  if (!answered && lastError) return { ok: false, message: lastError };
  slugCache.set(key, fallback);
  return { ok: true, match: fallback };
}

/* ------------------------------------------------------------------ */
/* Embed resolution                                                    */
/* ------------------------------------------------------------------ */

/** The API's embed resolver as an iframe-able URL: it fetches the target,
 *  unwraps ad-wrappers, and 302s to the final player (or proxies HTML). */
export function apiEmbedUrl(target: string): string {
  return `${TOON_API_BASE}/api/embed?url=${encodeURIComponent(target)}`;
}

/**
 * Ask the API to resolve a page/embed URL to its final playable URL.
 * Returns null when the resolver fails — callers keep the proxy URL as
 * the durable primary, so this is an enhancement (fast fallback + proof
 * the chain resolves), never a hard dependency.
 */
export async function resolveEmbedUrl(
  target: string,
  opts: { attempts?: number; timeoutMs?: number } = {},
): Promise<string | null> {
  const attempts = opts.attempts ?? 2;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const proxy = apiEmbedUrl(target);

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await fetch(proxy, {
        redirect: "manual",
        cache: "no-store",
        headers: { accept: "text/html,application/json,*/*" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        try {
          return new URL(location, proxy).toString();
        } catch { /* malformed Location — fall through */ }
      }
      if (res.ok) {
        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        if (contentType.includes("json")) {
          const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          const nested = body?.data as Record<string, unknown> | undefined;
          const candidate =
            (nested?.url as string) ||
            (nested?.embedUrl as string) ||
            (nested?.iframe as string) ||
            (body?.url as string) ||
            (body?.embedUrl as string);
          if (candidate && /^https?:/i.test(candidate)) return candidate;
        }
        /* 200 HTML: the API proxied the page itself — the proxy URL is
           already a working player, nothing extra to extract. */
        return null;
      }
      if (res.status === 404 || res.status === 400) return null;
    } catch {
      /* network/timeout — retried below */
    }
    if (attempt < attempts) await sleep(300 * attempt);
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Stream shaping                                                      */
/* ------------------------------------------------------------------ */

export interface ToonStream {
  language: string;
  server: string;
  link: string;
  /** API embed-resolver URL — the durable primary the iframe loads. */
  play_url: string;
  /** Direct final embed (when pre-resolved) — the fast fallback. */
  embedUrl: string;
  /** Never direct media from this API; kept for Player shape parity. */
  playableUrl: null;
  verified: boolean;
  direct: boolean;
  note?: string;
  hls: false;
}

/** Server labels that historically opened pop-ups or served dead players. */
const BLOCKED_SERVERS = ["animedekho", "cloudy", "abyssplayer", "filelions"];

export function isBlockedServer(stream: { server: string; link: string }): boolean {
  const haystack = `${stream.server} ${stream.link}`.toLowerCase();
  return BLOCKED_SERVERS.some((blocked) => haystack.includes(blocked));
}

/** "https://www.vidmoly.net/embed-x.html" → "vidmoly" — short, stable
 *  labels for the Player's server buttons. */
export function hostLabel(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, "");
    return host.split(".")[0] || host;
  } catch {
    return "Server";
  }
}

interface RawIframe {
  originalSrc?: string;
  src?: string;
  active?: boolean;
}

interface EmbedOption {
  /** Site-supplied brand label ("Ruby", "Moly"); falls back to the host. */
  label?: string;
  originalSrc?: string;
  src?: string;
  active?: boolean;
}

/**
 * Shared shaping for embed option lists (movie iframes and episode servers):
 * active/default option first, duplicate labels numbered, blocked hosts
 * dropped, and every entry pointing at the API's embed resolver.
 */
function embedStreamsFromOptions(
  options: readonly EmbedOption[],
  language: string,
): ToonStream[] {
  const ordered = [...options].sort(
    (a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)),
  );
  const seen = new Map<string, number>();
  const streams: ToonStream[] = [];

  for (const option of ordered) {
    const raw = (option.originalSrc || option.src || "").trim();
    if (!raw) continue;
    let link: string;
    try {
      link = new URL(raw, `${SITE_FALLBACK}/`).toString();
    } catch {
      continue;
    }
    if (!/^https?:/i.test(link)) continue;

    const base = option.label?.trim() || hostLabel(link);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    const server = count > 1 ? `${base} ${count}` : base;
    if (isBlockedServer({ server, link })) continue;

    streams.push({
      language: language || "Multi",
      server,
      link,
      play_url: apiEmbedUrl(link),
      embedUrl: apiEmbedUrl(link),
      playableUrl: null,
      verified: true,
      direct: false,
      note: option.active ? "default server" : "mirror",
      hls: false,
    });
  }
  return streams;
}

/** Map a movie page's videoOptions.iframes to Player streams (host-based
 *  labels — the movie payload carries no server names). */
export function movieStreamsFromIframes(
  iframes: readonly RawIframe[],
  language: string,
): ToonStream[] {
  return embedStreamsFromOptions(iframes, language);
}

interface RawEpisodeServer {
  name?: string;
  originalSrc?: string;
  src?: string;
  isActive?: boolean;
  displayNumber?: number;
}

/** Map an episode page's servers[] (site brand names + embed URLs) to
 *  Player streams — the default/active server leads the button row. */
export function episodeStreamsFromServers(
  servers: readonly RawEpisodeServer[],
  language: string,
): ToonStream[] {
  return embedStreamsFromOptions(
    servers.map((server) => ({
      label: server?.name,
      originalSrc: server?.originalSrc,
      src: server?.src,
      active: server?.isActive,
    })),
    language,
  );
}

/** Single auto-resolved stream for pages whose server list the API does not
 *  expose (episodes): the resolver picks the page's default player. */
async function buildAutoStream(
  pageUrl: string,
  language: string,
  serverLabel: string,
): Promise<ToonStream> {
  const proxy = apiEmbedUrl(pageUrl);
  const resolved = await resolveEmbedUrl(pageUrl, { attempts: 1, timeoutMs: 12_000 });
  return {
    language,
    server: serverLabel,
    link: pageUrl,
    play_url: proxy,
    embedUrl: resolved || proxy,
    playableUrl: null,
    verified: Boolean(resolved),
    direct: false,
    note: resolved ? `resolved · ${hostLabel(resolved)}` : "auto player",
    hls: false,
  };
}

/* ------------------------------------------------------------------ */
/* Episode / movie resolution                                          */
/* ------------------------------------------------------------------ */

/** Provider episode slug pattern: `{seriesSlug}-{season}x{episode}`. */
export function episodeSlug(
  seriesSlug: string,
  season: number | string,
  episode: number | string,
): string {
  return `${seriesSlug}-${season}x${episode}`;
}

/** Inverse of episodeSlug for URLs like "/episode/naruto-1x17/". */
export function parseEpisodeUrl(
  url: string,
): { season: number; episode: number } | null {
  const match = /-(\d+)x(\d+)\/?$/.exec(url.split("?")[0].split("#")[0]);
  if (!match) return null;
  return { season: Number(match[1]), episode: Number(match[2]) };
}

function absoluteUrl(value: string | undefined, fallbackPath: string): string {
  const raw = value || fallbackPath;
  try {
    return new URL(raw, `${SITE_FALLBACK}/`).toString();
  } catch {
    return `${SITE_FALLBACK}/${fallbackPath.replace(/^\//, "")}`;
  }
}

export type ResolveStage = "search" | "episode" | "movies" | "streams" | "ok";

export interface ResolveStreamOk {
  ok: true;
  stage: "ok";
  provider: "toonstream";
  seriesSlug: string;
  seriesTitle: string;
  streams: ToonStream[];
  chosen: ToonStream | null;
  path: string;
}

export interface ResolveStreamErr {
  ok: false;
  stage: Exclude<ResolveStage, "ok">;
  message: string;
  path?: string;
  probed?: { url: string; status: number }[];
}

export type ResolveStreamResult = ResolveStreamOk | ResolveStreamErr;

function probe(path: string, status: number) {
  return [{ url: `${TOON_API_BASE}${path}`, status }];
}

/**
 * Title + season + episode → playable ToonStream servers.
 *
 * TV:     search → series slug → /episode/{slug}-{s}x{e} → the page's
 *         servers[] (brand-named embed list; the default server leads).
 *         When a page carries no servers, fall back to the API's
 *         /api/embed resolver picking the default player.
 * Movie:  search → movie slug → /movies/{path} → the full iframe list.
 */
export async function resolveEpisodeStream(options: {
  title: string;
  season: number;
  episode: number;
  mediaType?: string;
}): Promise<ResolveStreamResult> {
  const mediaType = options.mediaType === "movie" ? "movie" : "tv";
  const want = mediaType === "movie" ? "movie" : "series";
  const title = options.title.trim();

  const slugRes = await resolveSeriesSlug(title, want);
  if (!slugRes.ok) {
    /* Transport failure — surface the API's own error, not a fake miss. */
    return { ok: false, stage: "search", message: slugRes.message, probed: [] };
  }
  const match = slugRes.match;
  if (!match) {
    return {
      ok: false,
      stage: "search",
      message: `No ToonStream match for “${title}”.`,
      probed: [],
    };
  }

  if (mediaType === "movie") {
    const res = await toonFetch<{
      movieUrl?: string;
      movieDetails?: { language?: string };
      videoOptions?: { iframes?: RawIframe[] };
    }>(`/movies/${encodeURIComponent(match.id)}`);
    if (!res.ok) {
      const miss = res.status === 404 || res.status === 400;
      return {
        ok: false,
        stage: "movies",
        message: miss
          ? `ToonStream has no movie page for “${match.title}”.`
          : res.message,
        path: res.path,
        probed: probe(res.path, res.status),
      };
    }

    let streams = movieStreamsFromIframes(
      res.data.videoOptions?.iframes ?? [],
      res.data.movieDetails?.language || "Multi",
    );
    if (!streams.length) {
      /* No iframe list scraped — fall back to the page's default player. */
      const pageUrl = absoluteUrl(res.data.movieUrl, `/movies/${match.id}/`);
      streams = [await buildAutoStream(pageUrl, res.data.movieDetails?.language || "Multi", "ToonStream")];
    }
    if (!streams.length) {
      return {
        ok: false,
        stage: "streams",
        message: "No working server was found for this movie.",
        path: res.path,
      };
    }
    return {
      ok: true,
      stage: "ok",
      provider: "toonstream",
      seriesSlug: match.id,
      seriesTitle: match.title,
      streams,
      chosen: streams[0],
      path: res.path,
    };
  }

  const slug = episodeSlug(match.id, options.season, options.episode);
  const res = await toonFetch<{
    episodeUrl?: string;
    episodes?: { url?: string; image?: string; episodeNumber?: string; title?: string }[];
    servers?: RawEpisodeServer[];
    languages?: string[];
    image?: string | null;
    description?: string;
    duration?: string;
  }>(`/episode/${encodeURIComponent(slug)}`);

  const missMessage = `Episode ${options.season}×${options.episode} isn’t on ToonStream yet.`;
  if (!res.ok) {
    const miss = res.status === 404 || res.status === 400;
    return {
      ok: false,
      stage: "episode",
      message: miss ? missMessage : res.message,
      path: res.path,
      probed: probe(res.path, res.status),
    };
  }
  const data = res.data;
  const servers = Array.isArray(data.servers) ? data.servers : [];
  const hasContent =
    servers.length > 0 ||
    (Array.isArray(data.episodes) && data.episodes.length > 0) ||
    Boolean(data.image) ||
    Boolean(data.description) ||
    Boolean(data.duration);
  if (!hasContent) {
    return { ok: false, stage: "episode", message: missMessage, path: res.path };
  }

  const language =
    Array.isArray(data.languages) && data.languages.length
      ? data.languages.join(", ")
      : "Multi";

  let streams: ToonStream[] = servers.length
    ? episodeStreamsFromServers(servers, language)
    : [];
  if (!streams.length) {
    /* No server list on this page (or every entry was blocked) — let the
       API's embed resolver pick the default player instead. */
    const episodePage = absoluteUrl(data.episodeUrl, `/episode/${slug}/`);
    streams = [await buildAutoStream(episodePage, language, "ToonStream")];
  }
  if (!streams.length) {
    return {
      ok: false,
      stage: "streams",
      message: "No working server was found for this episode.",
      path: res.path,
    };
  }

  return {
    ok: true,
    stage: "ok",
    provider: "toonstream",
    seriesSlug: match.id,
    seriesTitle: match.title,
    streams,
    chosen: streams[0],
    path: res.path,
  };
}

/* ------------------------------------------------------------------ */
/* Season grid (watch page fallback metadata)                          */
/* ------------------------------------------------------------------ */

export interface ToonGridSeason {
  number: number;
  name: string;
  episodeCount: number;
}

export interface ToonGridEpisode {
  number: number;
  title: string;
  still: string | null;
}

/** Episode number from the payload's "4x1" field, else from its URL. */
function parseEpisodeRef(raw: {
  episodeNumber?: unknown;
  url?: string;
}): { season: number; episode: number } | null {
  const field = typeof raw.episodeNumber === "string" ? raw.episodeNumber.trim() : "";
  const match = /^(\d+)x(\d+)$/.exec(field);
  if (match) return { season: Number(match[1]), episode: Number(match[2]) };
  return raw.url ? parseEpisodeUrl(raw.url) : null;
}

/** The site labels rows "S 4 | E 1" — an index, not a title. */
function looksLikeIndexTitle(title: string): boolean {
  return title.includes("|") && title.toUpperCase().startsWith("S");
}

/**
 * Season grid from the same source as playback: `/episode/{slug}-{s}x1`
 * carries that season's episodes (numbers, titles, stills) plus the season
 * list; `/series/{slug}` is the fallback when the episode page omits
 * seasons. Returns null when the title cannot be resolved — callers fall
 * through to a synthesised grid.
 */
export async function getToonSeasonGrid(
  title: string,
  season: number,
): Promise<{ seasons: ToonGridSeason[]; episodes: ToonGridEpisode[]; path: string } | null> {
  const slugRes = await resolveSeriesSlug(title, "series");
  if (!slugRes.ok || !slugRes.match) return null;
  const match = slugRes.match;

  const [seriesRes, episodeRes] = await Promise.all([
    toonFetch<{ availableSeasons?: { seasonNumber?: number; name?: string }[] }>(
      `/series/${encodeURIComponent(match.id)}`,
      {},
      { attempts: 2 },
    ),
    toonFetch<{
      seasons?: { seasonNumber?: number; name?: string }[];
      episodes?: { url?: string; image?: string; episodeNumber?: string; title?: string }[];
    }>(
      `/episode/${encodeURIComponent(episodeSlug(match.id, season, 1))}`,
      {},
      { attempts: 2 },
    ),
  ]);

  if (!episodeRes.ok) return null;

  const rawEpisodes = Array.isArray(episodeRes.data.episodes)
    ? episodeRes.data.episodes
    : [];
  const seen = new Set<number>();
  const episodes: ToonGridEpisode[] = [];
  for (const raw of rawEpisodes) {
    const parsed = raw ? parseEpisodeRef(raw) : null;
    if (!parsed || seen.has(parsed.episode)) continue;
    seen.add(parsed.episode);
    const rawTitle = typeof raw.title === "string" ? raw.title.trim() : "";
    episodes.push({
      number: parsed.episode,
      title:
        rawTitle && !looksLikeIndexTitle(rawTitle)
          ? rawTitle
          : `Episode ${parsed.episode}`,
      still: raw.image ? String(raw.image) : null,
    });
  }
  episodes.sort((a, b) => a.number - b.number);
  if (!episodes.length) return null;

  /* The episode page's own season tabs first (what playback can actually
     switch to), then the series page, then a single-season fallback. */
  const fromEpisode = (Array.isArray(episodeRes.data.seasons)
    ? episodeRes.data.seasons
    : []
  )
    .map((s) => ({ number: Number(s.seasonNumber) || 0, name: s.name || "" }))
    .filter((s) => s.number > 0);
  const fromSeries = seriesRes.ok
    ? (seriesRes.data.availableSeasons ?? [])
        .map((s) => ({ number: Number(s.seasonNumber) || 0, name: s.name || "" }))
        .filter((s) => s.number > 0)
    : [];
  const source = fromEpisode.length ? fromEpisode : fromSeries;

  const seasons: ToonGridSeason[] = source.length
    ? source.map((s) => ({
        number: s.number,
        name: s.name || `Season ${s.number}`,
        episodeCount: s.number === season ? episodes.length : 0,
      }))
    : [{ number: season, name: `Season ${season}`, episodeCount: episodes.length }];

  return { seasons, episodes, path: episodeRes.path };
}
