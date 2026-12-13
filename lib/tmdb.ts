/**
 * TMDb metadata layer — trending / popular / search / detail / seasons.
 * Anime only: genre 16 (Animation) and Japanese origin where possible.
 * Hindi is the primary language: we ask for hi-IN first and fall back to
 * en-US when a title has no Hindi translation.
 */

const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY || "";
const TOKEN = process.env.NEXT_PUBLIC_TMDB_ACCESS_TOKEN || "";
const BASE = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";

export const ANIMATION_GENRE = 16;

export function tmdbConfigured() {
  return Boolean((KEY && !KEY.startsWith("your_")) || TOKEN);
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { accept: "application/json" };
  if (TOKEN) h.authorization = `Bearer ${TOKEN}`;
  return h;
}

async function tmdb<T>(path: string, params: Record<string, string> = {}): Promise<T | null> {
  if (!tmdbConfigured()) return null;
  const url = new URL(BASE + path);
  if (KEY && !TOKEN) url.searchParams.set("api_key", KEY);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  try {
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/* ----------------------------- types ----------------------------- */

export interface TmdbSeason {
  season_number: number;
  name: string;
  episode_count: number;
  air_date?: string | null;
  overview?: string;
  poster_path?: string | null;
}

export interface TmdbEpisode {
  id: number;
  episode_number: number;
  season_number: number;
  name: string;
  overview?: string;
  still_path?: string | null;
  air_date?: string | null;
  runtime?: number | null;
  vote_average?: number;
}

export interface Anime {
  id: number;
  mediaType: "tv" | "movie";
  title: string;
  originalTitle?: string;
  overview: string;
  poster: string | null;
  backdrop: string | null;
  rating: number;
  year: string | null;
  genres: string[];
  language: string;
  episodeRunTime?: number | null;
  seasons?: TmdbSeason[];
  status?: string;
  tagline?: string | null;
  originalLanguage?: string;
}

interface TmdbShowRaw {
  id: number;
  name?: string;
  title?: string;
  original_name?: string;
  original_title?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  first_air_date?: string;
  release_date?: string;
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
  original_language?: string;
  media_type?: string;
  episode_run_time?: number[];
  seasons?: TmdbSeason[];
  status?: string;
  tagline?: string;
}

const GENRE_NAMES: Record<number, string> = {
  10759: "Action & Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  10765: "Sci-Fi & Fantasy",
  9648: "Mystery",
  28: "Action",
  12: "Adventure",
  14: "Fantasy",
  878: "Science Fiction",
  53: "Thriller",
  10749: "Romance",
  27: "Horror",
};

function img(path?: string | null, size = "w500") {
  return path ? `${IMG}/${size}${path.startsWith("/") ? path : `/${path}`}` : null;
}

export function normalize(raw: TmdbShowRaw, mediaType?: "tv" | "movie"): Anime {
  const type: "tv" | "movie" =
    mediaType ?? (raw.media_type === "movie" ? "movie" : raw.media_type === "tv" ? "tv" : "tv");
  const date = raw.first_air_date || raw.release_date || "";
  const genres =
    raw.genres?.map((g) => g.name) ??
    (raw.genre_ids ?? []).map((id) => GENRE_NAMES[id]).filter(Boolean);

  return {
    id: raw.id,
    mediaType: type,
    title: raw.name || raw.title || raw.original_name || raw.original_title || "Untitled",
    originalTitle: raw.original_name || raw.original_title,
    overview: raw.overview || "",
    poster: img(raw.poster_path, "w500"),
    backdrop: img(raw.backdrop_path, "w1280"),
    rating: Number((raw.vote_average ?? 0).toFixed(1)),
    year: date ? date.slice(0, 4) : null,
    genres: genres.slice(0, 3),
    language: raw.original_language || "ja",
    episodeRunTime: raw.episode_run_time?.[0] ?? null,
    seasons: raw.seasons?.filter((s) => s.season_number > 0),
    status: raw.status,
    tagline: raw.tagline || null,
    originalLanguage: raw.original_language,
  };
}

/* --------------------------- endpoints --------------------------- */

async function discover(path: string, params: Record<string, string> = {}): Promise<Anime[]> {
  const hi = await tmdb<{ results: TmdbShowRaw[] }>(path, {
    language: "hi-IN",
    with_genres: String(ANIMATION_GENRE),
    ...params,
  });
  const results = hi?.results?.length
    ? hi.results
    : (
        await tmdb<{ results: TmdbShowRaw[] }>(path, {
          language: "en-US",
          with_genres: String(ANIMATION_GENRE),
          ...params,
        })
      )?.results ?? [];
  return results.filter((r) => r.media_type !== "person").map((r) => normalize(r));
}

export function getTrending(): Promise<Anime[]> {
  return discover("/trending/tv/week", { sort_by: "popularity.desc" });
}

export function getPopular(): Promise<Anime[]> {
  return discover("/tv/popular", { page: "1" });
}

export function getTopRated(): Promise<Anime[]> {
  return discover("/tv/top_rated", { page: "1" });
}

export function getAiringToday(): Promise<Anime[]> {
  return discover("/tv/airing_today", { page: "1" });
}

export async function searchAnime(query: string): Promise<Anime[]> {
  if (!query.trim()) return [];
  const hi = await tmdb<{ results: TmdbShowRaw[] }>("/search/multi", {
    query,
    language: "hi-IN",
    include_adult: "false",
  });
  const results =
    hi?.results?.length && hi.results.some((r) => r.overview)
      ? hi.results
      : (
          await tmdb<{ results: TmdbShowRaw[] }>("/search/multi", {
            query,
            language: "en-US",
            include_adult: "false",
          })
        )?.results ?? [];

  return results
    .filter((r) => r.media_type !== "person")
    .filter((r) => {
      const ids = r.genre_ids ?? [];
      const named = r.genres?.map((g) => g.name) ?? [];
      return ids.includes(ANIMATION_GENRE) || named.includes("Animation") || !ids.length;
    })
    .slice(0, 24)
    .map((r) => normalize(r));
}

export async function getAnimeDetail(id: number, mediaType: "tv" | "movie" = "tv"): Promise<Anime | null> {
  const path = mediaType === "movie" ? `/movie/${id}` : `/tv/${id}`;
  const hi = await tmdb<TmdbShowRaw>(path, {
    language: "hi-IN",
    append_to_response: "seasons",
  });
  const raw =
    hi && (hi.name || hi.title)
      ? hi
      : await tmdb<TmdbShowRaw>(path, { language: "en-US", append_to_response: "seasons" });
  return raw ? normalize(raw, mediaType) : null;
}

export async function getSeasonEpisodes(
  id: number,
  season: number,
  mediaType: "tv" | "movie" = "tv",
): Promise<TmdbEpisode[]> {
  if (mediaType === "movie") return [];
  const hi = await tmdb<{ episodes: TmdbEpisode[] }>(`/tv/${id}/season/${season}`, {
    language: "hi-IN",
  });
  const data =
    hi?.episodes?.length
      ? hi
      : await tmdb<{ episodes: TmdbEpisode[] }>(`/tv/${id}/season/${season}`, {
          language: "en-US",
        });
  return data?.episodes ?? [];
}

/** Artwork + synopsis for one episode — Hindi overview first. */
export async function getEpisode(
  id: number,
  season: number,
  episode: number,
): Promise<TmdbEpisode | null> {
  const hi = await tmdb<TmdbEpisode>(`/tv/${id}/season/${season}/episode/${episode}`, {
    language: "hi-IN",
  });
  if (hi?.id) return hi;
  return tmdb<TmdbEpisode>(`/tv/${id}/season/${season}/episode/${episode}`, {
    language: "en-US",
  });
}

export const tmdbImage = img;
