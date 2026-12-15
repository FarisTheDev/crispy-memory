/** Renime API client used by ToonsWorld's server routes and pages. */

export const STREAM_API_BASE = (
  process.env.NEXT_PUBLIC_STREAM_API_URL || "https://renime-api.vercel.app"
).replace(/\/+$/, "");

export const STREAM_API_BASES = [STREAM_API_BASE];
export type Provider = "animesalt" | "watchanimeworld";
export type SearchSource = Provider | "all" | "toonstream";

const SITE_ORIGIN = (
  process.env.STREAM_API_ORIGIN ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://toonsworld.bond"
).replace(/\/+$/, "");

export function providerForUrl(value: string): Provider | undefined {
  const text = (value || "").toLowerCase();
  if (text.includes("animesalt") || text === "salt" || text === "as") return "animesalt";
  if (
    text.includes("watchanimeworld") ||
    text === "waw" ||
    text === "animeworld" ||
    text === "awi"
  ) return "watchanimeworld";
  return undefined;
}

export interface StreamApiError {
  ok: false;
  status: number;
  message: string;
  path?: string;
  probed?: { url: string; status: number }[];
}
export type StreamApiResult<T> = { ok: true; data: T; path: string } | StreamApiError;

type RenimeEnvelope<T> = {
  success?: boolean;
  data?: T;
  error?: string;
  message?: string;
};

async function renimeFetch<T>(
  path: string,
  params: Record<string, string> = {},
): Promise<StreamApiResult<T>> {
  const url = new URL(`/api/${path.replace(/^\/+|\/+$/g, "")}`, `${STREAM_API_BASE}/`);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }

  try {
    const response = await fetch(url, {
      headers: {
        accept: "application/json",
        origin: SITE_ORIGIN,
        referer: `${SITE_ORIGIN}/`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const text = (await response.text()).trim();
    let body: RenimeEnvelope<T> | null = null;
    if (text.startsWith("{") || text.startsWith("[")) {
      body = JSON.parse(text) as RenimeEnvelope<T>;
    }
    if (!response.ok || !body || body.success === false) {
      return {
        ok: false,
        status: response.status,
        path: url.pathname,
        probed: [{ url: url.toString(), status: response.status }],
        message:
          body?.message || body?.error ||
          (response.status === 403
            ? "Renime rejected this site origin. Add the site URL to Renime's CORS_ORIGIN setting."
            : `Renime API answered ${response.status}.`),
      };
    }
    return {
      ok: true,
      data: (body.data === undefined ? body : body.data) as T,
      path: url.pathname,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      path: url.pathname,
      probed: [{ url: url.toString(), status: 0 }],
      message: error instanceof Error ? error.message : `Renime API is unreachable at ${STREAM_API_BASE}`,
    };
  }
}

export interface ApiSearchResult {
  id?: string;
  title: string;
  link: string;
  image?: string;
  type?: "series" | "movie" | "unknown" | string;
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
  id?: string;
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
  link: string;
  resolved?: boolean;
  is_bypassed?: boolean;
  type?: string;
  video_url?: string | null;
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

export interface ApiHealth {
  online: boolean;
  status: number;
  url: string;
  checkedAt: string;
}
let healthCache: { at: number; value: ApiHealth } | null = null;
export async function checkApiHealth(): Promise<ApiHealth> {
  if (healthCache && Date.now() - healthCache.at < 30_000) return healthCache.value;
  const checkedAt = new Date().toISOString();
  const result = await renimeFetch<unknown>("health");
  const value = {
    online: result.ok,
    status: result.ok ? 200 : result.status,
    url: `${STREAM_API_BASE}/api/health`,
    checkedAt,
  };
  healthCache = { at: Date.now(), value };
  return value;
}

const searchCache = new Map<string, ApiSearchPayload>();
function normalizeProvider(source: SearchSource): Provider {
  return source === "toonstream" ? "watchanimeworld" : source === "all" ? "animesalt" : source;
}

async function searchProvider(q: string, provider: Provider): Promise<StreamApiResult<ApiSearchPayload>> {
  const response = await renimeFetch<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
    "search",
    { q, provider },
  );
  if (!response.ok) return response;
  const raw = Array.isArray(response.data) ? response.data : response.data.items ?? [];
  const results: ApiSearchResult[] = raw
    .map((item) => {
      const id = String(item.id ?? "").trim();
      return {
        id,
        title: String(item.title ?? "").trim(),
        link: id,
        image: item.image ? String(item.image) : undefined,
        type: item.type ? String(item.type) : undefined,
        source: provider,
      };
    })
    .filter((item) => item.id && item.title);
  return {
    ok: true,
    path: response.path,
    data: { query: q, source: provider, total: results.length, results },
  };
}

export async function searchStreams(
  q: string,
  source: SearchSource = "animesalt",
): Promise<StreamApiResult<ApiSearchPayload>> {
  const query = q.trim();
  if (!query) return { ok: false, status: 400, message: "Query required" };
  const key = `${source}:${query.toLowerCase()}`;
  const cached = searchCache.get(key);
  if (cached) return { ok: true, data: cached, path: "/api/search" };

  if (source !== "all") {
    const result = await searchProvider(query, normalizeProvider(source));
    if (result.ok) searchCache.set(key, result.data);
    return result;
  }

  const [salt, world] = await Promise.all([
    searchProvider(query, "animesalt"),
    searchProvider(query, "watchanimeworld"),
  ]);
  if (!salt.ok && !world.ok) return salt;
  const combined = [
    ...(salt.ok ? salt.data.results : []),
    ...(world.ok ? world.data.results : []),
  ];
  const unique = Array.from(new Map(combined.map((item) => [`${item.source}:${item.id}`, item])).values());
  const data = { query, source: "all", total: unique.length, results: unique };
  searchCache.set(key, data);
  return { ok: true, data, path: "/api/search" };
}

const seriesCache = new Map<string, string | null>();
export function titleVariants(title: string): string[] {
  const value = title.trim();
  if (!value) return [];
  return Array.from(new Set([
    value,
    value.split(/\s*[:–—-]\s*/)[0]?.trim(),
    value.replace(/\s*[([][^)\]]*[)\]]\s*/g, "").trim(),
  ].filter((part): part is string => Boolean(part && part.length > 2)))).slice(0, 3);
}

