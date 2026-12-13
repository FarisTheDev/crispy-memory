"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Play, Star } from "lucide-react";
import type { Anime } from "@/lib/tmdb";

export function Poster({
  anime,
  index,
  compact = false,
  progress,
}: {
  anime: Anime;
  index?: number;
  compact?: boolean;
  progress?: number;
}) {
  const href = `/watch/${anime.id}?t=${encodeURIComponent(anime.title)}&y=${anime.year ?? ""}&m=${anime.mediaType}`;
  const width = compact ? 154 : 198;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1], delay: Math.min((index ?? 0) * 0.02, 0.22) }}
      className="group relative shrink-0"
      style={{ width }}
    >
      <Link
        href={href}
        className="block"
        onClick={(e) => {
          // Skip new-tab clicks and links to the current page: the URL won't change here.
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          if (e.currentTarget.href === window.location.href) return;
          // Show a quick immediate signal
          const el = document.getElementById("global-loader");
          if (el) el.style.display = "flex";
        }}
      >
        <div className="brand-outline overflow-hidden rounded-[24px] transition-all duration-300 group-hover:-translate-y-1.5 group-hover:shadow-[0_26px_48px_-26px_rgba(0,0,0,0.95)]">
          <div className="relative aspect-[2/3] overflow-hidden rounded-[23px] bg-panel">
            {anime.poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={anime.poster}
                alt={anime.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
              />
            ) : (
              <div className="slipcase absolute inset-0 flex flex-col justify-between p-4">
                <span className="micro">ToonsWorld</span>
                <span className="text-[25px] font-semibold leading-[0.9] tracking-[-0.03em] text-bright">
                  {anime.title}
                </span>
                <span className="micro !text-signal-soft">
                  {anime.genres[0] ?? "Anime"} · {anime.year ?? "—"}
                </span>
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-chassis via-chassis/5 to-transparent opacity-60" />
            <div className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 bg-[radial-gradient(circle_at_75%_15%,rgba(104,229,255,0.24),transparent_18%),radial-gradient(circle_at_25%_85%,rgba(255,78,166,0.24),transparent_22%)]" />

            {anime.rating > 0 && (
              <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/35 px-2 py-1 backdrop-blur-md">
                <Star size={10} className="text-tape" fill="currentColor" />
                <span className="font-mono text-[10px] tabular text-white/95">
                  {anime.rating.toFixed(1)}
                </span>
              </span>
            )}

            <span className="absolute bottom-3 right-3 flex h-11 w-11 translate-y-2 items-center justify-center rounded-full bg-white/14 text-white opacity-0 backdrop-blur-md transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
              <Play size={16} fill="currentColor" />
            </span>

            {typeof progress === "number" && (
              <span className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
                <span
                  className="block h-full bg-gradient-to-r from-signal to-accent"
                  style={{ width: `${Math.max(3, progress)}%` }}
                />
              </span>
            )}
          </div>
        </div>

        <div className="mt-3 px-1">
          <p className="truncate text-[13.5px] font-medium leading-tight text-bright transition-colors group-hover:text-accent-soft">
            {anime.title}
          </p>
          <p className="mt-1 truncate text-[11px] text-dimmer">
            {anime.year ?? "—"}
            {anime.genres.length ? ` · ${anime.genres.slice(0, 2).join(" · ")}` : ""}
          </p>
        </div>
      </Link>
    </motion.div>
  );
}
