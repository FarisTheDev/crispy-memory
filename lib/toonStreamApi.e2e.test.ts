/**
 * Offline integration test for the ToonStream pipeline.
 * Run: npx tsx lib/toonStreamApi.e2e.test.ts
 *
 * The sandbox cannot reach the deployed API, so global fetch is stubbed with
 * the real response shapes captured from https://toonstreamapi-six.vercel.app
 * (search → title match → episode/movie → embed resolver → stream shaping).
 * This exercises resolveEpisodeStream()/getToonSeasonGrid() end to end.
 */
import {
  apiEmbedUrl,
  getToonSeasonGrid,
  matchScore,
  resolveEpisodeStream,
  searchToon,
  searchToonSmart,
} from "./toonStreamApi";

let pass = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) pass++;
  else failures.push(`✗ ${name}\n    expected: ${e}\n    actual:   ${a}`);
}

const API = "https://toonstreamapi-six.vercel.app";
const SITE = "https://tooniboy.xyz";
const RESOLVED_EMBED = "https://nuvorel.top/e/1ar22v23frcs.html";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const searchNaruto = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "naruto",
    currentPage: 1,
    totalPages: 1,
    hasResults: true,
    results: [
      {
        id: "naruto-shippuden-hindi-dub",
        title: "Naruto Shippūden",
        image: "https://image.tmdb.org/t/p/w500/a.jpg",
        rating: "8.553",
        url: "/series/naruto-shippuden-hindi-dub",
        contentType: "series",
      },
      {
        id: "naruto",
        title: "Naruto",
        image: "https://image.tmdb.org/t/p/w500/b.jpg",
        rating: "8.3",
        url: "/series/naruto",
        contentType: "series",
      },
      {
        id: "naruto-the-movie-ninja-clash-in-the-land-of-snow",
        title: "Naruto the Movie: Ninja Clash in the Land of Snow",
        url: "/movies/naruto-the-movie-ninja-clash-in-the-land-of-snow",
        contentType: "movie",
      },
    ],
    pagination: { hasNextPage: false },
  },
};

const searchLastNaruto = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "the last naruto the movie",
    results: [
      {
        id: "the-last-naruto-the-movie",
        title: "The Last: Naruto the Movie",
        image: "https://image.tmdb.org/t/p/w500/c.jpg",
        rating: "7.745",
        url: "/movies/the-last-naruto-the-movie",
        contentType: "movie",
      },
      {
        id: "naruto",
        title: "Naruto",
        url: "/series/naruto",
        contentType: "series",
      },
    ],
    pagination: { hasNextPage: false },
  },
};

const searchOldStyle = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "oldstyle",
    results: [
      {
        id: "oldstyle",
        title: "OldStyle",
        url: "/series/oldstyle",
        contentType: "series",
      },
    ],
    pagination: { hasNextPage: false },
  },
};

/* The provider's search answers some queries with unrelated results —
   exactly what it returned live for "Naruto Shippuden". */
const searchJunkShippuden = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "Naruto Shippuden",
    results: [
      {
        id: "studio-apartment-good-lighting-angel-included",
        title: "Studio Apartment, Good Lighting, Angel Included",
        url: "/series/studio-apartment-good-lighting-angel-included",
        contentType: "series",
      },
      {
        id: "toilet-bound-hanako-kun",
        title: "Toilet-Bound Hanako-kun",
        url: "/series/toilet-bound-hanako-kun",
        contentType: "series",
      },
      {
        id: "lego-one-piece",
        title: "LEGO ONE PIECE",
        url: "/series/lego-one-piece",
        contentType: "series",
      },
    ],
    pagination: { hasNextPage: false },
  },
};

const searchBoruto = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "boruto",
    results: [
      {
        id: "boruto-naruto-next-generations",
        title: "Boruto: Naruto Next Generations",
        url: "/series/boruto-naruto-next-generations",
        contentType: "series",
      },
    ],
    pagination: { hasNextPage: false },
  },
};

/* Live-shaped Shippūden episode: series slug (naruto-shippuden-hindi-dub)
   differs from the episode permalink prefix (naruto-shippuden), dup server
   names, and blocked hosts in the list. */
