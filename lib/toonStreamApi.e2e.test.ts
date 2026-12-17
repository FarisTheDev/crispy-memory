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
  resolveEpisodeStream,
  searchToon,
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
    image: "https://image.tmdb.org/t/p/w500/vauCEnR7CiyBDzRCeElKkCaXIYu.jpg",
    description: "Twelve years earlier, the fearsome Nine-Tailed Fox attacked…",
    duration: "24",
    year: "2002",
    episodes: [
      { url: "/episode/naruto-1x1/", image: "https://image.tmdb.org/t/p/w500/e1.jpg" },
      { url: "/episode/naruto-1x2/", image: "https://image.tmdb.org/t/p/w500/e2.jpg" },
      { url: "/episode/naruto-1x3/", image: "https://image.tmdb.org/t/p/w500/e3.jpg" },
    ],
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

const realFetch = globalThis.fetch;
const callCounts = new Map<string, number>();

function route(url: URL): Response {
  const path = url.pathname;
  callCounts.set(path, (callCounts.get(path) ?? 0) + 1);

  if (path.startsWith("/search/")) {
    const query = decodeURIComponent(path.slice("/search/".length)).toLowerCase();
    if (query === "naruto") return json(searchNaruto);
    if (query === "the last: naruto the movie") return json(searchLastNaruto);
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
  if (path === "/episode/transportfail-1x1") throw new Error("socket hang up");
  if (path.startsWith("/episode/")) return json({ error: "episode not found" }, 404);
  if (path === "/series/naruto") return json(seriesNaruto);
  if (path === "/movies/the-last-naruto-the-movie") return json(movieLastNaruto);
  if (path === "/api/embed") {
    /* The resolver 302s to the final player. */
    return new Response(null, {
      status: 302,
      headers: { location: RESOLVED_EMBED },
    });
  }
  return json({ error: `unstubbed ${path}` }, 404);
}

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const raw =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : (input as Request).url;
  return route(new URL(raw));
}) as typeof fetch;

async function main() {
  /* ---- TV: search → match → episode → embed resolution ---- */
  const tv = await resolveEpisodeStream({ title: "Naruto", season: 1, episode: 1, mediaType: "tv" });
  check("tv resolves", tv.ok, true);
  if (tv.ok) {
    check("exact series slug wins", tv.seriesSlug, "naruto");
    check("one auto stream", tv.streams.length, 1);
    const s = tv.streams[0];
    check("server label", s.server, "ToonStream");
    check("language", s.language, "Multi");
    check(
      "link is the episode page",
      s.link,
      `${SITE}/episode/naruto-1x1/`,
    );
    check(
      "play_url is the API resolver",
      s.play_url,
      apiEmbedUrl(`${SITE}/episode/naruto-1x1/`),
    );
    check("embedUrl is the resolved player", s.embedUrl, RESOLVED_EMBED);
    check("pre-resolution verified the chain", s.verified, true);
    check("note names the resolved host", s.note, "resolved · nuvorel");
    check("never direct media", s.direct, false);
    check("chosen is the first stream", tv.chosen?.server, "ToonStream");
    check("stage ok", tv.stage, "ok");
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
    check("seasons from the series page", grid.seasons.map((s) => s.number), [1, 2]);
    check("current season counted", grid.seasons[0].episodeCount, 3);
    check("other season uncouned", grid.seasons[1].episodeCount, 0);
    check("episode numbers parsed", grid.episodes.map((e) => e.number), [1, 2, 3]);
    check("stills attached", grid.episodes[0].still, "https://image.tmdb.org/t/p/w500/e1.jpg");
    check("titles synthesised", grid.episodes[0].title, "Episode 1");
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