export async function resolveSeriesUrl(
  title: string,
  source: SearchSource | string = "animesalt",
): Promise<string | null> {
  const provider = normalizeProvider(
    source === "watchanimeworld" || source === "animesalt" || source === "all" || source === "toonstream"
      ? source
      : "animesalt",
  );
  const key = `${provider}:${title.trim().toLowerCase()}`;
  if (seriesCache.has(key)) return seriesCache.get(key) ?? null;
  for (const query of titleVariants(title)) {
    const result = await searchProvider(query, provider);
    if (!result.ok) continue;
    const exact = result.data.results.find((item) => item.title.toLowerCase() === title.trim().toLowerCase());
    const match = exact ?? result.data.results.find((item) => item.type !== "movie") ?? result.data.results[0];
    if (match?.id) {
      const value = `${provider}:${match.id}`;
      seriesCache.set(key, value);
      return value;
    }
  }
  seriesCache.set(key, null);
  return null;
}

function parseResource(value: string): { provider: Provider; id: string } {
  const separator = value.indexOf(":");
  if (separator > 0) {
    const candidate = value.slice(0, separator);
    if (candidate === "animesalt" || candidate === "watchanimeworld") {
      return { provider: candidate, id: value.slice(separator + 1) };
    }
  }
  return { provider: providerForUrl(value) ?? "animesalt", id: value.split("/").filter(Boolean).pop() ?? value };
}

export async function getEpisodes(
  seriesResource: string,
  season: number | string,
): Promise<StreamApiResult<ApiEpisodesPayload>> {
  const { provider, id } = parseResource(seriesResource);
  const response = await renimeFetch<{
    id?: string;
    season?: number;
    episodes?: Array<Record<string, unknown>>;
  }>(`episodes/${encodeURIComponent(id)}/${encodeURIComponent(String(season))}`, { provider });
  if (!response.ok) return response;
  const episodes: ApiEpisode[] = (response.data.episodes ?? []).map((item) => {
    const episodeId = String(item.id ?? "");
    const number = String(item.episode ?? "");
    return {
      id: episodeId,
      epNum: number,
      season: String(item.season ?? season),
      episode: number,
      title: String(item.title ?? `Episode ${number}`),
      link: `${provider}:${episodeId}`,
      image: item.image ? String(item.image) : undefined,
    };
  });
  return {
    ok: true,
    path: response.path,
    data: {
      title: id,
      page_url: `${provider}:${id}`,
      seasons: [{ name: `Season ${season}`, seasonNum: String(season) }],
      episodes,
    },
  };
}

