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

/** URL slug for a title: "Naruto Shippūden" → "naruto-shippuden". */
export function slugifyTitle(title: string): string | null {
  const slug = normalizeTitle(title).replace(/ /g, "-");
  return slug.length >= 2 ? slug : null;
}

/**
 * Ordered, deduped slug prefixes to probe for a title: the canonical
 * series id first (when search found one), then slugified title variants.
 * Needed because some shows' episode permalinks don't derive from their
 * series slug — e.g. series `naruto-shippuden-hindi-dub` hosts
 * `naruto-shippuden-1x1` episodes — and because a broken search response
 * can leave us with only the human title to guess from.
 */
export function slugPrefixes(title: string, seriesId?: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (!value) return;
    const slug = value.trim().toLowerCase();
    if (slug.length < 2 || seen.has(slug)) return;
    seen.add(slug);
    out.push(slug);
  };
  add(seriesId);
  for (const variant of titleVariants(title)) add(slugifyTitle(variant));
  return out.slice(0, 3);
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

/** Significant single tokens of a title in reading order (max 2) — the
 *  fallback queries used when the provider's search answers a full query
 *  with nothing usable. */
function searchTokens(title: string): string[] {
  return normalizeTitle(title)
    .split(" ")
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    .slice(0, 2);
}

/**
 * Re-search with single tokens when the full-query search found nothing.
 * Candidates are always scored against the ORIGINAL title, so searching
 * "naruto" for "Naruto Shippuden" still picks Naruto Shippūden over the
 * base series. Returns null when no token search yields a close-enough
 * hit; a transport failure on a token attempt stops quietly (the full
 * query already got an answer, so the API is reachable).
 */
async function tokenSearchMatch(
  title: string,
  want: "series" | "movie",
): Promise<{ id: string; title: string } | null> {
  for (const token of searchTokens(title)) {
    const res = await searchToon(token);
    if (!res.ok) break;
    const best = pickBestMatch(res.data.results, title, want);
    if (best) return { id: best.id, title: best.title };
  }
  return null;
}

/**
 * Search for the UI. The provider's search sometimes answers multi-word
 * queries with unrelated results, so filter to genuinely relevant hits
 * first and, when nothing survives, retry with single tokens (still
 * scored against the original query).
 */
export async function searchToonSmart(
  query: string,
  opts: { page?: number; type?: "series" | "movies" } = {},
): Promise<ToonResult<ToonSearchPayload>> {
  const full = await searchToon(query, opts);
  if (!full.ok) return full;

  const relevant = full.data.results.filter(
    (item) => matchScore(query, item.title) > 0.5,
  );
  if (relevant.length) {
    return {
      ...full,
      data: { ...full.data, results: relevant, total: relevant.length },
    };
  }

  const seen = new Set<string>();
  const merged: ToonSearchItem[] = [];
  for (const token of searchTokens(query)) {
    const res = await searchToon(token, opts);
    if (!res.ok) break;
    for (const item of res.data.results) {
      if (seen.has(item.id) || matchScore(query, item.title) <= 0.5) continue;
      seen.add(item.id);
      merged.push(item);
    }
    if (merged.length) break;
  }
  return {
    ok: true,
    data: { ...full.data, results: merged, total: merged.length },
    path: full.path,
  };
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
  /** Load `play_url` straight in the Player's iframe — embed-only hosts
   *  (e.g. megaplay.buzz) reject our server-side /api/embed proxy. */
  raw?: boolean;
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
/* Server verification                                                 */
/* ------------------------------------------------------------------ */

/**
 * Death announcements on third-party embed pages. Matched against HTML
 * with <script>/<style> removed so player bundles (which string-load
 * phrases like "video unavailable") can't cause false positives.
 */
const DEAD_MARKERS = [
  "link is invalid",
  "no longer here",
  "video unavailable",
  "video playback error",
  "video has been removed",
  "expired or been removed",
];

/** True when an embed page's visible HTML announces a dead/removed video. */
export function embedLooksDead(html: string): boolean {
  const visible = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .toLowerCase();
  return DEAD_MARKERS.some((marker) => visible.includes(marker));
}

type ProbeState = "ok" | "dead" | "unknown";

const VERIFY_TTL_MS = 10 * 60_000;
const PROBE_TIMEOUT_MS = 5_000;
const PROBE_BODY_LIMIT = 256_000;
const PROBE_CONCURRENCY = 8;
const probeCache = new Map<string, { at: number; state: ProbeState }>();

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** Read at most `limit` bytes of a response body as text. */
async function readBodyBounded(res: Response, limit: number): Promise<string | null> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let out = "";
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      out += decoder.decode(value, { stream: true });
      if (total >= limit) break;
    }
    out += decoder.decode();
    reader.cancel().catch(() => {});
    return out;
  } catch {
    return null;
  }
}

