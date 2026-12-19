/**
 * Checks for the ToonStream API client helpers. Run: npx tsx lib/toonStreamApi.test.ts
 *
 * Focus: title matching (exact → prefix → containment → token overlap, with
 * type filtering so we never stream the wrong show), the episode slug
 * contract (`{series}-{s}x{e}`), and movie iframe → Player stream shaping.
 */
import {
  TOON_API_BASE,
  apiEmbedUrl,
  embedLooksDead,
  episodeSlug,
  episodeStreamsFromServers,
  hostLabel,
  idsFromAniList,
  idsFromJikan,
  isBlockedServer,
  isWrappedNotFound,
  matchScore,
  megaplayStreamUrl,
  movieStreamsFromIframes,
  normalizeTitle,
  parseEpisodeUrl,
  pickAnimeHit,
  pickBestMatch,
  slugPrefixes,
  slugifyTitle,
  titleVariants,
} from "./toonStreamApi";

let pass = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) pass++;
  else failures.push(`✗ ${name}\n    expected: ${e}\n    actual:   ${a}`);
}

/* ------------------------------------------------------------------ */
/* normalizeTitle                                                      */
/* ------------------------------------------------------------------ */

check("multiplication sign tokenises", normalizeTitle("SPY×FAMILY"), "spy x family");
check("query form tokenises identically", normalizeTitle("Spy x Family"), "spy x family");
check("accents stripped", normalizeTitle("Naruto Shippūden"), "naruto shippuden");
check("punctuation collapsed", normalizeTitle("One-Punch Man!"), "one punch man");
check(
  "colon and articles survive as tokens",
  normalizeTitle("Demon Slayer: Kimetsu no Yaiba"),
  "demon slayer kimetsu no yaiba",
);

/* ------------------------------------------------------------------ */
/* titleVariants                                                       */
/* ------------------------------------------------------------------ */

check(
  "colon splits a variant",
  titleVariants("Demon Slayer: Kimetsu no Yaiba"),
  ["Demon Slayer: Kimetsu no Yaiba", "Demon Slayer"],
);
check(
  "parenthetical year strips",
  titleVariants("One Punch Man (2015)"),
  ["One Punch Man (2015)", "One Punch Man"],
);
check("too-short titles are dropped", titleVariants("Up"), []);

/* ------------------------------------------------------------------ */
/* slugifyTitle / slugPrefixes                                         */
/* ------------------------------------------------------------------ */

check("slug strips macrons and punctuation", slugifyTitle("Naruto Shippūden"), "naruto-shippuden");
check("slug from a colon title", slugifyTitle("The Last: Naruto the Movie"), "the-last-naruto-the-movie");
check("slug normalises the multiplication sign", slugifyTitle("SPY×FAMILY"), "spy-x-family");
check("empty title has no slug", slugifyTitle(""), null);
check(
  "prefixes lead with the canonical series id",
  slugPrefixes("Naruto Shippuden", "naruto-shippuden-hindi-dub"),
  ["naruto-shippuden-hindi-dub", "naruto-shippuden"],
);
check("prefixes from the title alone", slugPrefixes("Naruto Shippuden"), ["naruto-shippuden"]);
check("prefixes dedupe the id against the title", slugPrefixes("Naruto", "naruto"), ["naruto"]);
check(
  "prefixes are capped at three",
  slugPrefixes("Foo: Bar (2015)", "the-id").length,
  3,
);

/* ------------------------------------------------------------------ */
/* matchScore                                                          */
/* ------------------------------------------------------------------ */

check("identical scores 1", matchScore("naruto", "Naruto"), 1);
check(
  "candidate containing the query scores ≥0.9",
  matchScore("naruto", "Naruto Shippūden") >= 0.9,
  true,
);
check(
  "a substring candidate that drops half the query is not a match",
  matchScore("naruto shippuden", "Naruto") <= 0.5,
  true,
);
check(
  "all tokens present scores high",
  matchScore("ben 10", "Ben 10: Alien Force") >= 0.9,
  true,
);
check(
  "unrelated titles score 0",
  matchScore("spy x family", "Castlevania: Nocturne"),
  0,
);