const episodeShippuden1x1 = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/naruto-shippuden-1x1/`,
    episodeSlug: "naruto-shippuden-1x1",
    pageType: "episode",
    title: "Naruto Shippūden 1x1",
    languages: ["English", "Hindi"],
    image: "https://image.tmdb.org/t/p/w500/x.jpg",
    description: "After 2 and a half years Naruto finally returns to his village…",
    duration: "23",
    navigation: { seriesPage: "/series/naruto-shippuden-hindi-dub" },
    seasons: [
      { seasonNumber: 1, name: "Season 1" },
      { seasonNumber: 2, name: "Season 2" },
    ],
    episodes: [
      {
        seasonNumber: 1,
        episodeNumber: "1x1",
        title: "S 1 | E 1",
        url: "/episode/naruto-shippuden-1x1/",
        image: "https://image.tmdb.org/t/p/w500/s1.jpg",
      },
      {
        seasonNumber: 1,
        episodeNumber: "1x2",
        title: "S 1 | E 2",
        url: "/episode/naruto-shippuden-1x2/",
        image: "https://image.tmdb.org/t/p/w500/s2.jpg",
      },
    ],
    servers: [
      {
        serverNumber: 0,
        displayNumber: 1,
        name: "Ruby",
        isActive: true,
        originalSrc: "https://rubystm.com/e/qpac1vj5y0hz.html",
        src: "https://rubystm.com/e/qpac1vj5y0hz.html",
      },
      {
        serverNumber: 1,
        displayNumber: 2,
        name: "Ruby",
        isActive: false,
        originalSrc: "https://rubystm.com/e/xoqjn1xk4pkj.html",
        src: "https://rubystm.com/e/xoqjn1xk4pkj.html",
      },
      {
        serverNumber: 2,
        displayNumber: 3,
        name: "Watch/DL",
        isActive: false,
        originalSrc: "https://filesforever.link/embed/usgfvy0",
        src: "https://filesforever.link/embed/usgfvy0",
      },
      {
        serverNumber: 7,
        displayNumber: 8,
        name: "Short",
        isActive: false,
        originalSrc: "https://abyssplayer.com/czoaptlRH",
        src: "https://abyssplayer.com/czoaptlRH",
      },
      {
        serverNumber: 6,
        displayNumber: 7,
        name: "Moly",
        isActive: false,
        originalSrc: "https://vidmoly.net/embed-mx61vk7ffuby.html",
        src: "https://vidmoly.net/embed-mx61vk7ffuby.html",
      },
    ],
  },
};

const episodeBoruto1x1 = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/boruto-naruto-next-generations-1x1/`,
    episodeSlug: "boruto-naruto-next-generations-1x1",
    title: "Boruto: Naruto Next Generations 1x1",
    languages: ["English"],
    description: "A new generation begins.",
    duration: "24",
    seasons: [{ seasonNumber: 1, name: "Season 1" }],
    episodes: [
      {
        seasonNumber: 1,
        episodeNumber: "1x1",
        title: "S 1 | E 1",
        url: "/episode/boruto-naruto-next-generations-1x1/",
        image: "https://image.tmdb.org/t/p/w500/b1.jpg",
      },
    ],
    servers: [
      {
        name: "Ruby",
        isActive: true,
        originalSrc: "https://rubystm.com/e/boruto1.html",
        src: "https://rubystm.com/e/boruto1.html",
      },
    ],
  },
};

const movieDirectNight = {
  success: true,
  data: {
    baseUrl: SITE,
    movieUrl: `${SITE}/movies/direct-movie-night/`,
    moviePath: "direct-movie-night",
    movieDetails: { title: "Direct Movie Night", language: "Hindi" },
    videoOptions: {
      servers: [],
      iframes: [
        { optionId: "options-0", active: true, originalSrc: "https://vidmoly.net/embed-dmn.html" },
        { optionId: "options-1", active: false, originalSrc: "https://ravok.buzz/video/dmn1" },
      ],
    },
  },
};

const searchVerifyShow = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "verify show",
    results: [
      { id: "verify-show", title: "Verify Show", url: "/series/verify-show", contentType: "series" },
    ],
    pagination: { hasNextPage: false },
  },
};

const searchDeadList = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "dead list",
    results: [
      { id: "dead-list", title: "Dead List", url: "/series/dead-list", contentType: "series" },
    ],
    pagination: { hasNextPage: false },
  },
};

const episodeVerify1x1 = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/verify-show-1x1/`,
    episodeSlug: "verify-show-1x1",
    title: "Verify Show 1x1",
    languages: ["English"],
    description: "Verification fixture.",
    duration: "24",
    seasons: [{ seasonNumber: 1, name: "Season 1" }],
    episodes: [
      {
        seasonNumber: 1,
        episodeNumber: "1x1",
        title: "S 1 | E 1",
        url: "/episode/verify-show-1x1/",
        image: "https://image.tmdb.org/t/p/w500/v1.jpg",
      },
    ],
    servers: [
      {
        name: "Alive",
        isActive: true,
        originalSrc: "https://rubystm.com/e/alive1.html",
        src: "https://rubystm.com/e/alive1.html",
      },
      {
        name: "DeadHost",
        originalSrc: "https://dead.example/e/1",
        src: "https://dead.example/e/1",
      },
      {
        name: "Expired",
        originalSrc: "https://expired.example/e/2",
        src: "https://expired.example/e/2",
      },
      {
        name: "Blocked",
        originalSrc: "https://blocked.example/e/3",
        src: "https://blocked.example/e/3",
      },
    ],
  },
};

const episodeAllDead1x1 = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/dead-list-1x1/`,
    episodeSlug: "dead-list-1x1",
    title: "Dead List 1x1",
    languages: ["English"],
    description: "Every server fails the probe.",
    duration: "24",
    seasons: [{ seasonNumber: 1, name: "Season 1" }],
    episodes: [
      {
        seasonNumber: 1,
        episodeNumber: "1x1",
        title: "S 1 | E 1",
        url: "/episode/dead-list-1x1/",
        image: "https://image.tmdb.org/t/p/w500/d1.jpg",
      },
    ],
    servers: [
      {
        name: "Gone",
        isActive: true,
        originalSrc: "https://dead.example/e/gone",
        src: "https://dead.example/e/gone",
      },
    ],
  },
};

