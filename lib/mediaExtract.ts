/**
 * Embed markup analysis — pure functions, no I/O.
 *
 * Embed hosts (VidMoly / VidHide / FileMoon / StreamWish family) ship their
 * player as obfuscated JavaScript. The media URL is very often recoverable
 * from the HTML without running that JavaScript, which lets us:
 *
 *   1. verify a server *actually* serves video (not just that its page loads)
 *   2. play it through our own player instead of their ad-serving iframe
 *
 * Everything here is deterministic and unit-tested; no network calls.
 */

/* ------------------------------------------------------------------ */
/* Escaping                                                            */
/* ------------------------------------------------------------------ */

/** Undo the HTML-entity and JS-string escaping common in embed markup. */
export function decodeEmbedText(input: string): string {
  if (!input) return "";
  let s = input;

  /* HTML entities */
  s = s
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x2f;|&#47;/gi, "/")
    .replace(/&#x3d;|&#61;/gi, "=")
    .replace(/&#x3f;|&#63;/gi, "?")
    .replace(/&nbsp;/gi, " ");

  /* JS string escapes: \/ \u002F \x2F and friends */
  s = s
    .replace(/\\\//g, "/")
    .replace(/\\u002f/gi, "/")
    .replace(/\\u003d/gi, "=")
    .replace(/\\u0026/gi, "&")
    .replace(/\\u003f/gi, "?")
    .replace(/\\x2f/gi, "/")
    .replace(/\\x3d/gi, "=")
    .replace(/\\x26/gi, "&")
    .replace(/\\x3f/gi, "?");

  return s;
}

/* ------------------------------------------------------------------ */
/* Dean Edwards "packer" unpacker                                      */
/* ------------------------------------------------------------------ */

/**
 * Packer encodes its payload in base-N with a dictionary of tokens:
 *
 *   eval(function(p,a,c,k,e,d){...}('payload','62','123','a|b|c'.split('|'),0,{}))
 *
 * We re-implement the decoder rather than evaluating it — running untrusted
 * `eval` on a server is exactly the kind of hole we are trying to close.
 * Returns the decoded source, or null if the block is not a packer block.
 */
export function unpackPacker(block: string): string | null {
  const header =
    /function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[dr]\s*\)/;
  if (!header.test(block)) return null;

  /* The three literals are: payload, radix (a), dictionary. `c` (count) is
     not needed for decoding, but matches to keep the regex anchored. */
  const args =
    /\(\s*'((?:\\.|[^'\\])*)'\s*,\s*(\d+)\s*,\s*\d+\s*,\s*'((?:\\.|[^'\\])*)'\s*\.split\s*\(\s*'\|'\s*\)/;
  const m = block.match(args);
  if (!m) return null;

  const payloadRaw = m[1];
  const radix = Number(m[2]);
  const dict = m[3].split("|");
  if (!Number.isFinite(radix) || radix < 2 || radix > 62) return null;

  /* Unescape the payload the same way the packer's own decoder does. */
  const payload = payloadRaw.replace(/\\'/g, "'").replace(/\\\\/g, "\\");

  /** Integer → base-`radix` string, the inverse of the packer's e(). */
  const unbase = (n: number): string => {
    let out = "";
    let v = Math.floor(n);
    while (true) {
      const digit = v % radix;
      out = (digit > 35 ? String.fromCharCode(digit + 29) : digit.toString(36)) + out;
      v = Math.floor(v / radix);
      if (v === 0) break;
    }
    return out;
  };

  const table = new Map<string, string>();
  for (let i = 0; i < dict.length; i++) {
    const token = unbase(i);
    if (token && !table.has(token)) table.set(token, dict[i] || "");
  }

  return payload.replace(/\b\w+\b/g, (token) => table.get(token) ?? token);
}

/** Expand every packer block found in a document. */
export function unpackAll(html: string): string {
  if (!html.includes("eval(function")) return html;

  let out = html;
  /* Blocks are located by their terminating argument list; the payload itself
     never contains `}('`, so this bound is safe. */
  const re = /eval\(function[\s\S]*?\}\([\s\S]*?\)\)/g;
  out = out.replace(re, (block) => unpackPacker(block) ?? block);
  return out;
}

/* ------------------------------------------------------------------ */
/* Media URL extraction                                                */
/* ------------------------------------------------------------------ */

const MEDIA_EXT = /\.(m3u8|mp4|webm)(?:\?|#|$)/i;

/** Absolute or protocol-relative media URLs. */
const ABS_MEDIA_RE =
  /(?:https?:)?\/\/[^\s"'`<>()\\[\]]+?\.(?:m3u8|mp4|webm)(?:\?[^\s"'`<>()\\[\]]*)?/gi;

/** Quoted relative media paths, e.g. "\/hls\/master.m3u8". */
const REL_MEDIA_RE = /["']([^"'<>\s]+?\.(?:m3u8|mp4|webm)(?:\?[^"'<>\s]*)?)["']/gi;

function absolutise(candidate: string, base: string): string | null {
  const raw = candidate.trim();
  if (!raw) return null;
  try {
    if (raw.startsWith("//")) return `https:${raw}`;
    if (/^https?:\/\//i.test(raw)) return raw;
    return new URL(raw, base).toString();
  } catch {
    return null;
  }
}

/**
 * Pull every plausible direct-media URL out of a document.
 * Ordered: HLS before files, then document order. Deduplicated.
 */
export function extractMediaUrls(html: string, baseUrl: string): string[] {
  if (!html) return [];

  const text = decodeEmbedText(unpackAll(html));
  const found: string[] = [];

  for (const m of text.matchAll(ABS_MEDIA_RE)) {
    const url = absolutise(m[0], baseUrl);
    if (url) found.push(url);
  }
  for (const m of text.matchAll(REL_MEDIA_RE)) {
    const url = absolutise(m[1], baseUrl);
    if (url) found.push(url);
  }

  const seen = new Set<string>();
  const unique = found.filter((u) => {
    if (!MEDIA_EXT.test(u)) return false;
    /* Thumbnails and posters masquerading as media are useless to us. */
    if (/thumb|poster|preview|sprite|trailer|sample/i.test(u)) return false;
    if (seen.has(u)) return false;
    seen.add(u);
    return true;
  });

  /* HLS first — it is the most common real source for these hosts. */
  return unique.sort((a, b) => {
    const sa = /\.m3u8/i.test(a) ? 0 : 1;
    const sb = /\.m3u8/i.test(b) ? 0 : 1;
    return sa - sb;
  });
}

/* ------------------------------------------------------------------ */
/* HLS playlist cleaning                                               */
/* ------------------------------------------------------------------ */

/** Path segments that signal an ad rather than content. */
const AD_PATH_RE =
  /(?:^|[/._-])(ad|ads|adv|advert|adverts|advertisement|preroll|midroll|postroll|sponsor|sponsored|promo|promos|banner|popunder|clickunder|interstitial|vast|vpaid|adserver)(?:[/._-]|$)/i;

/** Marker lines that delimit an ad break (SCTE-35 / ad pods). */
const AD_IN_START = /^#EXT-X-CUE-OUT/i;
const AD_IN_END = /^#EXT-X-CUE-IN/i;
const AD_DATE_RANGE = /^#EXT-X-DATERANGE:.*(?:CLASS|ID|X-AD)/i;
const AD_POD_LINE = /^#EXT-(?:X-)?(?:AD-|SCTE35|OATCLS-SCTE35)/i;

/**
 * Remove ad breaks from an HLS playlist.
 *
 * Two mechanisms, both conservative:
 *   • segment URIs whose path names an advertisement
 *   • everything between #EXT-X-CUE-OUT and #EXT-X-CUE-IN (the SCTE-35 ad pod)
 *
 * When in doubt we keep the line: a stream that plays with an ad is far less
 * bad than a stream that does not play at all.
 */
export function stripAdsFromPlaylist(playlist: string): string {
  const lines = playlist.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let inCue = false;

  for (const line of lines) {
    const trimmed = line.trim();

    if (AD_IN_START.test(trimmed)) {
      inCue = true;
      continue;
    }
    if (AD_IN_END.test(trimmed)) {
      inCue = false;
      continue;
    }
    if (inCue) continue;

    if (AD_DATE_RANGE.test(trimmed) || AD_POD_LINE.test(trimmed)) continue;

    /* Advertisement segment URI. Only look at path and query. */
    if (trimmed && !trimmed.startsWith("#")) {
      let pathOnly = trimmed;
      try {
        const u = new URL(trimmed, "https://placeholder.invalid");
        pathOnly = u.pathname + u.search;
      } catch {
        /* not a URL — test the raw line */
      }
      if (AD_PATH_RE.test(pathOnly)) continue;
    }

    out.push(line);
  }

  return out.join("\n");
}

/** True when a body is a valid HLS playlist. */
export function looksLikeHls(body: string): boolean {
  const head = body.replace(/^\uFEFF/, "").trimStart();
  return head.startsWith("#EXTM3U");
}

/** True when a URI points at a playlist rather than a media segment. */
export function isPlaylistUri(uri: string): boolean {
  try {
    const u = new URL(uri, "https://placeholder.invalid");
    return /\.m3u8$/i.test(u.pathname);
  } catch {
    return /\.m3u8(\?|#|$)/i.test(uri);
  }
}

/**
 * Prepare a playlist for the client: strip ads, then route only *playlists*
 * through our proxy and leave segments pointing at the CDN.
 *
 * Proxying every segment pushes all video bytes through a serverless function,
 * which is slow, hits response limits and fails on CDNs that reject foreign
 * intermediaries — the original cause of "this server stopped responding".
 * Playlists are tiny, so proxying those (to clean out ad breaks) is cheap and
 * safe; segments should stream straight from the CDN.
 */
export function cleanPlaylistForPlayback(
  playlist: string,
  baseUrl: string,
  proxyPlaylist: (target: string) => string,
): string {
  const cleaned = stripAdsFromPlaylist(playlist);

  const mapUri = (raw: string): string => {
    const abs = absolutise(raw, baseUrl);
    if (!abs) return raw;
    return isPlaylistUri(abs) ? proxyPlaylist(abs) : abs;
  };

  return cleaned
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        if (!/URI="/i.test(trimmed)) return line;
        return trimmed.replace(/URI="([^"]+)"/gi, (_all, target: string) => `URI="${mapUri(target)}"`);
      }
      return mapUri(trimmed);
    })
    .join("\n");
}

/**
 * Point every URI in a playlist at our proxy, preserving the query we need to
 * fetch it with the right Referer.
 */
export function rewritePlaylistUrls(
  playlist: string,
  baseUrl: string,
  proxyUrl: (target: string) => string,
): string {
  return playlist
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        /* Tagged variant URIs: #EXT-X-MEDIA:URI="..." and #EXT-X-I-FRAME-STREAM-INF */
        if (!/URI="/i.test(trimmed)) return line;
        return trimmed.replace(/URI="([^"]+)"/gi, (_all, target: string) => {
          const abs = absolutise(target, baseUrl);
          return `URI="${proxyUrl(abs ?? target)}"`;
        });
      }
      const abs = absolutise(trimmed, baseUrl);
      return abs ? proxyUrl(abs) : trimmed;
    })
    .join("\n");
}
