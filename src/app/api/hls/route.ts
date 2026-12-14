import { NextResponse } from "next/server";
import { cleanPlaylistForPlayback, looksLikeHls } from "@/lib/mediaExtract";

/**
 * HLS proxy with ad removal.
 *
 * Playing a provider's embed iframe means accepting their ads, pop-unders and
 * redirects. Proxying the actual playlist lets us:
 *
 *   • strip SCTE-35 ad breaks and advertisement segments from the playlist
 *   • add the Referer the CDN expects (it usually rejects bare requests)
 *   • keep the browser on our own origin, so nothing executes their scripts
 *
 * Playlists are rewritten and cleaned; segments are streamed straight through
 * without buffering the whole file.
 */

export const dynamic = "force-dynamic";

/** Only these schemes may be proxied — prevents SSRF via the `u` param. */
function isAllowedTarget(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  /* Refuse loopback, link-local and private ranges. */
  const host = url.hostname.toLowerCase();
  const isPrivate =
    host === "localhost" ||
    host === "::1" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith(".internal") ||
    host.endsWith(".local");

  return isPrivate ? null : url;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const target = url.searchParams.get("u");
  const referer = url.searchParams.get("r") || undefined;

  if (!target) {
    return NextResponse.json({ error: "u (target url) is required" }, { status: 400 });
  }

  const allowed = isAllowedTarget(target);
  if (!allowed) {
    return NextResponse.json({ error: "target not allowed" }, { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(allowed.toString(), {
      headers: {
        "user-agent": UA,
        accept: "*/*",
        ...(referer ? { referer } : {}),
      },
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return NextResponse.json({ error: "upstream unreachable" }, { status: 502 });
  }

  if (!upstream.ok) {
    return NextResponse.json(
      { error: `upstream ${upstream.status}` },
      { status: upstream.status === 404 ? 404 : 502 },
    );
  }

  const contentType = (upstream.headers.get("content-type") || "").toLowerCase();

  /* Playlists: clean, rewrite, return as text. */
  const mightBePlaylist =
    contentType.includes("mpegurl") ||
    /\.m3u8(\?|$)/i.test(allowed.toString()) ||
    contentType.includes("text/plain");

  if (mightBePlaylist) {
    const body = await upstream.text();
    if (looksLikeHls(body)) {
      const proxyUrl = (t: string) =>
        `/api/hls?u=${encodeURIComponent(t)}${referer ? `&r=${encodeURIComponent(referer)}` : ""}`;

      /* Only playlists are proxied; segments go straight to the CDN. */
      const cleaned = cleanPlaylistForPlayback(body, allowed.toString(), proxyUrl);

      return new NextResponse(cleaned, {
        status: 200,
        headers: {
          "content-type": "application/vnd.apple.mpegurl",
          "cache-control": "no-store",
          "access-control-allow-origin": "*",
        },
      });
    }
    /* Not a playlist after all — pass through as-is. */
    return new NextResponse(body, {
      status: 200,
      headers: {
        "content-type": contentType || "text/plain",
        "cache-control": "no-store",
      },
    });
  }

  /* Segments and keys: stream through untouched. */
  const headers = new Headers();
  headers.set("content-type", contentType || "application/octet-stream");
  headers.set("cache-control", "public, max-age=3600");
  headers.set("access-control-allow-origin", "*");

  return new NextResponse(upstream.body, { status: 200, headers });
}