const emptySearch = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "",
    results: [],
    pagination: { hasNextPage: false },
  },
};

const episodeNaruto1x1 = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/naruto-1x1/`,
    episodeSlug: "naruto-1x1",
    pageType: "episode",
    title: "",
    languages: ["English", "Hindi", "Japanese"],
    image: "https://image.tmdb.org/t/p/w500/vauCEnR7CiyBDzRCeElKkCaXIYu.jpg",
    description: "Twelve years earlier, the fearsome Nine-Tailed Fox attacked…",
    duration: "24",
    year: "2002",
    seasons: [
      { seasonNumber: 1, name: "Season One" },
      { seasonNumber: 2, name: "Season Two" },
    ],
    episodes: [
      {
        seasonNumber: 1,
        episodeNumber: "1x1",
        title: "S 1 | E 1",
        url: "/episode/naruto-1x1/",
        image: "https://image.tmdb.org/t/p/w500/e1.jpg",
      },
      {
        seasonNumber: 1,
        episodeNumber: "1x2",
        title: "My Name is Konohamaru!",
        url: "/episode/naruto-1x2/",
        image: "https://image.tmdb.org/t/p/w500/e2.jpg",
      },
      {
        seasonNumber: 1,
        episodeNumber: "1x3",
        title: "S 1 | E 3",
        url: "/episode/naruto-1x3/",
        image: "https://image.tmdb.org/t/p/w500/e3.jpg",
      },
    ],
    servers: [
      {
        serverNumber: 1,
        displayNumber: 1,
        name: "Ruby",
        targetId: 1,
        isActive: true,
        originalSrc: "https://rubystm.com/e/narutormy.html",
        src: "https://rubystm.com/e/narutormy.html",
      },
      {
        serverNumber: 2,
        displayNumber: 2,
        name: "filesunny",
        targetId: 2,
        isActive: false,
        originalSrc: "https://filesunny-play.com/embed/n1",
        src: "https://filesunny-play.com/embed/n1",
      },
      {
        serverNumber: 3,
        displayNumber: 3,
        name: "Moly",
        targetId: 3,
        isActive: false,
        originalSrc: "https://vidmoly.net/embed/n1.html",
        src: "https://vidmoly.net/embed/n1.html",
      },
      {
        serverNumber: 4,
        displayNumber: 4,
        name: "Short",
        targetId: 4,
        isActive: false,
        originalSrc: "https://abyssplayer.com/n1",
        src: "https://abyssplayer.com/n1",
      },
      {
        serverNumber: 5,
        displayNumber: 5,
        name: "Play",
        targetId: 5,
        isActive: false,
        originalSrc: "https://ravok.buzz/e/n1.html",
        src: "https://ravok.buzz/e/n1.html",
      },
      {
        serverNumber: 6,
        displayNumber: 6,
        name: "vidara",
        targetId: 6,
        isActive: false,
        originalSrc: "https://vidara.to/e/n1",
        src: "https://vidara.to/e/n1",
      },
    ],
  },
};

/* A page whose servers[] is still empty — playback must fall back to the
   API's embed resolver picking the default player. */
const episodeOldStyle = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/oldstyle-1x1/`,
    episodeSlug: "oldstyle-1x1",
    pageType: "episode",
    title: "",
    image: "https://image.tmdb.org/t/p/w500/vauCEnR7CiyBDzRCeElKkCaXIYu.jpg",
    description: "Legacy episode page.",
    duration: "24",
    episodes: [{ url: "/episode/oldstyle-1x1/", image: "https://image.tmdb.org/t/p/w500/e1.jpg" }],
    servers: [],
  },
};

const seriesNaruto = {
  success: true,
  data: {
    seriesSlug: "naruto",
    rating: "8.3",
    year: "2002",
    availableSeasons: [
      { seasonNumber: 1, name: "Season 1" },
      { seasonNumber: 2, name: "Season 2" },
    ],
    seasons: [],
  },
};

const movieLastNaruto = {
  success: true,
  data: {
    baseUrl: SITE,
    movieUrl: `${SITE}/movies/the-last-naruto-the-movie/`,
    moviePath: "the-last-naruto-the-movie",
    movieDetails: {
      title: "The Last: Naruto the Movie",
      language: "Hindi-Eng, Fan Hindi",
      year: "2014",
    },
    videoOptions: {
      servers: [],
      iframes: [
        { optionId: "options-0", active: false, originalSrc: "https://abyssplayer.com/OrZbOKNWP" },
        { optionId: "options-1", active: true, originalSrc: "https://vidmoly.net/embed-huv268w6a1a7.html" },
        { optionId: "options-2", active: false, originalSrc: "https://filesforever.link/embed/xa10xe1" },
        { optionId: "options-3", active: false, originalSrc: "https://filesforever.link/embed/second" },
        { optionId: "options-4", active: false, originalSrc: "https://rubystm.com/e/ul0caermo02n.html" },
      ],
    },
  },
};

