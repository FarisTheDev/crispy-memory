import {
  getAnimeDetail,
  getSeasonEpisodes,
  tmdbConfigured,
  type TmdbEpisode,
  type TmdbSeason,
} from "@/lib/tmdb";
import { getToonSeasonGrid } from "@/lib/toonStreamApi";

/**
 * The episode grid for the watch page.
 *
 * Order of truth:
 *   1. TMDb season data (names, stills, air dates) when a key is configured
 *   2. the ToonStream API's own season/episode grid — same source as the
 *      stream, so the numbers always line up with what will play
 *   3. a synthesised grid from the known episode count, so the player is
 *      never blocked by a missing metadata key
 */
export interface GridEpisode {
  number: number;
  title: string;
  still: string | null;
  overview: string | null;
  airDate: string | null;
  source: "tmdb" | "api" | "synth";
}

export interface GridSeason {
  number: number;
  name: string;
  episodeCount: number;
}

export interface EpisodeGrid {
  episodes: GridEpisode[];
  seasons: GridSeason[];
  source: string;
}

function synthCount(known: number | null | undefined, season: number): number {
  if (known && known > 0) return known;
  return season === 1 ? 24 : 12;
}

export async function buildEpisodeGrid(opts: {
  tmdbId?: number;
  mediaType?: "tv" | "movie";
  title: string;
  season: number;
  episodeCount?: number | null;
  seasons?: TmdbSeason[] | null;
}): Promise<EpisodeGrid> {
  const { title, season } = opts;
  const mediaType = opts.mediaType ?? "tv";
  const fallbackCount = synthCount(opts.episodeCount, season);

  /* 1 — TMDb */
  if (tmdbConfigured() && opts.tmdbId && mediaType === "tv") {
    try {
      const detail = await getAnimeDetail(opts.tmdbId, mediaType);
      const eps = await getSeasonEpisodes(opts.tmdbId, season, mediaType);
      if (eps.length) {
        return {
          source: "tmdb",
          seasons: (detail?.seasons ?? opts.seasons ?? []).map((s) => ({
            number: s.season_number,
            name: s.name || `Season ${s.season_number}`,
            episodeCount: s.episode_count,
          })),
          episodes: eps.map((e: TmdbEpisode) => ({
            number: e.episode_number,
            title: e.name || `Episode ${e.episode_number}`,
            still: e.still_path
              ? `https://image.tmdb.org/t/p/w500${e.still_path}`
              : null,
            overview: e.overview || null,
            airDate: e.air_date || null,
            source: "tmdb" as const,
          })),
        };
      }
    } catch {
      /* fall through to the stream source */
    }
  }

  /* 2 — ToonStream API grid (the same source the player streams from) */
  try {
    const grid = await getToonSeasonGrid(title, season);
    if (grid && grid.episodes.length) {
      return {
        source: `toon:${grid.path}`,
        seasons: grid.seasons.length
          ? grid.seasons
          : [{ number: season, name: `Season ${season}`, episodeCount: grid.episodes.length }],
        episodes: grid.episodes.map((e) => ({
          number: e.number,
          title: e.title,
          still: e.still,
          overview: null,
          airDate: null,
          source: "api" as const,
        })),
      };
    }
  } catch {
    /* fall through to the synthesised grid */
  }

  /* 3 — synthesised grid: the player always has numbers to click */
  const seasons: GridSeason[] = opts.seasons?.length
    ? opts.seasons.map((s) => ({
        number: s.season_number,
        name: s.name || `Season ${s.season_number}`,
        episodeCount: s.episode_count,
      }))
    : [{ number: season, name: `Season ${season}`, episodeCount: fallbackCount }];

  return {
    source: "synth",
    seasons,
    episodes: Array.from({ length: fallbackCount }, (_, i) => ({
      number: i + 1,
      title: `Episode ${i + 1}`,
      still: null,
      overview: null,
      airDate: null,
      source: "synth" as const,
    })),
  };
}
