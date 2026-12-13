"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Safety net in case a navigation is cancelled or fails.
const MAX_VISIBLE_MS = 10000;

function hide() {
  const el = document.getElementById("global-loader");
  if (el) el.style.display = "none";
}

export function GlobalLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The new page has arrived once the URL changes.
  useEffect(() => {
    hide();
  }, [pathname, searchParams]);

  useEffect(() => {
    const el = document.getElementById("global-loader");
    if (!el) return;
    let timer: number | undefined;
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      if (el.style.display !== "none") timer = window.setTimeout(hide, MAX_VISIBLE_MS);
    });
    observer.observe(el, { attributes: true, attributeFilter: ["style"] });
    // Pages restored by the browser's back button can keep the old overlay.
    window.addEventListener("pageshow", hide);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", hide);
    };
  }, []);

  return null;
}