/**
 * Liveness of one third-party embed URL:
 *  - "ok"     reachable, no death announcement in its visible HTML,
 *  - "dead"   the host no longer exists (DNS), the page is gone
 *             (404/410), or the page itself says the video is gone,
 *  - "unknown" blocked/slow/odd status — a real browser might still
 *             play it, so it is never treated as dead.
 * Results are cached briefly so repeat loads don't re-probe.
 */
async function probeEmbed(url: string): Promise<ProbeState> {
  const cached = probeCache.get(url);
  if (cached && Date.now() - cached.at < VERIFY_TTL_MS) return cached.state;

  let state: ProbeState = "unknown";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": BROWSER_UA,
        accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });
    if (res.status === 404 || res.status === 410) {
      state = "dead";
    } else if (res.ok) {
      const html = await readBodyBounded(res, PROBE_BODY_LIMIT);
      state = html === null ? "unknown" : embedLooksDead(html) ? "dead" : "ok";
    } /* 403/429/5xx/other → unknown */
  } catch (err) {
    const code = (err as { cause?: { code?: string } })?.cause?.code;
    /* The host no longer resolves → definitively dead. Timeouts, resets
       and TLS quirks stay unknown — transient or browser-specific. */
    state = code === "ENOTFOUND" ? "dead" : "unknown";
  } finally {
    clearTimeout(timer);
  }

  if (probeCache.size > 400) probeCache.clear();
  probeCache.set(url, { at: Date.now(), state });
  return state;
}

async function mapPool<T, R>(
  items: readonly T[],
  fn: (item: T) => Promise<R>,
  limit: number,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      for (;;) {
        const index = next++;
        if (index >= items.length) return;
        results[index] = await fn(items[index]);
      }
    }),
  );
  return results;
}

/**
 * Probe every embed server and return the honest list: reachable servers
 * first (the provider's active-first order is preserved inside each
 * group), confirmed-dead ones dropped, ambiguous ones kept but flagged
 * unverified for the Player's badge. If nothing probes alive, the
 * original list is kept as unverified rather than nuking playback over a
 * bad probe day — markers and datacenter blocks can misfire
 * (`keepIfAllDead`, the default). Optional sources pass
 * `keepIfAllDead: false`: a fully-dead optional list is simply dropped.
 */
export async function verifyStreams(
  streams: readonly ToonStream[],
  opts: { keepIfAllDead?: boolean } = {},
): Promise<ToonStream[]> {
  const keepIfAllDead = opts.keepIfAllDead ?? true;
  if (!streams.length) return [...streams];
  const states = await mapPool(streams, (s) => probeEmbed(s.link), PROBE_CONCURRENCY);

  const alive = streams
    .filter((_, i) => states[i] === "ok")
    .map((s) => ({ ...s, verified: true }));
  const uncertain = streams
    .filter((_, i) => states[i] === "unknown")
    .map((s) => ({ ...s, verified: false }));
  if (!alive.length) {
    return keepIfAllDead
      ? streams.map((s) => ({ ...s, verified: false }))
      : uncertain;
  }
  return [...alive, ...uncertain];
}

/* ------------------------------------------------------------------ */
/* MegaPlay (megaplay.buzz) — optional extra player                    */
/* ------------------------------------------------------------------ */

/**
 * MegaPlay serves the full Anikoto/HiAnime library through embed-only
 * player URLs. Their catalog has no search endpoint, so the id comes
 * from AniList (POST, primary) or Jikan (GET, fallback); the embed then
 * takes either the MAL or AniList id. Missing mappings answer 404, which
 * the shared probe detects, so a bad id pair drops itself.
 */

