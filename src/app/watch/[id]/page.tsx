import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Calendar, Star } from "lucide-react";
import { Player } from "@/components/Player";
import { WatchActions } from "@/components/WatchActions";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAnimeDetail, type Anime } from "@/lib/tmdb";
import { buildEpisodeGrid } from "@/lib/episodeGrid";
import { CATALOGUE } from "@/lib/catalogue";

export const dynamic = "force-dynamic";

type Params = { id: string };
type Search = { t?: string; y?: string; m?: string; s?: string; e?: string };

function fallback(id: number): Anime | null {
  return CATALOGUE.find((a) => a.id === id) ?? null;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Search>;
}): Promise<Metadata> {
  const [p, sp] = await Promise.all([params, searchParams]);
  const title = sp.t || fallback(Number(p.id))?.title || "Watch";
  const desc = `Watch ${title} Season ${sp.s ?? 1} Episode ${sp.e ?? 1} in Hindi on ToonsWorld.`;
  return {
    title: `${title} — S${sp.s ?? 1} E${sp.e ?? 1}`,
    description: desc,
    openGraph: {
      title: `${title} — S${sp.s ?? 1} E${sp.e ?? 1}`,
      description: desc,
      siteName: "ToonsWorld",
      type: "video.episode",
    },
  };
}

