/**
 * Local checks for lib/mediaExtract.ts — run with: npx tsx lib/mediaExtract.test.ts
 * No test framework needed; exits non-zero on failure.
 */
import {
  decodeEmbedText,
  unpackPacker,
  extractMediaUrls,
  stripAdsFromPlaylist,
  rewritePlaylistUrls,
  cleanPlaylistForPlayback,
  isPlaylistUri,
  looksLikeHls,
} from "./mediaExtract";

let pass = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    pass++;
  } else {
    failures.push(`✗ ${name}\n    expected: ${e}\n    actual:   ${a}`);
  }
}

function assert(name: string, cond: boolean, detail = "") {
  if (cond) pass++;
  else failures.push(`✗ ${name}${detail ? `\n    ${detail}` : ""}`);
}

/* ------------------------------------------------------------------ */
/* A real packer ENCODER, so round-trip proves the decoder is correct  */
/* ------------------------------------------------------------------ */

function baseEncode(n: number, radix: number): string {
  const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (n === 0) return "0";
  let out = "";
  let v = n;
  while (v > 0) {
    out = chars[v % radix] + out;
    v = Math.floor(v / radix);
  }
  return out;
}

function pack(source: string, radix = 36): string {
  /* Collect distinct words, in first-seen order — this is what packer does.
     Packer splits on word boundaries and only replaces exact whole words, so
     the encoder must preserve the separators exactly. */
  const parts = source.split(/(\b)/);
  const words: string[] = [];
  const index = new Map<string, number>();
  for (const p of parts) {
    if (!/\w/.test(p)) continue;
    if (!index.has(p)) {
      index.set(p, words.length);
      words.push(p);
    }
  }
  const encoded = parts
    .map((p) => (/\w/.test(p) && index.has(p) ? baseEncode(index.get(p)!, radix) : p))
    .join("");
  return `eval(function(p,a,c,k,e,d){e=function(c){return c};if(!''.replace(/^/,String)){while(c--){d[c]=k[c]||c}k=[function(e){return d[e]}];e=function(){return'\\\\w+'};c=1};while(c--){if(k[c]){p=p.replace(new RegExp('\\\\b'+e(c)+'\\\\b','g'),k[c])}}return p}('${encoded}',${radix},${words.length},'${words.join("|")}'.split('|'),0,{}))`;
}

/* ------------------------------------------------------------------ */
/* decodeEmbedText                                                     */
/* ------------------------------------------------------------------ */

check("html entities", decodeEmbedText("a&amp;b&lt;c&gt;d&quot;e"), `a&b<c>d"e`);
check("js slash escapes", decodeEmbedText("https:\\/\\/x.com\\/a.m3u8"), "https://x.com/a.m3u8");
check("unicode escapes", decodeEmbedText("a\\u002Fb\\u003Dc"), "a/b=c");
check("hex escapes", decodeEmbedText("a\\x2fb"), "a/b");
check("empty input", decodeEmbedText(""), "");

/* ------------------------------------------------------------------ */
/* unpackPacker — round trip against a real encoder                    */
/* ------------------------------------------------------------------ */

const original = `var player = new Playerjs({file:"https://cdn.example.com/hls/master.m3u8",autostart:true});`;
const packed = pack(original, 36);
const unpacked = unpackPacker(packed);
assert(
  "packer round-trip recovers source",
  unpacked !== null && unpacked.replace(/\s+/g, "") === original.replace(/\s+/g, ""),
  `got: ${unpacked}`,
);

/* Radix 62 and a tiny payload exercise the digit→char mapping edges. */
const packed62 = pack(`x="a.m3u8";`, 62);
const unpacked62 = unpackPacker(packed62);
assert("packer radix 62", unpacked62 !== null && unpacked62.includes("a.m3u8"), `got: ${unpacked62}`);

check("non-packer returns null", unpackPacker("var x = 1;"), null);
check("malformed packer returns null", unpackPacker("eval(function(p,a,c,k,e,d){})"), null);

/* ------------------------------------------------------------------ */
/* extractMediaUrls                                                    */
/* ------------------------------------------------------------------ */

const BASE = "https://embeds.example.net/e/abc123";