const ANILIST_URL = "https://graphql.anilist.co";
const ANILIST_QUERY = `query ($search: String, $type: MediaType, $seasonYear: Int, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    media(search: $search, type: $type, seasonYear: $seasonYear) {
      id
      idMal
      format
      startDate { year }
      title { romaji english }
    }
  }
}`;

/** The documented MegaPlay player patterns. */
export function megaplayStreamUrl(
  kind: "mal" | "ani",
  id: number | string,
  episode: number,
  language: "sub" | "dub",
): string {
  return `https://megaplay.buzz/stream/${kind}/${id}/${episode}/${language}`;
}

export interface AnimeIdHit {
  malId?: number;
  aniId?: number;
  title: string;
  type: "series" | "movie";
  year?: number;
}

/** AniList GraphQL `Page.media[]` → id hits (pure — unit-tested). */
export function idsFromAniList(payload: unknown): AnimeIdHit[] {
  const media = (
    payload as {
      data?: { Page?: { media?: unknown[] } };
    } | null
  )?.data?.Page?.media;
  if (!Array.isArray(media)) return [];
  const hits: AnimeIdHit[] = [];
  for (const raw of media) {
    const item = raw as {
      id?: number;
      idMal?: number | null;
      format?: string | null;
      startDate?: { year?: number | null } | null;
      title?: { romaji?: string | null; english?: string | null } | null;
    };
    if (!item?.id) continue;
    /* One hit per title variant — the watch title may match either the
       english or the romaji name (TMDb uses both across libraries). */
    const titles = [item.title?.english, item.title?.romaji].filter(
      (t, i, arr): t is string => Boolean(t) && arr.indexOf(t) === i,
    );
    if (!titles.length) continue;
    for (const title of titles) {
      hits.push({
        malId: item.idMal ?? undefined,
        aniId: item.id,
        title,
        type: item.format === "MOVIE" ? "movie" : "series",
        year: item.startDate?.year ?? undefined,
      });
    }
  }
  return hits;
}

/** Jikan `/anime` `data[]` → id hits (pure — unit-tested). */
export function idsFromJikan(payload: unknown): AnimeIdHit[] {
  const data = (payload as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(data)) return [];
  const hits: AnimeIdHit[] = [];
  for (const raw of data) {
    const item = raw as {
      mal_id?: number;
      title?: string;
      title_english?: string | null;
      type?: string;
      year?: number | null;
      aired?: { prop?: { from?: { year?: number | null } } };
    };
    if (!item?.mal_id) continue;
    const titles = [item.title_english, item.title].filter(
      (t, i, arr): t is string => Boolean(t) && arr.indexOf(t) === i,
    );
    if (!titles.length) continue;
    for (const title of titles) {
      hits.push({
        malId: item.mal_id,
        title,
        type: item.type === "Movie" ? "movie" : "series",
        year: item.year ?? item.aired?.prop?.from?.year ?? undefined,
      });
    }
  }
  return hits;
}

/** Best id hit for a title: prefer the requested year's entry (season
 *  entries on MAL are per-year), then the usual strict title scoring. */
export function pickAnimeHit(
  hits: readonly AnimeIdHit[],
  title: string,
  want: "series" | "movie",
  year?: number,
): AnimeIdHit | null {
  const scoped = year ? hits.filter((h) => h.year === year) : [];
  return pickBestMatch(scoped.length ? scoped : hits, title, want);
}

const animeIdCache = new Map<string, { at: number; hits: AnimeIdHit[] }>();

/** Title → catalog ids. AniList first (best search + both id kinds),
 *  Jikan as the fallback; both failures just mean "no MegaPlay today". */