/* ------------------------------------------------------------------ */
/* pickBestMatch                                                       */
/* ------------------------------------------------------------------ */

const narutoResults = [
  { title: "Naruto Shippūden", type: "series" },
  { title: "The Last: Naruto the Movie", type: "movie" },
  { title: "Naruto", type: "series" },
  { title: "Boruto: Naruto Next Generations", type: "series" },
];

check(
  "exact title beats prefix matches",
  pickBestMatch(narutoResults, "naruto", "series")?.title,
  "Naruto",
);
check(
  "movies are excluded when a series is wanted",
  pickBestMatch(narutoResults, "the last naruto the movie", "series"),
  null,
);
check(
  "the movie is picked for a movie request",
  pickBestMatch(narutoResults, "the last naruto the movie", "movie")?.title,
  "The Last: Naruto the Movie",
);
check(
  "junk results are rejected rather than streamed",
  pickBestMatch([{ title: "Castlevania: Nocturne", type: "series" }], "spy x family", "series"),
  null,
);
check(
  "results without a type field still match",
  pickBestMatch([{ title: "Naruto" }], "naruto", "series")?.title,
  "Naruto",
);
check("empty results yield null", pickBestMatch([], "naruto", "series"), null);

/* ------------------------------------------------------------------ */
/* Episode slug contract                                               */
/* ------------------------------------------------------------------ */

check("episode slug builds", episodeSlug("naruto", 1, 1), "naruto-1x1");
check(
  "episode slug builds for later seasons",
  episodeSlug("solo-leveling", 2, 4),
  "solo-leveling-2x4",
);
check(
  "episode url parses back",
  parseEpisodeUrl("/episode/naruto-1x17/"),
  { season: 1, episode: 17 },
);
check(
  "absolute episode url parses",
  parseEpisodeUrl("https://tooniboy.xyz/episode/solo-leveling-2x4/"),
  { season: 2, episode: 4 },
);
check("query strings are ignored", parseEpisodeUrl("/episode/naruto-1x17/?a=b"), {
  season: 1,
  episode: 17,
});
check("non-episode urls yield null", parseEpisodeUrl("/series/naruto/"), null);

/* ------------------------------------------------------------------ */
/* apiEmbedUrl / hostLabel / isBlockedServer                           */
/* ------------------------------------------------------------------ */

check(
  "embed resolver url is encoded",
  apiEmbedUrl("https://tooniboy.xyz/episode/naruto-1x1/"),
  `${TOON_API_BASE}/api/embed?url=https%3A%2F%2Ftooniboy.xyz%2Fepisode%2Fnaruto-1x1%2F`,
);
check("host label strips www and tld", hostLabel("https://www.vidmoly.net/embed-x.html"), "vidmoly");
check("host label of a bare host", hostLabel("https://rubystm.com/e/1.html"), "rubystm");
check("host label of garbage", hostLabel("not a url"), "Server");
check(
  "abyssplayer is blocked",
  isBlockedServer({ server: "abyssplayer", link: "https://abyssplayer.com/x" }),
  true,
);
check(
  "vidmoly is allowed",
  isBlockedServer({ server: "vidmoly", link: "https://vidmoly.net/embed-a.html" }),
  false,
);

/* ------------------------------------------------------------------ */
/* movieStreamsFromIframes                                             */
/* ------------------------------------------------------------------ */

const movieIframes = [
  { originalSrc: "https://abyssplayer.com/OrZbOKNWP", active: false },
  { originalSrc: "https://vidmoly.net/embed-huv268w6a1a7.html", active: true },
  { originalSrc: "https://filesforever.link/embed/xa10xe1", active: false },
  { originalSrc: "https://filesforever.link/embed/second", active: false },
  { originalSrc: "https://rubystm.com/e/ul0caermo02n.html", active: false },
  { active: false }, // no src — skipped
];

const streams = movieStreamsFromIframes(movieIframes, "Hindi-Eng, Fan Hindi");