/* ---- Continuous-numbering fixture: S1 = 1x1..1x3, S2 starts at 2x4 ---- */
const searchWalkShow = {
  success: true,
  data: {
    baseUrl: SITE,
    searchQuery: "walk show",
    /* Series id ≠ title slug → two prefixes: "walk-series" (whose
       episode pages don't exist and answer with a wrapped 404 under a
       non-404 status) then "walk-show" (the real pages). */
    results: [
      { id: "walk-series", title: "Walk Show", url: "/series/walk-series", contentType: "series" },
    ],
    pagination: { hasNextPage: false },
  },
};

const walkSeasons = [
  { seasonNumber: 1, name: "Season 1" },
  { seasonNumber: 2, name: "Season 2" },
];

const episodeWalk1x1 = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/walk-show-1x1/`,
    episodeSlug: "walk-show-1x1",
    title: "Walk Show 1x1",
    languages: ["Hindi"],
    seasons: walkSeasons,
    episodes: [1, 2, 3].map((n) => ({
      seasonNumber: 1,
      episodeNumber: `1x${n}`,
      title: `S 1 | E ${n}`,
      url: `/episode/walk-show-1x${n}/`,
      image: null,
    })),
    servers: [
      { name: "Ruby", isActive: true, originalSrc: "https://rubystm.com/e/walk1.html", src: "https://rubystm.com/e/walk1.html" },
    ],
  },
};

const episodeWalk2x4 = {
  success: true,
  data: {
    baseUrl: SITE,
    episodeUrl: `${SITE}/episode/walk-show-2x4/`,
    episodeSlug: "walk-show-2x4",
    title: "Walk Show 2x4",
    languages: ["Hindi"],
    seasons: walkSeasons,
    episodes: [4, 5].map((n) => ({
      seasonNumber: 2,
      episodeNumber: `2x${n}`,
      title: `S 2 | E ${n}`,
      url: `/episode/walk-show-2x${n}/`,
      image: null,
    })),
    servers: [
      { name: "Ruby", isActive: true, originalSrc: "https://rubystm.com/e/walk2.html", src: "https://rubystm.com/e/walk2.html" },
    ],
  },
};

const realFetch = globalThis.fetch;
const callCounts = new Map<string, number>();

function route(url: URL): Response {
  const path = url.pathname;
  callCounts.set(path, (callCounts.get(path) ?? 0) + 1);

  if (path.startsWith("/search/")) {
    const query = decodeURIComponent(path.slice("/search/".length)).toLowerCase();
    if (query === "naruto") return json(searchNaruto);
    if (query === "the last: naruto the movie") return json(searchLastNaruto);
    if (query === "oldstyle") return json(searchOldStyle);
    if (query === "naruto shippuden") return json(searchJunkShippuden);
    if (query === "boruto") return json(searchBoruto);
    if (query === "verify show") return json(searchVerifyShow);
    if (query === "dead list") return json(searchDeadList);
    if (query === "walk show") return json(searchWalkShow);
    /* MegaPlay resolution tests reuse the verify-show episode page; the
       result title must match the query or the matcher rejects it. */
    if (query === "jikan show") {
      return json({ ...searchVerifyShow, data: { ...searchVerifyShow.data, searchQuery: query, results: [{ id: "verify-show", title: "Jikan Show", url: "/series/verify-show", contentType: "series" }] } });
    }
    if (query === "dead mal show") {
      return json({ ...searchVerifyShow, data: { ...searchVerifyShow.data, searchQuery: query, results: [{ id: "verify-show", title: "Dead Mal Show", url: "/series/verify-show", contentType: "series" }] } });
    }
    if (query === "netfail") throw new Error("socket hang up");
    if (query === "transportfail") {
      return json({
        success: true,
        data: {
          baseUrl: SITE,
          results: [{ id: "transportfail", title: "TransportFail", url: "/series/transportfail", contentType: "series" }],
          pagination: { hasNextPage: false },
        },
      });
    }
    if (query === "retryshow") {
      /* First hit fails with a transient 503 — toonFetch must retry. */
      if ((callCounts.get(path) ?? 0) === 1) return json({ error: "cold start" }, 503);
      return json({
        success: true,
        data: {
          baseUrl: SITE,
          results: [{ id: "retry-show", title: "RetryShow", url: "/series/retry-show", contentType: "series" }],
          pagination: { hasNextPage: false },
        },
      });
    }
    return json(emptySearch);
  }

  if (path === "/episode/naruto-1x1") return json(episodeNaruto1x1);
  if (path === "/episode/naruto-shippuden-1x1") return json(episodeShippuden1x1);
  if (path === "/episode/walk-show-1x1") return json(episodeWalk1x1);
  if (path === "/episode/walk-show-2x4") return json(episodeWalk2x4);
  /* Prefix "walk-series" has no episode pages — the upstream answers
     with its wrapped site-404 under HTTP 422 (not 404). The ladder must
     treat that as a miss and continue to "walk-show". */
  if (path === "/episode/walk-series-1x1" || path === "/episode/walk-series-2x1") {
    return json(
      { error: `HTTP 404 — https://tooniboy.xyz/episode/${path.slice("/episode/".length)}/` },
      422,
    );
  }
  if (path === "/episode/boruto-naruto-next-generations-1x1") return json(episodeBoruto1x1);
  if (path === "/episode/verify-show-1x1") return json(episodeVerify1x1);
  if (path === "/episode/dead-list-1x1") return json(episodeAllDead1x1);
  if (path === "/episode/oldstyle-1x1") return json(episodeOldStyle);
  if (path === "/episode/transportfail-1x1") throw new Error("socket hang up");
  if (path.startsWith("/episode/")) return json({ error: "episode not found" }, 404);
  if (path === "/series/naruto") return json(seriesNaruto);
  if (path === "/movies/the-last-naruto-the-movie") return json(movieLastNaruto);
  if (path === "/movies/direct-movie-night") return json(movieDirectNight);
  if (path === "/api/embed") {
    /* The resolver 302s to the final player. */
    return new Response(null, {
      status: 302,
      headers: { location: RESOLVED_EMBED },
    });
  }
  return json({ error: `unstubbed ${path}` }, 404);
}