async function searchAnimeIds(
  title: string,
  want: "series" | "movie",
  year?: number,
): Promise<AnimeIdHit[]> {
  const key = `${want}|${year ?? ""}|${title.toLowerCase()}`;
  const cached = animeIdCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.hits;

  let hits: AnimeIdHit[] = [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(ANILIST_URL, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          query: ANILIST_QUERY,
          variables: {
            search: title,
            type: "ANIME",
            seasonYear: year ?? null,
            page: 1,
            perPage: 10,
          },
        }),
        signal: controller.signal,
      });
      if (res.ok) hits = idsFromAniList(await res.json().catch(() => null));
    } finally {
      clearTimeout(timer);
    }
  } catch {
    /* fall through to Jikan */
  }

  if (!hits.length) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5_000);
      try {
        const res = await fetch(
          `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=10`,
          { signal: controller.signal },
        );
        if (res.ok) hits = idsFromJikan(await res.json().catch(() => null));
      } finally {
        clearTimeout(timer);
      }
    } catch {
      /* no catalog source — MegaPlay is optional */
    }
  }

  if (animeIdCache.size > 200) animeIdCache.clear();
  animeIdCache.set(key, { at: Date.now(), hits });
  return hits;
}

/**
 * Step 1 of MegaPlay: resolve the catalog hit for a title. Runs in
 * parallel with the ToonStream pipeline (never adds latency) and never
 * throws — MegaPlay is an enhancement on top of ToonStream.
 */
async function prepareMega(opts: {
  title: string;
  mediaType: string;
  year?: number;
}): Promise<AnimeIdHit | null> {
  try {
    const title = opts.title.trim();
    if (!title) return null;
    const want = opts.mediaType === "movie" ? "movie" : "series";
    const hits = await searchAnimeIds(title, want, opts.year);
    if (!hits.length) return null;
    return pickAnimeHit(hits, title, want, opts.year);
  } catch {
    return null;
  }
}

/**
 * Step 2 of MegaPlay: the dub+sub button pair for one episode.
 * `absoluteEpisode` is the show-wide number the site and MAL share
 * (Shippūden S2E1 = 33) — the relative season position would make the
 * player replay episode 1 of the wrong season. Resolves the dub pair
 * first (the Hindi multi-audio the site is built around), falls back
 * from the MAL id to the AniList id when their MAL mapping is missing
 * (404), and lets verifyStreams drop confirmed-dead pairs instead of
 * keeping them. Never throws.
 */