const QUALITY_ORDER = ["fhd", "1080", "hd", "720", "sd", "480", "360"];
export function orderStreams(streams: ApiStream[]): ApiStream[] {
  const score = (stream: ApiStream) => {
    const language = stream.language.toLowerCase();
    const server = stream.server.toLowerCase();
    let value = /hindi/.test(language) ? 100 : /multi/.test(language) ? 60 : 0;
    const quality = QUALITY_ORDER.findIndex((item) => server.includes(item));
    if (quality >= 0) value += 10 - quality;
    return value;
  };
  return [...streams].sort((a, b) => score(b) - score(a));
}

export function streamCandidates(stream: ApiStream, base = STREAM_API_BASE): string[] {
  const output: string[] = [];
  for (const candidate of [stream.video_url, stream.link, stream.play_url]) {
    if (!candidate?.trim()) continue;
    try {
      const absolute = /^https?:\/\//i.test(candidate)
        ? candidate.trim()
        : new URL(candidate.trim(), `${base.replace(/\/+$/, "")}/`).toString();
      if (!output.includes(absolute)) output.push(absolute);
    } catch { /* ignore malformed upstream URLs */ }
  }
  return output;
}

export function pickHindiStream(streams: ApiStream[]): ApiStream | null {
  const ordered = orderStreams(streams);
  return ordered.find((stream) => /hindi/i.test(stream.language)) ??
    ordered.find((stream) => /multi/i.test(stream.language)) ?? ordered[0] ?? null;
}

export async function getStreams(episodeResource: string): Promise<StreamApiResult<ApiStreamsPayload>> {
  const { provider, id } = parseResource(episodeResource);
  const response = await renimeFetch<{
    id?: string;
    servers?: Array<{ server?: number; name?: string; url?: string }>;
  }>(`embed/${encodeURIComponent(id)}`, { provider });
  if (!response.ok) return response;
  const streams = orderStreams((response.data.servers ?? [])
    .filter((server) => Boolean(server.url))
    .map((server) => ({
      language: provider === "animesalt" ? "Hindi" : "Multi Audio",
      server: server.name || `Server ${server.server ?? ""}`,
      link: server.url!,
      play_url: server.url!,
      type: "embed",
      resolved: true,
    })));
  return { ok: true, path: response.path, data: { title: id, streams, downloads: [] } };
}

export async function getEpisodeThumbnail(): Promise<ApiThumbnailPayload | null> {
  return null;
}

async function attemptProvider(
  provider: Provider,
  options: { title: string; season: number; episode: number },
) {
  const series = await resolveSeriesUrl(options.title, provider);
  if (!series) return { ok: false as const, stage: "search" as const, message: `No ${provider} match for “${options.title}”.`, probed: [] };
  const episodes = await getEpisodes(series, options.season);
  if (!episodes.ok) return { ...episodes, stage: "episodes" as const };
  const episode = episodes.data.episodes.find((item) => Number(item.episode) === options.episode) ??
    episodes.data.episodes[options.episode - 1];
  if (!episode) return { ok: false as const, stage: "episodes" as const, message: `Episode ${options.season}×${options.episode} was not found on ${provider}.`, probed: [] };
  const streams = await getStreams(episode.link);
  if (!streams.ok) return { ...streams, stage: "streams" as const };
  const ordered = orderStreams(streams.data.streams);
  if (!ordered.length) return { ok: false as const, stage: "streams" as const, message: `Renime returned no playable servers from ${provider}.`, probed: [] };
  const chosen = pickHindiStream(ordered);
  return {
    ok: true as const,
    stage: "ok" as const,
    provider,
    seriesUrl: series,
    seriesTitle: episodes.data.title,
    seasons: episodes.data.seasons,
    episodes: episodes.data.episodes,
    episode,
    streams: ordered,
    downloads: [],
    chosen,
    path: streams.path,
    isHindi: /hindi|multi/i.test(chosen?.language ?? ""),
  };
}

export async function resolveEpisodeStream(options: {
  title: string;
  season: number;
  episode: number;
}) {
  const salt = await attemptProvider("animesalt", options);
  if (salt.ok) return { ...salt, probed: [] };
  const world = await attemptProvider("watchanimeworld", options);
  if (world.ok) return { ...world, probed: [] };
  return {
    ok: false as const,
    stage: salt.stage,
    message: `${salt.message} ${world.message}`,
    probed: [...(salt.probed ?? []), ...(world.probed ?? [])],
  };
}