/* Backend verification probes third-party embed URLs directly. Default to
   a reachable player page; individual hosts can be forced to fail like
   the real ones do (DNS-gone, dead-video copy, datacenter blocks). */
const API_ORIGIN = new URL(API).origin;
const embedProbeResponses = new Map<string, Response | "dns">();

function embedProbeStub(url: URL): Response {
  /* Exact-URL overrides first (megaplay.buzz shares one host across
     every mapping — a single bad id must not poison the rest). */
  const forced = embedProbeResponses.get(url.href) ?? embedProbeResponses.get(url.hostname);
  if (forced === "dns") {
    const err = new TypeError("fetch failed") as TypeError & { cause: { code: string } };
    err.cause = { code: "ENOTFOUND" };
    throw err;
  }
  if (forced) return forced.clone();
  return new Response(
    "<html><head><title>player</title></head><body><div id=\"player\"></div></body></html>",
    { status: 200, headers: { "content-type": "text/html" } },
  );
}

embedProbeResponses.set("dead.example", "dns");
embedProbeResponses.set(
  "expired.example",
  new Response(
    "<html><body><h1>Video unavailable</h1><p>This scene is no longer here. The video may have expired or been removed.</p></body></html>",
    { status: 200, headers: { "content-type": "text/html" } },
  ),
);
embedProbeResponses.set("blocked.example", new Response("Forbidden", { status: 403 }));
/* MegaPlay answers 404 for MAL ids its catalog doesn't map. */
embedProbeResponses.set(
  "https://megaplay.buzz/stream/mal/999/1/dub",
  new Response("Error Code: 404", { status: 404 }),
);

/* ---- MegaPlay's id sources: AniList (POST, primary) + Jikan (GET) ---- */
let lastAniListVars: Record<string, unknown> | null = null;

function anilistHandler(url: URL, init?: RequestInit): Response {
  try {
    lastAniListVars =
      (JSON.parse(String(init?.body ?? "{}")) as { variables?: Record<string, unknown> })
        .variables ?? null;
  } catch {
    lastAniListVars = null;
  }
  const search = String(lastAniListVars?.search ?? "");
  if (search === "Naruto Shippuden") {
    return json({
      data: {
        Page: {
          media: [
            {
              id: 30001,
              idMal: 1735,
              format: "TV",
              startDate: { year: 2007 },
              title: { romaji: "Naruto Shippuden", english: "Naruto Shippuden" },
            },
          ],
        },
      },
    });
  }
  if (search === "Walk Show") {
    return json({
      data: {
        Page: {
          media: [
            {
              id: 9001,
              idMal: 888,
              format: "TV",
              startDate: { year: 2020 },
              title: { romaji: "Walk Show", english: "Walk Show" },
            },
          ],
        },
      },
    });
  }
  if (search === "Dead Mal Show") {
    /* MAL mapping missing on MegaPlay (404) — the AniList id must win. */
    return json({
      data: {
        Page: {
          media: [
            {
              id: 4242,
              idMal: 999,
              format: "TV",
              startDate: { year: 2020 },
              title: { romaji: "Dead Mal Show", english: "Dead Mal Show" },
            },
          ],
        },
      },
    });
  }
  if (search === "Jikan Show") throw new TypeError("fetch failed"); /* → Jikan fallback */
  return json({ data: { Page: { media: [] } } });
}

function jikanHandler(url: URL): Response {
  const q = (url.searchParams.get("q") ?? "").toLowerCase();
  if (q === "jikan show") {
    return json({ data: [{ mal_id: 555, title: "Jikan Show", type: "TV", year: 2021 }] });
  }
  return json({ data: [] });
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const raw =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : (input as Request).url;
  const url = new URL(raw);
  if (url.hostname === "graphql.anilist.co") return anilistHandler(url, init);
  if (url.hostname === "api.jikan.moe") return jikanHandler(url);
  if (url.origin !== API_ORIGIN) return embedProbeStub(url);
  return route(url);
}) as typeof fetch;

