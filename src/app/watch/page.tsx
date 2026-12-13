import type { Metadata } from "next";
import Link from "next/link";
import { Poster } from "@/components/PosterCard";
import { CATALOGUE } from "@/lib/catalogue";
import { getPopular, getTrending, tmdbConfigured, type Anime } from "@/lib/tmdb";
import { slate } from "@/lib/catalogue";

export const metadata: Metadata = { title: "Watch" };
export const dynamic = "force-dynamic";

export default async function WatchIndexPage() {
  let titles: Anime[] = slate("trending");
  if (tmdbConfigured()) {
    try {
      const [t, p] = await Promise.all([getTrending(), getPopular()]);
      titles = t.length || p.length ? [...t, ...p].slice(0, 24) : titles;
    } catch {
      titles = slate("trending");
    }
  }

  const seen = new Set<number>();
  const list = titles.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));

  return (
    <div className="min-h-screen px-5 py-8 sm:px-8">
      
      <h1 className="display text-[clamp(2.6rem,6vw,4rem)] text-bright">
        Browse
      </h1>
      <p className="mt-3 max-w-[56ch] text-[14.5px] leading-relaxed text-dim">
        Open a title to pick a season and episode.
      </p>

      <div className="mt-8 flex flex-wrap gap-x-3 gap-y-6">
        {list.map((a, i) => (
          <Poster key={`${a.id}-${i}`} anime={a} index={i} />
        ))}
      </div>

      <div className="mt-12 border-t border-line pt-5">
        <p className="text-[13.5px] text-dimmer">
          Looking for something specific?{" "}
          <Link href="/search" className="text-signal hover:underline">
            Search
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
