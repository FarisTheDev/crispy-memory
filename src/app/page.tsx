import Link from "next/link";
import { Bookmark, Play, Search } from "lucide-react";
import { Poster } from "@/components/PosterCard";
import { SectionRail } from "@/components/SectionRail";
import { Wordmark } from "@/components/Logo";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getAiringToday,
  getPopular,
  getTopRated,
  getTrending,
  tmdbConfigured,
} from "@/lib/tmdb";
import { slate } from "@/lib/catalogue";

export const dynamic = "force-dynamic";

async function rails() {
  if (!tmdbConfigured()) {
    return {
      trending: slate("trending"),
      popular: slate("popular"),
      top: slate("top"),
      airing: slate("airing"),
    };
  }

  const [trending, popular, top, airing] = await Promise.all([
    getTrending().catch(() => slate("trending")),
    getPopular().catch(() => slate("popular")),
    getTopRated().catch(() => slate("top")),
    getAiringToday().catch(() => slate("airing")),
  ]);

  return {
    trending: trending.length ? trending : slate("trending"),
    popular: popular.length ? popular : slate("popular"),
    top: top.length ? top : slate("top"),
    airing: airing.length ? airing : slate("airing"),
  };
}

export default async function HomePage() {
  const [data, user] = await Promise.all([rails(), getCurrentUser()]);

  let current: {
    title: string;
    season: number;
    episode: number;
    posterUrl: string | null;
    progressPct: number;
    tmdbId: number;
  } | null = null;

  if (user) {
    const entry = await prisma.watchEntry
      .findFirst({
        where: { userId: user.id, state: { in: ["WATCHING", "PLANNING"] } },
        orderBy: { lastPlayedAt: "desc" },
      })
      .catch(() => null);
    if (entry) current = entry;
  }

  const hero = data.trending[0];
  const heroArt = hero?.backdrop || hero?.poster || null;
  const heroHref = `/watch/${hero?.id ?? ""}?t=${encodeURIComponent(hero?.title ?? "")}&m=tv&s=1&e=1`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "ToonsWorld",
    url: "https://toonsworld.bond",
    description: "Watch Hindi-dubbed anime free — stream episodes, track your watchlist, chat with friends.",
    potentialAction: {
      "@type": "SearchAction",
      target: "https://toonsworld.bond/search?q={search_term_string}",
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <header className="relative overflow-hidden border-b border-white/5">
        <div className="absolute inset-0">
          {heroArt && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={heroArt}
              alt=""
              className="h-full w-full object-cover object-[70%_18%] opacity-[0.42]"
            />
          )}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_12%,rgba(104,229,255,0.22),transparent_22%),radial-gradient(circle_at_82%_18%,rgba(255,78,166,0.18),transparent_22%)]" />
          <div className="absolute inset-0 bg-gradient-to-r from-chassis via-chassis/92 to-chassis/55" />
          <div className="absolute inset-0 bg-gradient-to-t from-chassis via-transparent to-chassis/72" />
        </div>

        <div className="relative mx-auto grid min-h-[76vh] max-w-[1320px] items-end gap-10 px-5 pb-12 pt-10 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:pt-16">
          <div className="rise max-w-[620px] lg:pb-8">
            <div className="mb-8 hidden lg:block">
              <Wordmark />
            </div>

            {hero && (
              <p className="font-mono text-[11px] tabular tracking-wide text-dim">
                {hero.year}
                {hero.genres.length ? ` · ${hero.genres.slice(0, 3).join(" · ")}` : ""}
                {hero.rating > 0 ? ` · ${hero.rating.toFixed(1)}` : ""}
              </p>
            )}

            <h1 className="mt-3 text-[clamp(2.8rem,6.8vw,5.8rem)] font-semibold leading-[0.92] tracking-[-0.05em] text-bright">
              {hero?.title ?? "ToonsWorld"}
            </h1>

            <p className="mt-5 max-w-[56ch] text-[14.5px] leading-relaxed text-dim">
              {(hero?.overview || "").slice(0, 220) ||
                "Hindi-dubbed anime, with a watchlist that remembers where you stopped."}
              {hero?.overview && hero.overview.length > 220 ? "…" : ""}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={heroHref}
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 text-[13.5px] font-medium text-chassis transition-transform hover:-translate-y-0.5"
              >
                <Play size={15} fill="currentColor" />
                Play now
              </Link>
              <Link
                href="/search"
                className="brand-surface inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-[13.5px] text-bright transition-colors hover:border-line-bright"
              >
                <Search size={15} />
                Search
              </Link>
              {user && (
                <Link
                  href={`/profile/${user.username}`}
                  className="inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-[13px] text-dim transition-colors hover:text-bright"
                >
                  <Bookmark size={14} />
                  My list
                </Link>
              )}
            </div>
          </div>

          <div className="relative flex items-end justify-start lg:justify-end">
            <div className="w-full max-w-[420px] space-y-4">
              <div className="brand-surface overflow-hidden rounded-[28px] p-3">
                <div className="relative aspect-[4/5] overflow-hidden rounded-[22px]">
                  {hero?.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={hero.poster} alt={hero.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="slipcase h-full w-full" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-chassis via-transparent to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-4">
                    <p className="text-[17px] font-semibold tracking-[-0.02em] text-white">{hero?.title}</p>
                    <p className="mt-1 text-[12px] text-white/70">
                      {hero?.genres.slice(0, 2).join(" · ") || "Anime"}
                    </p>
                  </div>
                </div>
              </div>

              {current && (
                <Link
                  href={`/watch/${current.tmdbId}?t=${encodeURIComponent(current.title)}&s=${current.season}&e=${current.episode}&m=tv`}
                  className="brand-surface block rounded-[24px] p-4 transition-all hover:border-line-bright"
                >
                  <div className="flex items-center gap-3">
                    {current.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={current.posterUrl} alt="" className="h-16 w-11 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="slipcase h-16 w-11 shrink-0 rounded-xl" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] text-dimmer">Continue watching</p>
                      <p className="mt-1 truncate text-[14px] font-medium text-bright">{current.title}</p>
                      <span className="mt-2 block h-[4px] w-full overflow-hidden rounded-full bg-white/8">
                        <span
                          className="block h-full bg-gradient-to-r from-signal to-accent"
                          style={{ width: `${Math.max(4, current.progressPct)}%` }}
                        />
                      </span>
                    </div>
                    <span className="font-mono text-[11px] tabular text-dim">{current.progressPct}%</span>
                  </div>
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1320px] space-y-14 py-12">
        <SectionRail index="01" label="This week" title="Trending" action={{ href: "/search", text: "See all" }}>
          {data.trending.map((a, i) => (
            <Poster key={`${a.id}-${i}`} anime={a} index={i} />
          ))}
        </SectionRail>

        <SectionRail index="02" label="Most watched" title="Popular">
          {data.popular.map((a, i) => (
            <Poster key={`${a.id}-p${i}`} anime={a} index={i} />
          ))}
        </SectionRail>

        <SectionRail index="03" label="Highest rated" title="Top rated">
          {data.top.map((a, i) => (
            <Poster key={`${a.id}-t${i}`} anime={a} index={i} />
          ))}
        </SectionRail>

        <SectionRail index="04" label="This season" title="New episodes">
          {data.airing.length ? (
            data.airing.map((a, i) => <Poster key={`${a.id}-a${i}`} anime={a} index={i} />)
          ) : (
            <p className="px-5 text-[13.5px] text-dimmer sm:px-8">Nothing new scheduled right now.</p>
          )}
        </SectionRail>
      </div>

      <footer className="border-t border-white/5 px-5 py-8 sm:px-8">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4">
          <Wordmark compact />
          <nav className="flex flex-wrap gap-x-5 gap-y-1">
            {[
              ["/watch", "Watch"],
              ["/search", "Search"],
              ["/inbox", "Inbox"],
              [user ? `/profile/${user.username}` : "/login", "Profile"],
            ].map(([href, label]) => (
              <Link key={label} href={href} className="text-[12.5px] text-dimmer transition-colors hover:text-bright">
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