check("blocked host dropped", streams.some((s) => s.server.includes("abyssplayer")), false);
check("missing originalSrc skipped", streams.length, 4);
check("active option leads", streams[0]?.server, "vidmoly");
check("active note", streams[0]?.note, "default server");
check("mirror note", streams[1]?.note, "mirror");
check("language passthrough", streams[0]?.language, "Hindi-Eng, Fan Hindi");
check(
  "duplicate hosts get numbered labels",
  streams.slice(1, 3).map((s) => s.server),
  ["filesforever", "filesforever 2"],
);
check(
  "play_url points at the API resolver",
  streams[0]?.play_url,
  apiEmbedUrl("https://vidmoly.net/embed-huv268w6a1a7.html"),
);
check("never direct media", streams[0]?.direct, false);
check("playableUrl stays null", streams[0]?.playableUrl, null);
check("flagged verified", streams[0]?.verified, true);
check("hls flag false", streams[0]?.hls, false);
check("raw embed kept as link", streams[0]?.link, "https://vidmoly.net/embed-huv268w6a1a7.html");
check("empty iframe list maps to no streams", movieStreamsFromIframes([], "Multi"), []);

/* ------------------------------------------------------------------ */
/* embedLooksDead                                                      */
/* ------------------------------------------------------------------ */

check(
  "invalid-link copy is detected",
  embedLooksDead("<html><body><p>This video link is invalid. Please check the link.</p></body></html>"),
  true,
);
check(
  "removed-scene copy is detected",
  embedLooksDead("<h1>Video unavailable</h1><p>This scene is no longer here.</p>"),
  true,
);
check(
  "markers inside scripts don't trip it",
  embedLooksDead("<script>var msg = \"video unavailable\";</script><div id=\"player\"></div>"),
  false,
);
check(
  "healthy player page passes",
  embedLooksDead("<html><head><title>player</title></head><body><div id=\"player\"></div></body></html>"),
  false,
);

/* ------------------------------------------------------------------ */
/* episodeStreamsFromServers                                           */
/* ------------------------------------------------------------------ */

const episodeServers = [
  {
    serverNumber: 1,
    displayNumber: 1,
    name: "Ruby",
    isActive: true,
    originalSrc: "https://rubystm.com/e/narutormy.html",
    src: "https://rubystm.com/e/narutormy.html",
  },
  {
    serverNumber: 2,
    name: "filesunny",
    isActive: false,
    originalSrc: "https://filesunny-play.com/embed/n1",
  },
  { serverNumber: 3, name: "Moly", isActive: false, src: "https://vidmoly.net/embed/n1.html" },
  { serverNumber: 4, name: "Short", isActive: false, originalSrc: "https://abyssplayer.com/n1" },
  { serverNumber: 5, name: "Play", isActive: false, originalSrc: "https://ravok.buzz/e/n1.html" },
  { serverNumber: 6, name: "vidara", isActive: false, originalSrc: "https://vidara.to/e/n1" },
];

const epStreams = episodeStreamsFromServers(episodeServers, "English, Hindi, Japanese");

check(
  "site server names become labels",
  epStreams.map((s) => s.server),
  ["Ruby", "filesunny", "Moly", "Play", "vidara"],
);
check("blocked Short server dropped", epStreams.some((s) => s.server === "Short"), false);
check("default (active) server leads", epStreams[0]?.server, "Ruby");
check("default note", epStreams[0]?.note, "default server");
check("mirror note", epStreams[1]?.note, "mirror");
check("episode languages joined", epStreams[0]?.language, "English, Hindi, Japanese");
check(
  "episode play_url uses the resolver",
  epStreams[0]?.play_url,
  apiEmbedUrl("https://rubystm.com/e/narutormy.html"),
);
check("raw embed kept as link", epStreams[0]?.link, "https://rubystm.com/e/narutormy.html");
check("src-only entries still map", epStreams[2]?.link, "https://vidmoly.net/embed/n1.html");
check("duplicate site names numbered", episodeStreamsFromServers(
  [
    { name: "Moly", originalSrc: "https://vidmoly.net/a.html" },
    { name: "Moly", originalSrc: "https://vidmoly.net/b.html" },
  ],
  "Multi",
).map((s) => s.server), ["Moly", "Moly 2"]);
check("empty server list maps to no streams", episodeStreamsFromServers([], "Multi"), []);