async function main() {
  /* ---- TV: search → match → episode → the page's server list ---- */
  const tv = await resolveEpisodeStream({ title: "Naruto", season: 1, episode: 1, mediaType: "tv" });
  check("tv resolves", tv.ok, true);
  if (tv.ok) {
    check("exact series slug wins", tv.seriesSlug, "naruto");
    check(
      "site server names become labels",
      tv.streams.map((s) => s.server),
      ["Ruby", "filesunny", "Moly", "Play", "vidara"],
    );
    check("blocked Short server dropped", tv.streams.some((s) => s.server === "Short"), false);
    const s = tv.streams[0];
    check("default server leads", s.server, "Ruby");
    check("default note", s.note, "default server");
    check("mirror note", tv.streams[1].note, "mirror");
    check("episode languages joined", s.language, "English, Hindi, Japanese");
    check(
      "play_url is the API resolver",
      s.play_url,
      apiEmbedUrl("https://rubystm.com/e/narutormy.html"),
    );
    check("raw embed kept as link", s.link, "https://rubystm.com/e/narutormy.html");
    check("verified server list", s.verified, true);
    check("never direct media", s.direct, false);
    check("chosen is the default server", tv.chosen?.server, "Ruby");
    check("stage ok", tv.stage, "ok");
  }

  /* ---- Empty servers[] falls back to the API's default-player resolver ---- */
  const legacy = await resolveEpisodeStream({ title: "OldStyle", season: 1, episode: 1, mediaType: "tv" });
  check("legacy page resolves", legacy.ok, true);
  if (legacy.ok) {
    check("one auto stream", legacy.streams.length, 1);
    const s = legacy.streams[0];
    check("server label", s.server, "ToonStream");
    check(
      "link is the episode page",
      s.link,
      `${SITE}/episode/oldstyle-1x1/`,
    );
    check(
      "play_url is the API resolver",
      s.play_url,
      apiEmbedUrl(`${SITE}/episode/oldstyle-1x1/`),
    );
    check("embedUrl is the resolved player", s.embedUrl, RESOLVED_EMBED);
    check("pre-resolution verified the chain", s.verified, true);
    check("note names the resolved host", s.note, "resolved · nuvorel");
    check("chosen is the auto stream", legacy.chosen?.server, "ToonStream");
  }

  /* ---- Transient 503 is retried, then succeeds ---- */
  const retried = await searchToon("RetryShow");
  check("503 then success → ok", retried.ok, true);
  check("upstream called twice", callCounts.get("/search/RetryShow"), 2);
  if (retried.ok) check("retried payload mapped", retried.data.results[0]?.id, "retry-show");

  /* ---- Movie: iframe list shaped into servers ---- */
  const movie = await resolveEpisodeStream({
    title: "The Last: Naruto the Movie",
    season: 1,
    episode: 1,
    mediaType: "movie",
  });
  check("movie resolves", movie.ok, true);
  if (movie.ok) {
    check("blocked host dropped", movie.streams.some((s) => s.server === "abyssplayer"), false);
    check("four playable servers", movie.streams.length, 4);
    check("active option leads", movie.streams[0].server, "vidmoly");
    check(
      "duplicate host numbered",
      movie.streams.slice(1, 3).map((s) => s.server),
      ["filesforever", "filesforever 2"],
    );
    check(
      "language from movie details",
      movie.streams[0].language,
      "Hindi-Eng, Fan Hindi",
    );
    check(
      "movie play_url uses the resolver",
      movie.streams[0].play_url,
      apiEmbedUrl("https://vidmoly.net/embed-huv268w6a1a7.html"),
    );
    check("movie link is the raw embed", movie.streams[0].link, "https://vidmoly.net/embed-huv268w6a1a7.html");
  }

  /* ---- Junk search answer → the title-slug probe still finds the page ---- */
  const shippuden = await resolveEpisodeStream({
    title: "Naruto Shippuden",
    season: 1,
    episode: 1,
    mediaType: "tv",
    year: 2007,
  });
  check("junk-search title resolves", shippuden.ok, true);
  if (shippuden.ok) {
    check(
      "series slug from the title, not the junk results",
      shippuden.seriesSlug,
      "naruto-shippuden",
    );
    /* MegaPlay leads: AniList resolved the id and the pair probes alive. */
    check(
      "MegaPlay buttons lead the list",
      shippuden.streams.slice(0, 2).map((s) => s.server),
      ["MegaPlay Hindi", "MegaPlay Sub"],
    );
    check("MegaPlay dub is the chosen default", shippuden.chosen?.server, "MegaPlay Hindi");
    const megaDub = shippuden.streams[0];
    check(
      "MegaPlay URL follows the documented pattern",
      megaDub.play_url,
      "https://megaplay.buzz/stream/mal/1735/1/dub",
    );
    check("MegaPlay loads raw (no /api/embed proxy)", megaDub.raw, true);
    check("MegaPlay probed alive", megaDub.verified, true);
    check(
      "MegaPlay sub is a mirror button",
      shippuden.streams[1].play_url,
      "https://megaplay.buzz/stream/mal/1735/1/sub",
    );
    check(
      "watch year reached AniList as seasonYear",
      (lastAniListVars as { seasonYear?: unknown } | null)?.seasonYear,
      2007,
    );
    check(
      "toon servers still follow",
      shippuden.streams.slice(2).map((s) => s.server),
      ["Ruby", "Ruby 2", "Watch/DL", "Moly"],
    );
    check("blocked Short dropped", shippuden.streams.some((s) => s.server === "Short"), false);
    check("toon default follows MegaPlay", shippuden.streams[2].server, "Ruby");
    check("episode languages joined", shippuden.streams[2].language, "English, Hindi");
    check(
      "play_url is the API resolver",
      shippuden.streams[2].play_url,
      apiEmbedUrl("https://rubystm.com/e/qpac1vj5y0hz.html"),
    );
  }

  /* ---- MegaPlay: AniList unreachable → Jikan fallback still resolves ---- */
  const jikanShow = await resolveEpisodeStream({
    title: "Jikan Show",
    season: 1,
    episode: 1,
    mediaType: "tv",
  });
  check("jikan-fallback title resolves", jikanShow.ok, true);
  if (jikanShow.ok) {
    check(
      "MegaPlay id came from Jikan",
      jikanShow.streams[0]?.play_url,
      "https://megaplay.buzz/stream/mal/555/1/dub",
    );
    check("jikan-fallback MegaPlay leads", jikanShow.chosen?.server, "MegaPlay Hindi");
  }

  /* ---- MegaPlay: MAL mapping missing (404) → AniList id pair ---- */
  const deadMal = await resolveEpisodeStream({
    title: "Dead Mal Show",
    season: 1,
    episode: 1,
    mediaType: "tv",
  });
  check("dead-mal title resolves", deadMal.ok, true);
  if (deadMal.ok) {
    check(
      "AniList id used when MAL mapping 404s",
      deadMal.streams[0]?.play_url,
      "https://megaplay.buzz/stream/ani/4242/1/dub",
    );
  }

  /* ---- Continuous season numbering: S2E1 lives at 2x4, not 2x1 ----
     Prefix "walk-series" answers with HTTP 422 + a wrapped site-404 for
     every candidate — that must count as a miss, not abort the ladder
     (the production bug: one bad-prefix answer killed whole seasons). */
  const walk = await resolveEpisodeStream({
    title: "Walk Show",
    season: 2,
    episode: 1,
    mediaType: "tv",
  });
  check("wrapped-404 prefix doesn't kill the ladder", walk.ok, true);
  if (walk.ok) {
    check("S2E1 found at the continuous slug", walk.path, "/episode/walk-show-2x4");
    check("resolved via the second prefix", walk.seriesSlug, "walk-show");
    check(
      "MegaPlay uses the absolute episode (S1 has 3 → S2E1 is ep 4)",
      walk.streams[0]?.play_url,
      "https://megaplay.buzz/stream/mal/888/4/dub",
    );
    check("MegaPlay leads", walk.chosen?.server, "MegaPlay Hindi");
    check(
      "toon servers follow the walked slug",
      walk.streams[2]?.play_url,
      apiEmbedUrl("https://rubystm.com/e/walk2.html"),
    );
  }

  /* The season-2 grid resolves too, renumbered per-season (1, 2 — every
     grid source agrees; the site slug stays absolute underneath). */
  const walkGrid = await getToonSeasonGrid("Walk Show", 2);
  check("season-2 grid resolves", Boolean(walkGrid), true);
  if (walkGrid) {
    check("grid renumbers per season", walkGrid.episodes.map((e) => e.number), [1, 2]);
    check("grid seasons from the page tabs", walkGrid.seasons.map((s) => s.number), [1, 2]);
    check(
      "current season counted",
      walkGrid.seasons.find((s) => s.number === 2)?.episodeCount,
      2,
    );
    check("grid index titles normalised", walkGrid.episodes[0].title, "Episode 1");
  }

  /* Out-of-range episode: continuous candidate and raw form both 404 →
     the honest miss message, not a wrong season's page. */
  const walkMiss = await resolveEpisodeStream({
    title: "Walk Show",
    season: 2,
    episode: 9,
    mediaType: "tv",
  });
  check("out-of-range episode misses honestly", walkMiss.ok, false);
  if (!walkMiss.ok) {
    check("miss names the requested episode", walkMiss.message, "Episode 2×9 isn’t on ToonStream yet.");
  }

  /* ---- Neither full query nor title slug works → single-token re-search ---- */
  const boruto = await resolveEpisodeStream({
    title: "Boruto Naruto",
    season: 1,
    episode: 1,
    mediaType: "tv",
  });
  check("token re-search resolves", boruto.ok, true);
  if (boruto.ok) {
    check(
      "token match scored against the original title",
      boruto.seriesSlug,
      "boruto-naruto-next-generations",
    );
    check("seriesTitle from the search hit", boruto.seriesTitle, "Boruto: Naruto Next Generations");
  }

  /* ---- Movie found by slug probe when search finds nothing ---- */
  const directMovie = await resolveEpisodeStream({
    title: "Direct Movie Night",
    season: 1,
    episode: 1,
    mediaType: "movie",
  });
  check("movie slug probe resolves", directMovie.ok, true);
  if (directMovie.ok) {
    check("movie slug from the title", directMovie.seriesSlug, "direct-movie-night");
    check("movie servers shaped", directMovie.streams.map((s) => s.server), ["vidmoly", "ravok"]);
    check("movie page fetched exactly once (preload)", callCounts.get("/movies/direct-movie-night"), 1);
  }

  /* ---- Smart search drops junk and recovers via tokens ---- */
  const smart = await searchToonSmart("Naruto Shippuden");
  check("smart search answers", smart.ok, true);
  if (smart.ok) {
    check(
      "smart search keeps only relevant hits",
      smart.data.results.every((r) => matchScore("Naruto Shippuden", r.title) > 0.5),
      true,
    );
    check(
      "smart search recovers the show via tokens",
      smart.data.results.some((r) => r.title.includes("Shippūden")),
      true,
    );
  }

  /* ---- The grid rides the same ladder ---- */
  const shippudenGrid = await getToonSeasonGrid("Naruto Shippuden", 1);
  check("grid resolves through the slug probe", Boolean(shippudenGrid), true);
  if (shippudenGrid) {
    check("grid seasons from the probed page", shippudenGrid.seasons.map((s) => s.number), [1, 2]);
    check("grid episode numbers", shippudenGrid.episodes.map((e) => e.number), [1, 2]);
    check("grid titles normalised", shippudenGrid.episodes[0].title, "Episode 1");
  }

  /* ---- Verification: dead dropped, ambiguous kept unverified ---- */
  const verifiedList = await resolveEpisodeStream({
    title: "Verify Show",
    season: 1,
    episode: 1,
    mediaType: "tv",
  });
  check("verification resolves", verifiedList.ok, true);
  if (verifiedList.ok) {
    check(
      "dead host and dead-video page dropped",
      verifiedList.streams.map((s) => s.server),
      ["Alive", "Blocked"],
    );
    check("reachable server verified", verifiedList.streams[0].verified, true);
    check("blocked server kept but unverified", verifiedList.streams[1].verified, false);
    check("chosen is the verified server", verifiedList.chosen?.server, "Alive");
    check(
      "verified server keeps its resolver link",
      verifiedList.streams[0].play_url,
      apiEmbedUrl("https://rubystm.com/e/alive1.html"),
    );
  }

  const allDead = await resolveEpisodeStream({
    title: "Dead List",
    season: 1,
    episode: 1,
    mediaType: "tv",
  });
  check("all-dead list still resolves", allDead.ok, true);
  if (allDead.ok) {
    check(
      "nothing probes alive → keep the list, honestly unverified",
      allDead.streams.map((s) => [s.server, s.verified]),
      [["Gone", false]],
    );
    check("chosen still set", allDead.chosen?.server, "Gone");
  }

  /* ---- Misses fail with the right stage ---- */
  const miss = await resolveEpisodeStream({ title: "Naruto", season: 99, episode: 99, mediaType: "tv" });
  check("unaired episode fails", miss.ok, false);
  if (!miss.ok) {
    check("miss stage", miss.stage, "episode");
    check("miss message names the episode", miss.message.includes("99×99"), true);
  }

  const junk = await resolveEpisodeStream({ title: "Qwertyasdf Zzz", season: 1, episode: 1, mediaType: "tv" });
  check("junk title fails", junk.ok, false);
  if (!junk.ok) check("junk stage is search", junk.stage, "search");

  /* ---- Transport failures surface as API errors, not fake misses ---- */
  const netfail = await resolveEpisodeStream({ title: "NetFail", season: 1, episode: 1, mediaType: "tv" });
  check("search outage fails", netfail.ok, false);
  if (!netfail.ok) {
    check("search outage stage", netfail.stage, "search");
    check("search outage says unreachable", netfail.message.includes("unreachable"), true);
  }

  const epfail = await resolveEpisodeStream({ title: "TransportFail", season: 1, episode: 1, mediaType: "tv" });
  check("episode outage fails", epfail.ok, false);
  if (!epfail.ok) {
    check("episode outage stage", epfail.stage, "episode");
    check("episode outage says unreachable", epfail.message.includes("unreachable"), true);
    check("episode outage does not blame the catalogue", epfail.message.includes("isn’t on ToonStream"), false);
  }

  /* ---- Season grid from the same source ---- */
  const grid = await getToonSeasonGrid("Naruto", 1);
  check("grid resolves", Boolean(grid), true);
  if (grid) {
    check("seasons from the episode page", grid.seasons.map((s) => s.number), [1, 2]);
    check(
      "episode page's season names win over the series page",
      grid.seasons.map((s) => s.name),
      ["Season One", "Season Two"],
    );
    check("current season counted", grid.seasons[0].episodeCount, 3);
    check("other season uncouned", grid.seasons[1].episodeCount, 0);
    check("episode numbers from the payload", grid.episodes.map((e) => e.number), [1, 2, 3]);
    check("stills attached", grid.episodes[0].still, "https://image.tmdb.org/t/p/w500/e1.jpg");
    check("index titles normalised", grid.episodes[0].title, "Episode 1");
    check("real titles pass through", grid.episodes[1].title, "My Name is Konohamaru!");
  }
}

main()
  .then(() => {
    globalThis.fetch = realFetch;
    if (failures.length) {
      console.error(failures.join("\n"));
      console.error(`\n${failures.length} failed, ${pass} passed`);
      process.exit(1);
    }
    console.log(`all ${pass} checks passed`);
    process.exit(0);
  })
  .catch((error) => {
    globalThis.fetch = realFetch;
    console.error("integration test crashed:", error);
    process.exit(1);
  });