check(
  "absolute m3u8",
  extractMediaUrls(`<video src="https://cdn.example.com/v/master.m3u8"></video>`, BASE),
  ["https://cdn.example.com/v/master.m3u8"],
);

check(
  "escaped slashes in JS",
  extractMediaUrls(`sources:[{file:"https:\\/\\/cdn.example.com\\/x\\/index.m3u8"}]`, BASE),
  ["https://cdn.example.com/x/index.m3u8"],
);

check(
  "html-entity-escaped URL",
  extractMediaUrls(`src="https://cdn.example.com/a.m3u8?a=1&amp;b=2"`, BASE),
  ["https://cdn.example.com/a.m3u8?a=1&b=2"],
);

check(
  "protocol-relative URL",
  extractMediaUrls(`file:"//cdn.example.com/hls/play.m3u8"`, BASE),
  ["https://cdn.example.com/hls/play.m3u8"],
);

check(
  "relative path resolved against embed page",
  extractMediaUrls(`file:"/hls/stream/master.m3u8"`, BASE),
  ["https://embeds.example.net/hls/stream/master.m3u8"],
);

check(
  "HLS sorted before mp4",
  extractMediaUrls(`a="https://c.com/v.mp4";b="https://c.com/v.m3u8";`, BASE),
  ["https://c.com/v.m3u8", "https://c.com/v.mp4"],
);

check(
  "poster and thumbnails filtered out",
  extractMediaUrls(
    `poster:"https://c.com/thumb.jpg",a:"https://c.com/sprite.mp4",b:"https://c.com/main.m3u8"`,
    BASE,
  ),
  ["https://c.com/main.m3u8"],
);

check("dedupes repeats", extractMediaUrls(`"https://c.com/v.m3u8" then "https://c.com/v.m3u8"`, BASE), [
  "https://c.com/v.m3u8",
]);

check("no media present", extractMediaUrls(`<div>Only tracking pixels here</div>`, BASE), []);
check("empty document", extractMediaUrls("", BASE), []);

/* Packed payload must still yield the media URL — the real-world case. */
const packedEmbed = pack(
  `jw.setup({file:"https:\\/\\/cdn.example.com\\/packed\\/master.m3u8"});`,
  36,
);
check(
  "media URL recovered from packed payload",
  extractMediaUrls(packedEmbed, BASE),
  ["https://cdn.example.com/packed/master.m3u8"],
);

/* ------------------------------------------------------------------ */
/* stripAdsFromPlaylist                                                */
/* ------------------------------------------------------------------ */

const playlist = [
  "#EXTM3U",
  "#EXT-X-VERSION:3",
  "#EXT-X-TARGETDURATION:6",
  "#EXTINF:6.0,",
  "seg-1.ts",
  "#EXT-OATCLS-SCTE35:AAA=",
  "#EXT-X-CUE-OUT:30",
  "#EXTINF:6.0,",
  "https://ads.example.com/preroll/seg-a.ts",
  "#EXTINF:6.0,",
  "https://ads.example.com/preroll/seg-b.ts",
  "#EXT-X-CUE-IN",
  "#EXTINF:6.0,",
  "seg-2.ts",
  "https://cdn.example.com/adserver/tracking/seg.ts",
  "#EXTINF:6.0,",
  "seg-3.ts",
].join("\n");

const cleaned = stripAdsFromPlaylist(playlist);
const cleanedLines = cleaned.split("\n");

assert("cue-out payload removed", !cleanedLines.some((l) => l.includes("preroll")));
assert("ad path segment removed", !cleaned.includes("adserver"));
assert("cue markers removed", !cleaned.includes("CUE-OUT") && !cleaned.includes("CUE-IN"));
assert("scte marker removed", !cleaned.includes("OATCLS-SCTE35"));
assert("real segments survive", ["seg-1.ts", "seg-2.ts", "seg-3.ts"].every((s) => cleaned.includes(s)));
assert("header survives", cleaned.includes("#EXTM3U") && cleaned.includes("#EXT-X-TARGETDURATION:6"));
assert(
  "segment count is exactly 3",
  cleanedLines.filter((l) => l.endsWith(".ts")).length === 3,
  cleaned,
);

/* A clean playlist must pass through untouched. */
const clean = "#EXTM3U\n#EXTINF:6,\nseg.ts\n#EXT-X-ENDLIST";
check("clean playlist untouched", stripAdsFromPlaylist(clean), clean);

