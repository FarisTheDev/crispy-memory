"use client";

import { useState } from "react";
import { Mark } from "@/components/Logo";

/**
 * Image with a graceful fallback: if a remote asset is missing we render the
 * brand mark (or a neutral plate) instead of a broken-image icon.
 */
export function Img({
  src,
  alt = "",
  className = "",
  fallback = "mark",
  loading = "lazy",
}: {
  src?: string | null;
  alt?: string;
  className?: string;
  fallback?: "mark" | "plate" | "none";
  loading?: "lazy" | "eager";
}) {
  const [broken, setBroken] = useState(false);

  if (!src || broken) {
    if (fallback === "none") return null;
    return (
      <span
        aria-hidden="true"
        className={`flex items-center justify-center ${
          fallback === "plate" ? "slipcase" : "bg-panel"
        } ${className}`}
      >
        {fallback === "mark" && <Mark className="h-1/3 w-1/3 opacity-70" />}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={loading}
      onError={() => setBroken(true)}
      className={className}
    />
  );
}
