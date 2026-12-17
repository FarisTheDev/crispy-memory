import { NextResponse } from "next/server";
import { isAllowedTarget, prepareHtml } from "@/lib/embedHtml";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36";

/**
 * Same-origin embed proxy with pop-up neutralisation.
 *
 * The provider's player page opens exactly one pop-up when you press play
 * (a `window.open()` call in its click handler). We cannot intercept that from
 * the parent page — the iframe is cross-origin — and we cannot use the
 * `sandbox` attribute, because these hosts detect it and refuse to play at
 * all ("not available due to sandboxed iframe").
 *
 * Proxying the page through our own origin solves both: the iframe loads a
 * document on OUR origin, so we can inject a shim that disables `window.open`
 * and strips `target="_blank"` before the provider's scripts run. The host
 * cannot see a sandbox, so it does not object.
 */

export const dynamic = "force-dynamic";
/* The ToonStream API's embed resolver scrapes the page and unwraps the ad
   chain before it 302s — give this route room so we do not abandon it
   just before it answers. */
export const maxDuration = 30;

/* Short-lived HTML cache so repeated watches of the same server do not
   re-fetch through the proxy on every page load (this counts as a Vercel
   function invocation each time). */
const HTML_TTL_MS = 45_000;
const htmlCache = new Map<string, { at: number; html: string; url: string }>();

function fromHtmlCache(key: string) {
  const hit = htmlCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > HTML_TTL_MS) {
    htmlCache.delete(key);
    return null;
  }
  return hit;
}

function toHtmlCache(key: string, html: string, url: string) {
  if (htmlCache.size > 60) htmlCache.clear();
  htmlCache.set(key, { at: Date.now(), html, url });
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const target = params.get("u");
  const allowed = target ? isAllowedTarget(target) : null;

  if (!allowed) {
    return NextResponse.json({ error: "u (target url) is required" }, { status: 400 });
  }

  /* `f` is an optional fallback target: the raw stream link. The API's
     play_url proxy can itself time out ("timeout of 10000ms exceeded"), in
     which case the direct embed is a better outcome than an error page. */
  const candidates: URL[] = [allowed];
  const fallbackParam = params.get("f");
  if (fallbackParam) {
    const fb = isAllowedTarget(fallbackParam);
    if (fb && fb.toString() !== allowed.toString()) candidates.push(fb);
  }

  for (const candidate of candidates) {
    const cached = fromHtmlCache(candidate.toString());
    if (cached) {
      return new NextResponse(prepareHtml(cached.html, cached.url), {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "content-security-policy": "frame-ancestors 'self'",
        },
      });
    }

    let upstream: Response;
    try {
      upstream = await fetch(candidate.toString(), {
        headers: {
          "user-agent": UA,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "en-US,en;q=0.9,hi;q=0.8",
          referer: candidate.origin + "/",
        },
        cache: "no-store",
        redirect: "follow",
        /* The API resolver (page scrape + ad-chain unwrap) can take ~20s on
           a cold start before it 302s to the final player. */
        signal: AbortSignal.timeout(25_000),
      });
    } catch {
      continue;
    }

    if (!upstream.ok) continue;

    const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("html")) continue;

    let html: string;
    try {
      html = await upstream.text();
    } catch {
      continue;
    }
    if (!html.trim()) continue;

    /* Use the FINAL url after redirects for <base>: provider pages often
       redirect (e.g. /e/abc.html -> /embed/xyz/), and relative assets must
       resolve against where the document actually ended up. */
    const finalUrl = upstream.url || candidate.toString();

    toHtmlCache(candidate.toString(), html, finalUrl);

    return new NextResponse(prepareHtml(html, finalUrl), {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        /* Allow the page to be framed by our own site. */
        "content-security-policy": "frame-ancestors 'self'",
      },
    });
  }

  /* Every candidate failed — let the browser try the original directly. */
  return NextResponse.redirect(allowed.toString(), 307);
}
