/**
 * Helpers for the same-origin embed proxy (/api/embed).
 *
 * Pure functions, no I/O — kept out of the route file so they can be unit
 * tested. Next.js route modules may only export HTTP handlers.
 */

export function isAllowedTarget(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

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

/** Runs before any provider script. Blocks the common pop-up paths. */
const SHIM = `<script>(function(){
  try {
    /* 1. Kill window.open in every call form. */
    var noop = function(){ return null; };
    window.open = noop;
    try { Object.defineProperty(window, 'open', { value: noop, writable: false }); } catch (e) {}

    /* 2. Neutralise target=_blank links (some players open ads that way). */
    document.addEventListener('click', function (e) {
      var t = e.target;
      var a = t && t.closest ? t.closest('a[target="_blank"], a[target=_blank]') : null;
      if (a) { a.removeAttribute('target'); }
    }, true);
  } catch (e) {}
})();</script>`;

/** Inject the pop-up shim and a <base> pointing at the provider page. */
export function prepareHtml(html: string, sourceUrl: string): string {
  const base = `<base href="${sourceUrl.replace(/"/g, "&quot;")}">`;

  let injected = html;
  if (/<head[^>]*>/i.test(injected)) {
    injected = injected.replace(/<head([^>]*)>/i, (m) => `${m}${base}${SHIM}`);
  } else if (/<html[^>]*>/i.test(injected)) {
    injected = injected.replace(/<html([^>]*)>/i, (m) => `${m}<head>${base}${SHIM}</head>`);
  } else {
    injected = base + SHIM + injected;
  }

  /* Rewrite nested iframes through us too: provider players often sit one
     frame deeper, and a pop-up there would bypass our shim. */
  injected = injected.replace(
    /<iframe([^>]*?)\ssrc=["']([^"']+)["']([^>]*)>/gi,
    (match, before: string, src: string, after: string) => {
      let abs: string;
      try {
        abs = new URL(src, sourceUrl).toString();
      } catch {
        return match;
      }
      if (!isAllowedTarget(abs)) return match;
      return `<iframe${before} src="/api/embed?u=${encodeURIComponent(abs)}"${after}>`;
    },
  );

  return injected;
}

