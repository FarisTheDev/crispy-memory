/**
 * Checks for the API-contract helpers. Run: npx tsx lib/animeApi.test.ts
 *
 * Focus: `streamCandidates` ordering, which encodes the API docs contract —
 * play_url (the proxy player) is what playback must use, not the raw link.
 */
import { streamCandidates, providerForUrl, type ApiStream } from "./animeApi";

let pass = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) pass++;
  else failures.push(`✗ ${name}\n    expected: ${e}\n    actual:   ${a}`);
}

const BASE = "https://renime-api.vercel.app";

const full: ApiStream = {
  language: "Multi Audio",
  server: "Watch/DL",
  link: "https://player.example/e/abc.html",
  type: "embed",
  video_url: "https://cdn.example/stream.m3u8",
  play_url: "https://renime-api.vercel.app/toonstream/play?url=https%3A%2F%2Fplayer.example%2Fe%2Fabc.html",
};

/* video_url first: a resolved media URL beats the API proxy, which in
   practice times out and can serve an ad-laden page. */
check("video_url first, then link, then play_url", streamCandidates(full, BASE), [
  "https://cdn.example/stream.m3u8",
  "https://player.example/e/abc.html",
  full.play_url,
]);

/* The docs' example stream: resolved=false, video_url null, only play_url. */
const docsExample: ApiStream = {
  language: "Multi Audio",
  server: "Ruby",
  link: "https://player.example/e/abc.html",
  resolved: false,
  is_bypassed: false,
  type: "embed",
  video_url: null,
  play_url: "https://renime-api.vercel.app/toonstream/play?url=https%3A%2F%2Fplayer.example%2Fe%2Fabc.html",
};
check("null video_url is skipped, link then play_url", streamCandidates(docsExample, BASE), [
  "https://player.example/e/abc.html",
  docsExample.play_url,
]);

/* Legacy payload: no play_url at all. Must not crash or drop the link. */
check(
  "no play_url falls back to link",
  streamCandidates({ language: "Hindi", server: "Moly", link: "https://p.example/e/x" }, BASE),
  ["https://p.example/e/x"],
);

/* Relative play_url should be resolved against the API base. */
/* (candidate order: video_url, link, play_url) */
check(
  "relative play_url resolved against base",
  streamCandidates(
    { language: "Hindi", server: "S", link: "https://p.example/e/x", play_url: "/toonstream/play?url=x" },
    BASE,
  ),
  ["https://p.example/e/x", `${BASE}/toonstream/play?url=x`],
);

/* Trailing slash on base must not produce a double slash. */
check(
  "base trailing slash handled",
  streamCandidates(
    { language: "Hindi", server: "S", link: "https://p.example/e/x", play_url: "/toonstream/play?url=x" },
    `${BASE}/`,
  ),
  ["https://p.example/e/x", `${BASE}/toonstream/play?url=x`],
);

/* Duplicates (play_url === link) collapse. */
check(
  "duplicate urls deduplicated",
  streamCandidates(
    { language: "Hindi", server: "S", link: "https://x/e/1", play_url: "https://x/e/1" },
    BASE,
  ),
  ["https://x/e/1"],
);

/* Empty/missing everything → empty list, not [undefined]. */
check(
  "blank fields yield empty list",
  streamCandidates({ language: "", server: "", link: "" }, BASE),
  [],
);

/* video_url that is identical to link must not appear twice. */
check(
  "video_url equal to link collapses",
  streamCandidates(
    {
      language: "Hindi",
      server: "S",
      link: "https://cdn/v.mp4",
      video_url: "https://cdn/v.mp4",
    },
    BASE,
  ),
  ["https://cdn/v.mp4"],
);

/* play_url present but video_url null → play_url still leads (docs example). */
check(
  "play_url leads when no video_url",
  streamCandidates(
    {
      language: "Multi Audio",
      server: "Watch/DL",
      link: "https://player.example/e/abc.html",
      video_url: null,
      play_url: "https://api.example/toonstream/play?url=x",
    },
    BASE,
  ),
  ["https://player.example/e/abc.html", "https://api.example/toonstream/play?url=x"],
);

/* ------------------------------------------------------------------ */
/* providerForUrl — routes a source URL to the scraper that owns it     */
/* ------------------------------------------------------------------ */

check("watchanimeworld -> provider", providerForUrl("https://watchanimeworld.one/episode/x-1x1/"), "watchanimeworld");
check("animesalt -> animesalt", providerForUrl("https://animesalt.cx/anime/x/"), "animesalt");
check("animesalt subdomain -> animesalt", providerForUrl("https://www.animesalt.cx/episode/y/"), "animesalt");
check("unknown host -> undefined", providerForUrl("https://example.com/series/z/"), undefined);
check("case insensitive", providerForUrl("https://WATCHANIMEWORLD.ONE/series/a/"), "watchanimeworld");
check("empty -> undefined", providerForUrl(""), undefined);

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`all ${pass} checks passed`);