async function megaPair(
  hit: AnimeIdHit,
  absoluteEpisode: number,
  mediaType: string,
): Promise<ToonStream[]> {
  try {
    const ep = mediaType === "movie" ? 1 : Math.max(1, absoluteEpisode || 1);
    let kind: "mal" | "ani" | null = null;
    if (hit.malId) {
      const state = await probeEmbed(megaplayStreamUrl("mal", hit.malId, ep, "dub"));
      if (state !== "dead") kind = "mal";
    }
    if (!kind && hit.aniId) {
      const state = await probeEmbed(megaplayStreamUrl("ani", hit.aniId, ep, "dub"));
      if (state !== "dead") kind = "ani";
    }
    if (!kind) return [];
    const id = kind === "mal" ? hit.malId! : hit.aniId!;

    const button = (language: "sub" | "dub"): ToonStream => {
      const url = megaplayStreamUrl(kind!, id, ep, language);
      return {
        language: language === "dub" ? "Hindi" : "Sub",
        server: language === "dub" ? "MegaPlay Hindi" : "MegaPlay Sub",
        link: url,
        play_url: url,
        embedUrl: url,
        playableUrl: null,
        verified: true,
        direct: false,
        note: language === "dub" ? "default server" : "mirror",
        hls: false,
        raw: true,
      };
    };
    /* keepIfAllDead:false — a fully-dead optional source disappears
       instead of occupying the button row; unknowns stay flagged. */
    return await verifyStreams([button("dub"), button("sub")], {
      keepIfAllDead: false,
    });
  } catch {
    return [];
  }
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

interface MoviePagePayload {
  movieUrl?: string;
  movieDetails?: { language?: string };
  videoOptions?: { iframes?: RawIframe[] };
}

interface EpisodePagePayload {
  episodeUrl?: string;
  episodeSlug?: string;
  episodes?: { url?: string; image?: string; episodeNumber?: string; title?: string }[];
  servers?: RawEpisodeServer[];
  languages?: string[];
  seasons?: { seasonNumber?: number; name?: string }[];
  image?: string | null;
  description?: string;
  duration?: string;
}

function episodeHasContent(data: EpisodePagePayload): boolean {
  return (
    (Array.isArray(data.servers) && data.servers.length > 0) ||
    (Array.isArray(data.episodes) && data.episodes.length > 0) ||
    Boolean(data.image) ||
    Boolean(data.description) ||
    Boolean(data.duration)
  );
}

type EpisodePageHit = {
  ok: true;
  data: EpisodePagePayload;
  /** Slug prefix the episode page actually lives under. */
  prefix: string;
  slug: string;
  /** Show-wide episode number the site's slug carries (Shippūden S2E1 → 33). */
  absoluteEpisode: number;
  match: { id: string; title: string } | null;
  path: string;
};

type EpisodePageMiss = {
  ok: false;
  stage: "search" | "episode";
  message: string;
  path?: string;
  probed?: { url: string; status: number }[];
};

/* ------------------------------------------------------------------ */
/* Continuous season numbering (S2E1 → 2x33, not 2x1)                  */
/* ------------------------------------------------------------------ */

/**
 * The site numbers episodes continuously across seasons — Shippūden's S1
 * is 1..32, so S2E1 lives at `2x33` (the same boundaries TMDb/Wikipedia
 * use) while `2x1` 404s. Resolving season s therefore needs season s-1's
 * last absolute number, found by walking seasons 1..s-1 one episode page
 * at a time — every page lists its own season. Cached per slug prefix.
 */
const seasonWalkCache = new Map<string, { at: number; lastAbs: Map<number, number> }>();

async function firstAbsoluteEpisode(prefix: string, season: number): Promise<number | null> {
  if (season <= 1) return 1;
  let entry = seasonWalkCache.get(prefix);
  if (!entry || Date.now() - entry.at > 30 * 60_000) {
    if (seasonWalkCache.size > 100) seasonWalkCache.clear();
    entry = { at: Date.now(), lastAbs: new Map<number, number>() };
    seasonWalkCache.set(prefix, entry);
  }
  const lastAbs = entry.lastAbs;
  for (let k = 1; k < season; k++) {
    if (lastAbs.has(k)) continue;
    if (k > 1 && !lastAbs.has(k - 1)) return null;
    const firstOfK = k === 1 ? 1 : (lastAbs.get(k - 1) as number) + 1;
    const res = await toonFetch<EpisodePagePayload>(
      `/episode/${encodeURIComponent(episodeSlug(prefix, k, firstOfK))}`,
      {},
      { attempts: 2, timeoutMs: 8_000 },
    );
    if (!res.ok || !episodeHasContent(res.data)) return null;
    const numbers = (Array.isArray(res.data.episodes) ? res.data.episodes : [])
      .map((row) => parseEpisodeRef(row))
      .filter((p): p is { season: number; episode: number } => Boolean(p && p.season === k))
      .map((p) => p.episode);
    if (!numbers.length) return null;
    lastAbs.set(k, Math.max(...numbers));
  }
  const last = lastAbs.get(season - 1);
  return last === undefined ? null : last + 1;
}

/**
 * A definitive "this slug doesn't exist" answer from the API. The
 * upstream wraps the site's own `HTTP 404 — …` reply inside other
 * statuses (422, sometimes 200/500 carrying the wrapped text), and
 * treating those as fatal aborted the whole ladder at the first prefix
 * that has no episode pages — killing seasons > 1 (and their grids) even
 * though the real page exists under the next prefix. Transport
 * failures, rate limits and plain server errors are NOT misses — they
 * still surface verbatim.
 */
export function isWrappedNotFound(res: { status: number; message: string }): boolean {
  if (res.status === 400 || res.status === 404 || res.status === 422) return true;
  return res.message.includes("HTTP 404");
}

/**
 * Find the provider's page for title×season×episode with a ladder that
 * survives the search endpoint's weak spots:
 *   1. search the title (existing matcher, with its variants),
 *   2. probe /episode/{prefix}-{s}x{e} for every slug prefix the title
 *      suggests — the series id and slugified title variants, because some
 *      shows' episode permalinks don't derive from their series slug
 *      (naruto-shippuden-hindi-dub series → naruto-shippuden-1x1 episode),
 *   3. when search answered with nothing usable, re-search single tokens
 *      (scored against the original title) and probe those prefixes too.
 * Wrapped site-404 answers count as misses (isWrappedNotFound) so one
 * prefix without episode pages can't abort the ladder; transport
 * failures surface verbatim instead of becoming a fake miss.
 */
async function findEpisodePage(
  title: string,
  season: number,
  episode: number,
): Promise<EpisodePageHit | EpisodePageMiss> {
  const missMessage = `Episode ${season}×${episode} isn’t on ToonStream yet.`;
  const slugRes = await resolveSeriesSlug(title, "series");
  if (!slugRes.ok) {
    return { ok: false, stage: "search", message: slugRes.message, probed: [] };
  }
  let match = slugRes.match;
  let lastPath: string | undefined;

  const probePrefixes = async (
    prefixes: string[],
  ): Promise<EpisodePageHit | EpisodePageMiss | null> => {
    const tried = new Set<string>();
    for (const prefix of prefixes) {
      /* Continuous numbering first (S2E1 → 2x33 — the site's real
         permalink), then the raw {s}x{e} form for per-season-numbered
         shows and callers already holding an absolute number. */
      const candidates: { slug: string; absoluteEpisode: number }[] = [];
      if (season > 1) {
        const first = await firstAbsoluteEpisode(prefix, season);
        if (first !== null) {
          const absoluteEpisode = first + episode - 1;
          if (absoluteEpisode !== episode) {
            candidates.push({
              slug: episodeSlug(prefix, season, absoluteEpisode),
              absoluteEpisode,
            });
          }
        }
      }
      candidates.push({
        slug: episodeSlug(prefix, season, episode),
        absoluteEpisode: episode,
      });

      for (const candidate of candidates) {
        if (tried.has(candidate.slug)) continue;
        tried.add(candidate.slug);
        const res = await toonFetch<EpisodePagePayload>(
          `/episode/${encodeURIComponent(candidate.slug)}`,
        );
        lastPath = res.path;
        if (res.ok) {
          /* An empty shell is as good as a miss — keep probing. */
          if (episodeHasContent(res.data)) {
            return {
              ok: true,
              data: res.data,
              prefix,
              slug: candidate.slug,
              absoluteEpisode: candidate.absoluteEpisode,
              match,
              path: res.path,
            };
          }
          continue;
        }
        /* Wrapped site-404s (any status) are misses — keep probing the
           remaining prefixes instead of dying on the first one. */
        if (isWrappedNotFound(res)) continue;
        return {
          ok: false,
          stage: "episode",
          message: res.message,
          path: res.path,
          probed: probe(res.path, res.status),
        };
      }
    }
    return null;
  };

  let hit: EpisodePageHit | EpisodePageMiss | null =
    await probePrefixes(slugPrefixes(title, match?.id));
  if (hit) return hit;

  if (!match) {
    /* Search answered but nothing was close enough (it sometimes returns
       unrelated results) — retry with single tokens before giving up. */
    const tokenMatch = await tokenSearchMatch(title, "series");
    if (tokenMatch) {
      match = tokenMatch;
      hit = await probePrefixes(slugPrefixes(title, match.id));
      if (hit) return hit;
    }
    return {
      ok: false,
      stage: "search",
      message: `No ToonStream match for “${title}”.`,
      probed: [],
    };
  }

  return {
    ok: false,
    stage: "episode",
    message: missMessage,
    path: lastPath,
  };
}

/**
 * Title + season + episode → playable ToonStream servers.
 *
 * TV:     findEpisodePage's ladder (search → slug-prefix probes → token
 *         re-search) → the page's servers[] (brand-named embed list; the
 *         default server leads). When a page carries no servers, fall back
 *         to the API's /api/embed resolver picking the default player.
 * Movie:  search → movie slug (slugified title probes + token re-search
 *         when search finds nothing) → /movies/{path} → the iframe list.
 */
export async function resolveEpisodeStream(options: {
  title: string;
  season: number;
  episode: number;
  mediaType?: string;
  /** Air year from the watch URL — pins the right season entry when
   *  resolving the MegaPlay/MAL id. */
  year?: number;
}): Promise<ResolveStreamResult> {
  const mediaType = options.mediaType === "movie" ? "movie" : "tv";
  const want = mediaType === "movie" ? "movie" : "series";
  const title = options.title.trim();

  /* Optional MegaPlay id lookup resolves alongside the core pipeline so
     its latency never stacks on ToonStream's. Never rejects. */
  const megaPrep = prepareMega({ title, mediaType, year: options.year }).catch(
    () => null as AnimeIdHit | null,
  );

  const slugRes = await resolveSeriesSlug(title, want);
  if (!slugRes.ok) {
    /* Transport failure — surface the API's own error, not a fake miss. */
    return { ok: false, stage: "search", message: slugRes.message, probed: [] };
  }

  if (mediaType === "movie") {
    /* MegaPlay's movie pair (episode 1) resolves alongside the fetches. */
    const megaP = megaPrep
      .then((hit2) => (hit2 ? megaPair(hit2, 1, "movie") : []))
      .catch(() => [] as ToonStream[]);
    let match = slugRes.match;
    let preload: { path: string; data: MoviePagePayload } | null = null;
    if (!match) {
      /* Search answered with nothing usable — probe /movies/{slug} with
         slugified title variants directly (the route slug is the title). */
      for (const prefix of slugPrefixes(title)) {
        const res = await toonFetch<MoviePagePayload>(
          `/movies/${encodeURIComponent(prefix)}`,
        );
        if (res.ok) {
          preload = { path: res.path, data: res.data };
          match = { id: prefix, title };
          break;
        }
        if (!isWrappedNotFound(res)) {
          return {
            ok: false,
            stage: "movies",
            message: res.message,
            path: res.path,
            probed: probe(res.path, res.status),
          };
        }
      }
    }
    if (!match) match = await tokenSearchMatch(title, "movie");
    if (!match) {
      return {
        ok: false,
        stage: "search",
        message: `No ToonStream match for “${title}”.`,
        probed: [],
      };
    }

    let resPath: string;
    let resData: MoviePagePayload;
    if (preload) {
      resPath = preload.path;
      resData = preload.data;
    } else {
      const fetched = await toonFetch<MoviePagePayload>(
        `/movies/${encodeURIComponent(match.id)}`,
      );
      if (!fetched.ok) {
        const miss = isWrappedNotFound(fetched);
        return {
          ok: false,
          stage: "movies",
          message: miss
            ? `ToonStream has no movie page for “${match.title}”.`
            : fetched.message,
          path: fetched.path,
          probed: probe(fetched.path, fetched.status),
        };
      }
      resPath = fetched.path;
      resData = fetched.data;
    }

    let streams = movieStreamsFromIframes(
      resData.videoOptions?.iframes ?? [],
      resData.movieDetails?.language || "Multi",
    );
    if (streams.length) {
      streams = await verifyStreams(streams);
    }
    if (!streams.length) {
      /* No iframe list scraped — fall back to the page's default player. */
      const pageUrl = absoluteUrl(resData.movieUrl, `/movies/${match.id}/`);
      streams = [await buildAutoStream(pageUrl, resData.movieDetails?.language || "Multi", "ToonStream")];
    }
    if (!streams.length) {
      return {
        ok: false,
        stage: "streams",
        message: "No working server was found for this movie.",
        path: resPath,
      };
    }
    const mega = await megaP;
    if (mega.length) streams = [...mega, ...streams];
    return {
      ok: true,
      stage: "ok",
      provider: "toonstream",
      seriesSlug: match.id,
      seriesTitle: match.title,
      streams,
      chosen: streams[0],
      path: resPath,
    };
  }

  const hit = await findEpisodePage(title, options.season, options.episode);
  if (!hit.ok) {
    return {
      ok: false,
      stage: hit.stage,
      message: hit.message,
      path: hit.path,
      probed: hit.probed,
    };
  }
  const data = hit.data;
  const slug = hit.slug;
  /* MegaPlay plays the show-wide number the site's slug carries (S2E1 →
     33) — the relative position would replay episode 1 of the wrong
     season. Resolves alongside the server probing below. */
  const megaP = megaPrep
    .then((prep) => (prep ? megaPair(prep, hit.absoluteEpisode, "tv") : []))
    .catch(() => [] as ToonStream[]);
  const servers = Array.isArray(data.servers) ? data.servers : [];

  const language =
    Array.isArray(data.languages) && data.languages.length
      ? data.languages.join(", ")
      : "Multi";

  let streams: ToonStream[] = [];
  if (servers.length) {
    /* Probe every server for real: dead hosts and dead-video pages are
       dropped, honest flags drive the Player's badges and ordering. */
    streams = await verifyStreams(episodeStreamsFromServers(servers, language));
  }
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
      path: hit.path,
    };
  }

  /* MegaPlay leads when it resolved — its hosted library is the most
     reliable option; ToonStream's verified servers follow. */
  const mega = await megaP;
  if (mega.length) streams = [...mega, ...streams];

  return {
    ok: true,
    stage: "ok",
    provider: "toonstream",
    /* Where the episode page actually lives — may differ from the series
       slug search returned (naruto-shippuden-hindi-dub → naruto-shippuden). */
    seriesSlug: hit.prefix,
    seriesTitle: hit.match?.title || title,
    streams,
    chosen: streams[0],
    path: hit.path,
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
 * Season grid from the same source as playback: the episode page that
 * findEpisodePage resolves carries that season's episodes (numbers,
 * titles, stills) plus the season list; `/series/{slug}` is the fallback
 * when the episode page omits seasons. Returns null when the title cannot
 * be resolved — callers fall through to a synthesised grid.
 */