export default async function WatchDetailPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  const [p, sp, user] = await Promise.all([params, searchParams, getCurrentUser()]);
  const id = Number(p.id);
  const mediaType = sp.m === "movie" ? "movie" : "tv";

  let anime: Anime | null = null;
  try {
    anime = await getAnimeDetail(id, mediaType);
  } catch {
    anime = null;
  }
  if (!anime) anime = fallback(id);

  const title = anime?.title || sp.t || "Unknown title";
  const season = Math.max(1, Number(sp.s) || 1);
  const episode = Math.max(1, Number(sp.e) || 1);

  /* Metadata grid, falling back to the streaming index and then locally. */
  const grid = await buildEpisodeGrid({
    tmdbId: id,
    mediaType,
    title,
    season,
    episodeCount:
      anime?.seasons?.find((s) => s.season_number === season)?.episode_count ??
      (mediaType === "tv" ? null : 1),
    seasons: anime?.seasons ?? null,
  });

  const episodes = grid.episodes;
  const seasonList = grid.seasons.length
    ? grid.seasons
    : [{ number: season, name: `Season ${season}`, episodeCount: episodes.length || 12 }];

  const entry = user
    ? await prisma.watchEntry.findUnique({
        where: {
          userId_tmdbId_mediaType: { userId: user.id, tmdbId: id, mediaType },
        },
      })
    : null;

  const epMeta = episodes.find((e) => e.number === episode);
  const rawEpTitle = (epMeta?.title ?? "").trim();
  /* The source labels rows "S 1 | E 1" — that is an index, not a title. */
  const looksLikeIndex =
    rawEpTitle.includes("|") && rawEpTitle.toUpperCase().startsWith("S");
  const epTitle =
    rawEpTitle && !looksLikeIndex && rawEpTitle !== `Episode ${episode}` ? rawEpTitle : null;
  const total =
    anime?.seasons?.find((s) => s.season_number === season)?.episode_count ??
    seasonList.find((s) => s.number === season)?.episodeCount ??
    episodes.length ??
    null;

  /* Source rows are labelled "S 1 | E 1" — show a plain name instead. */
  const episodeLabel = (n: number, raw: string) => {
    const t = (raw || "").trim();
    const isIndex = t.includes("|") && t.toUpperCase().startsWith("S");
    return !t || isIndex ? `Episode ${n}` : t;
  };

  return (
    <div className="min-h-screen">
      {/* Page header — mono status line + display title */}
      <div className="border-b border-white/5 px-5 pb-6 pt-8 sm:px-8">
        <div className="mx-auto max-w-[1320px]">
        <Link
          href="/"
          className="micro group inline-flex items-center gap-2 transition-colors hover:!text-signal"
        >
          <ArrowLeft size={12} className="transition-transform group-hover:-translate-x-0.5" />
          Back
        </Link>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <span className="micro block">
              {mediaType === "movie" ? "Feature" : "Series"} · {anime?.year ?? sp.y ?? "—"} ·{" "}
              {anime?.genres.slice(0, 3).join(" / ") || "Animation"}
            </span>
            <h1 className="mt-2 text-[clamp(2.3rem,5.2vw,4.5rem)] font-semibold tracking-[-0.04em] text-bright">{title}</h1>
          </div>

          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 rounded-sm border border-line bg-panel/60 px-2.5 py-1.5">
              <Star size={12} className="text-tape" />
              <span className="font-mono text-[12px] tabular text-bright">
                {(anime?.rating ?? 0).toFixed(1)}
              </span>
            </span>
            <span className="flex items-center gap-1.5 rounded-sm border border-line bg-panel/60 px-2.5 py-1.5">
              <Calendar size={12} className="text-dimmer" />
              <span className="font-mono text-[12px] tabular text-dim">
                {anime?.year ?? "—"}
              </span>
            </span>
          </div>
        </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1320px] grid-cols-12">
        {/* Main column */}
        <div className="col-span-12 px-5 py-6 sm:px-8 xl:col-span-8">
          <Player
            title={title}
            season={season}
            episode={episode}
            tmdbId={id}
            mediaType={mediaType}
            poster={anime?.poster}
            backdrop={anime?.backdrop}
            episodeTitle={epTitle}
            totalEpisodes={total}
            year={Number(sp.y) || undefined}
          />

          <div className="mt-5">
            <WatchActions
              tmdbId={id}
              title={title}
              poster={anime?.poster}
              backdrop={anime?.backdrop}
              mediaType={mediaType}
              season={season}
              episode={episode}
              episodeTitle={epTitle}
              totalEpisodes={total}
              initial={entry ? (entry.state as "PLANNING" | "WATCHING" | "COMPLETED") : null}
            />
          </div>

          <div className="brand-surface mt-6 rounded-[26px] p-5">
            <span className="micro block">
              Episode {String(episode).padStart(2, "0")} · Season {String(season).padStart(2, "0")}
              {epTitle ? ` · ${epTitle}` : ""}
            </span>
            <p className="mt-3 max-w-[70ch] text-[14.5px] leading-relaxed text-dim">
              {epMeta?.overview || anime?.overview || "No synopsis on file for this episode."}
            </p>
            {epMeta?.airDate && (
              <p className="micro mt-3 tabular">Air date {epMeta.airDate}</p>
            )}
          </div>
        </div>

        {/* Episode rail */}
        <aside className="col-span-12 px-5 py-6 sm:px-8 xl:col-span-4">
          <div className="flex items-baseline justify-between">
            <span className="micro">Seasons</span>
            <span className="micro tabular">{seasonList.length} on file</span>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {seasonList.map((s) => {
              const n = s.number;
              const active = n === season;
              return (
                <Link
                  key={n}
                  href={`/watch/${id}?t=${encodeURIComponent(title)}&m=${mediaType}&s=${n}&e=1`}
                  className={`rounded-full border px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.14em] transition-colors ${
                    active
                      ? "border-signal bg-signal/10 text-signal"
                      : "border-line text-dim hover:border-line-bright hover:text-bright"
                  }`}
                >
                  S{String(n).padStart(2, "0")}
                </Link>
              );
            })}
          </div>

          <div className="mt-6 flex items-baseline justify-between border-t border-line/70 pt-4">
            <span className="micro">Episodes</span>
            <span className="micro tabular">
              {episodes.length || total || 0} entries
            </span>
          </div>

          <ul className="brand-surface mt-4 max-h-[620px] space-y-1.5 overflow-y-auto rounded-[28px] p-3">
            {episodes.map((e) => {
              const active = e.number === episode;
              return (
                <li key={e.number}>
                  <Link
                    href={`/watch/${id}?t=${encodeURIComponent(title)}&m=${mediaType}&s=${season}&e=${e.number}`}
                    className={`flex gap-3 rounded-2xl border px-2.5 py-2.5 transition-colors ${
                      active
                        ? "border-signal/70 bg-signal/8"
                        : "border-line bg-panel hover:border-line-bright"
                    }`}
                  >
                    <span
                      className={`font-mono text-[11px] tabular ${active ? "text-signal" : "text-dimmer"}`}
                    >
                      {String(e.number).padStart(2, "0")}
                    </span>
                    {e.still && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={e.still}
                        alt=""
                        loading="lazy"
                        className="h-10 w-16 shrink-0 rounded-xl border border-line object-cover"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-[13.5px] ${active ? "text-bright" : "text-dim"}`}
                      >
                        {episodeLabel(e.number, e.title)}
                      </span>
                      {e.airDate && <span className="micro tabular">{e.airDate}</span>}
                    </span>
                    {active && <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-signal tally-dot" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