/* ------------------------------------------------------------------ */
/* MegaPlay URL building + AniList/Jikan id parsing                    */
/* ------------------------------------------------------------------ */

check(
  "mal dub URL follows the documented pattern",
  megaplayStreamUrl("mal", 1735, 12, "dub"),
  "https://megaplay.buzz/stream/mal/1735/12/dub",
);
check(
  "sub variant",
  megaplayStreamUrl("mal", "21", 1, "sub"),
  "https://megaplay.buzz/stream/mal/21/1/sub",
);
check(
  "ani fallback pattern",
  megaplayStreamUrl("ani", 4242, 3, "dub"),
  "https://megaplay.buzz/stream/ani/4242/3/dub",
);

check(
  "AniList Page.media → id hits",
  idsFromAniList({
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
          {
            id: 5002,
            idMal: null,
            format: "MOVIE",
            startDate: { year: 2014 },
            title: { romaji: "Gekijouban Naruto", english: "The Last: Naruto the Movie" },
          },
        ],
      },
    },
  }),
  [
    { malId: 1735, aniId: 30001, title: "Naruto Shippuden", type: "series", year: 2007 },
    { malId: undefined, aniId: 5002, title: "The Last: Naruto the Movie", type: "movie", year: 2014 },
    { malId: undefined, aniId: 5002, title: "Gekijouban Naruto", type: "movie", year: 2014 },
  ],
);
check("AniList empty page → no hits", idsFromAniList({ data: { Page: { media: [] } } }), []);
check("AniList garbage → no hits", idsFromAniList(null), []);

check(
  "Jikan data[] → id hits (Movie typed, aired-year fallback)",
  idsFromJikan({
    data: [
      { mal_id: 1735, title: "Naruto Shippuden", type: "TV", year: 2007 },
      { mal_id: 13, title: "One Piece Movie", type: "Movie", year: null, aired: { prop: { from: { year: 2000 } } } },
    ],
  }),
  [
    { malId: 1735, aniId: undefined, title: "Naruto Shippuden", type: "series", year: 2007 },
    { malId: 13, aniId: undefined, title: "One Piece Movie", type: "movie", year: 2000 },
  ],
);
check("Jikan empty → no hits", idsFromJikan({ data: [] }), []);

check(
  "year pins the season entry (Shippuden 2007 over Shippuden 2017)",
  pickAnimeHit(
    [
      { malId: 990, title: "Naruto Shippuden", type: "series", year: 2017 },
      { malId: 1735, title: "Naruto Shippuden", type: "series", year: 2007 },
    ],
    "Naruto Shippuden",
    "series",
    2007,
  )?.malId,
  1735,
);
check(
  "no year match falls back to the best title hit",
  pickAnimeHit(
    [{ malId: 990, title: "Naruto Shippuden", type: "series", year: 2017 }],
    "Naruto Shippuden",
    "series",
    2007,
  )?.malId,
  990,
);
check(
  "junk titles never resolve an id",
  pickAnimeHit([{ malId: 5, title: "Ruby", type: "series", year: 2020 }], "Verify Show", "series"),
  null,
);

/* Wrapped site-404 answers are misses; outages are not. */
check("plain 404 is a miss", isWrappedNotFound({ status: 404, message: "x" }), true);
check("422 is a miss", isWrappedNotFound({ status: 422, message: "ToonStream API answered 422." }), true);
check(
  "wrapped 404 under any status is a miss",
  isWrappedNotFound({ status: 500, message: "HTTP 404 — https://tooniboy.xyz/episode/a-1x1/" }),
  true,
);
check(
  "wrapped 404 under a 200 body is a miss",
  isWrappedNotFound({ status: 200, message: "HTTP 404 — https://tooniboy.xyz/episode/a-1x1/" }),
  true,
);
check(
  "transport failure is not a miss",
  isWrappedNotFound({ status: 0, message: "ToonStream API is unreachable at x (timeout)" }),
  false,
);
check(
  "plain server error is not a miss",
  isWrappedNotFound({ status: 500, message: "ToonStream API answered 500." }),
  false,
);

/* ------------------------------------------------------------------ */

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`all ${pass} checks passed`);