/* Windows line endings must not corrupt parsing. */
assert(
  "CRLF handled",
  stripAdsFromPlaylist("#EXT-X-CUE-OUT:10\r\nseg-ad.ts\r\n#EXT-X-CUE-IN\r\nseg.ts").includes("seg.ts") &&
    !stripAdsFromPlaylist("#EXT-X-CUE-OUT:10\r\nseg-ad.ts\r\n#EXT-X-CUE-IN\r\nseg.ts").includes("seg-ad.ts"),
);

/* A segment named "download.ts" contains "ad" but must NOT be stripped —
   this is the false-positive guard that keeps streams playable. */
assert(
  "does not strip words merely containing 'ad'",
  stripAdsFromPlaylist("#EXTM3U\n#EXTINF:6,\ndownload.ts\n#EXTINF:6,\nshadow-head.ts").includes("download.ts"),
);

/* ------------------------------------------------------------------ */
/* rewritePlaylistUrls                                                 */
/* ------------------------------------------------------------------ */

const proxy = (t: string) => `/api/hls?u=${encodeURIComponent(t)}`;

const rewritten = rewritePlaylistUrls(
  [
    "#EXTM3U",
    "#EXTINF:6,",
    "seg-1.ts",
    "#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"",
    "#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"a\",URI=\"audio.m3u8\"",
    "#EXTINF:6,",
    "https://other.example.com/seg-2.ts",
  ].join("\n"),
  "https://cdn.example.com/v/",
  proxy,
);

assert("relative segment proxied", rewritten.includes(proxy("https://cdn.example.com/v/seg-1.ts")));
assert("absolute segment proxied", rewritten.includes(proxy("https://other.example.com/seg-2.ts")));
assert("key URI proxied", rewritten.includes(proxy("https://cdn.example.com/v/key.bin")));
assert("media URI proxied", rewritten.includes(proxy("https://cdn.example.com/v/audio.m3u8")));
assert("tags preserved", rewritten.includes("#EXT-X-KEY:METHOD=AES-128"));

/* ------------------------------------------------------------------ */
/* cleanPlaylistForPlayback — segments must NOT be proxied              */
/* ------------------------------------------------------------------ */

const regression = cleanPlaylistForPlayback(
  [
    "#EXTM3U",
    "#EXT-X-CUE-OUT:20",
    "https://ads.example.com/preroll/x.ts",
    "#EXT-X-CUE-IN",
    "#EXTINF:6,",
    "seg-1.ts",
    "#EXT-X-STREAM-INF:BANDWIDTH=1000",
    "v2/index.m3u8",
  ].join("\n"),
  "https://cdn.example.com/v1/",
  proxy,
);

assert("segment stays on the CDN", regression.includes("https://cdn.example.com/v1/seg-1.ts"));
assert("segment is not proxied", !regression.includes(proxy("https://cdn.example.com/v1/seg-1.ts")));
assert("nested playlist is proxied", regression.includes(proxy("https://cdn.example.com/v1/v2/index.m3u8")));
assert("ads still stripped", !regression.includes("ads.example.com") && !regression.includes("CUE-OUT"));

assert("isPlaylistUri .m3u8", isPlaylistUri("https://a.com/x/index.m3u8"));
assert("isPlaylistUri with query", isPlaylistUri("https://a.com/x/index.m3u8?t=1"));
assert("isPlaylistUri rejects seg", !isPlaylistUri("https://a.com/x/seg-1.ts"));
assert("isPlaylistUri rejects mp4", !isPlaylistUri("https://a.com/x/v.mp4"));

/* ------------------------------------------------------------------ */
/* looksLikeHls                                                        */
/* ------------------------------------------------------------------ */

assert("detects HLS", looksLikeHls("#EXTM3U\n#EXTINF:6,\nseg.ts"));
assert("detects HLS with BOM", looksLikeHls("\uFEFF#EXTM3U\n"));
assert("rejects HTML", !looksLikeHls("<html><body>no</body></html>"));
assert("rejects JSON", !looksLikeHls('{"a":1}'));
assert("rejects empty", !looksLikeHls(""));

/* ------------------------------------------------------------------ */

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`all ${pass} checks passed`);
