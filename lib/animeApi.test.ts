/**
 * Checks for the API-contract helpers. Run: npx tsx lib/animeApi.test.ts
 *
 * Focus: `streamCandidates` ordering, which encodes the API docs contract —
 * play_url (the proxy player) is what playback must use, not the raw link.
 */
import { streamCandidates, type ApiStream } from "./animeApi";

let pass = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) pass++;
  else failures.push(`✗ ${name}\n    expected: ${e}\n    actual:   ${a}`);
}

const BASE = "https://apianime-nine.vercel.app";

const full: ApiStream = {
  language: "Multi Audio",
  server: "Watch/DL",
  link: "https://player.example/e/abc.html",
  type: "embed",
  video_url: "https://cdn.example/stream.m3u8",
  play_url: "https://apianime-nine.vercel.app/toonstream/play?url=https%3A%2F%2Fplayer.example%2Fe%2Fabc.html",
};

check("play_url first, then video_url, then link", streamCandidates(full, BASE), [
  full.play_url,
  "https://cdn.example/stream.m3u8",
  "https://player.example/e/abc.html",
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
  play_url: "https://apianime-nine.vercel.app/toonstream/play?url=https%3A%2F%2Fplayer.example%2Fe%2Fabc.html",
};
check("null video_url is skipped", streamCandidates(docsExample, BASE), [
  docsExample.play_url,
  "https://player.example/e/abc.html",
]);

/* Legacy payload: no play_url at all. Must not crash or drop the link. */
check(
  "no play_url falls back to link",
  streamCandidates({ language: "Hindi", server: "Moly", link: "https://p.example/e/x" }, BASE),
  ["https://p.example/e/x"],
);

/* Relative play_url should be resolved against the API base. */
check(
  "relative play_url resolved against base",
  streamCandidates(
    { language: "Hindi", server: "S", link: "https://p.example/e/x", play_url: "/toonstream/play?url=x" },
    BASE,
  ),
  [`${BASE}/toonstream/play?url=x`, "https://p.example/e/x"],
);

/* Trailing slash on base must not produce a double slash. */
check(
  "base trailing slash handled",
  streamCandidates(
    { language: "Hindi", server: "S", link: "https://p.example/e/x", play_url: "/toonstream/play?url=x" },
    `${BASE}/`,
  ),
  [`${BASE}/toonstream/play?url=x`, "https://p.example/e/x"],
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

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`all ${pass} checks passed`);