export async function getToonSeasonGrid(
  title: string,
  season: number,
): Promise<{ seasons: ToonGridSeason[]; episodes: ToonGridEpisode[]; path: string } | null> {
  const hit = await findEpisodePage(title, season, 1);
  if (!hit.ok) return null;
  const data = hit.data;

  const rawEpisodes = Array.isArray(data.episodes) ? data.episodes : [];
  const seen = new Set<number>();
  const collected: { season: number; abs: number; title: string; still: string | null }[] = [];
  for (const raw of rawEpisodes) {
    const parsed = raw ? parseEpisodeRef(raw) : null;
    if (!parsed || seen.has(parsed.episode)) continue;
    seen.add(parsed.episode);
    const rawTitle = typeof raw.title === "string" ? raw.title.trim() : "";
    collected.push({
      season: parsed.season,
      abs: parsed.episode,
      title: rawTitle,
      still: raw.image ? String(raw.image) : null,
    });
  }
  /* The page lists its own season; keep those rows and renumber to the
     per-season position every other grid source uses (TMDb, synth) —
     S2's first row is "Episode 1" even though its site slug is 2x33. */
  const own = collected.filter((e) => e.season === season);
  const rows = (own.length ? own : collected).sort((a, b) => a.abs - b.abs);
  const episodes: ToonGridEpisode[] = rows.map((e, i) => ({
    number: i + 1,
    title: e.title && !looksLikeIndexTitle(e.title) ? e.title : `Episode ${i + 1}`,
    still: e.still,
  }));
  if (!episodes.length) return null;

  /* The episode page's own season tabs first (what playback can actually
     switch to), then the series page, then a single-season fallback. */
  const fromEpisode = (Array.isArray(data.seasons) ? data.seasons : [])
    .map((s) => ({ number: Number(s.seasonNumber) || 0, name: s.name || "" }))
    .filter((s) => s.number > 0);
  let source = fromEpisode;
  if (!source.length) {
    const seriesRes = await toonFetch<{ availableSeasons?: { seasonNumber?: number; name?: string }[] }>(
      `/series/${encodeURIComponent(hit.match?.id ?? hit.prefix)}`,
      {},
      { attempts: 2 },
    );
    if (seriesRes.ok) {
      source = (seriesRes.data.availableSeasons ?? [])
        .map((s) => ({ number: Number(s.seasonNumber) || 0, name: s.name || "" }))
        .filter((s) => s.number > 0);
    }
  }

  const seasons: ToonGridSeason[] = source.length
    ? source.map((s) => ({
        number: s.number,
        name: s.name || `Season ${s.number}`,
        episodeCount: s.number === season ? episodes.length : 0,
      }))
    : [{ number: season, name: `Season ${season}`, episodeCount: episodes.length }];

  return { seasons, episodes, path: hit.path };
}
