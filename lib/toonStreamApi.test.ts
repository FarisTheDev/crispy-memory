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
  episodeSlug,
  hostLabel,
  isBlockedServer,
  matchScore,
  movieStreamsFromIframes,
  normalizeTitle,
  parseEpisodeUrl,
  pickBestMatch,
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

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`all ${pass} checks passed`);
