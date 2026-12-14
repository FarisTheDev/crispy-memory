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
    /* NOTE: window.open must return a *mock window object*, not null.
       Provider players call window.open(...) and then call .focus()/.close()
       on the result, or check that it is truthy. Returning null made their
       player throw and the iframe went blank. This satisfies the call while
       still creating no tab. */
    var mockWin = {
      closed: true,
      document: { write: function(){}, writeln: function(){}, close: function(){} },
      location: { href: 'about:blank', replace: function(){}, assign: function(){} },
      focus: function(){}, blur: function(){}, close: function(){},
      postMessage: function(){}, opener: null
    };
    var fakeOpen = function(){ return mockWin; };
    try {
      Object.defineProperty(window, 'open', {
        value: fakeOpen, writable: false, configurable: false
      });
    } catch (e) { window.open = fakeOpen; }

    /* Neutralise target=_blank links (some players open ads that way). */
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

  /* Nested iframes are deliberately NOT rewritten. Re-proxying them broke
     provider players in practice (the nested frame's relative assets and
     scripts then resolved against our origin), and the providers that matter
     open their pop-up from the parent page, which the shim already covers.
     The inner frame stays cross-origin, so the browser's own popup blocker
     still applies to it. */

  return injected;
}

