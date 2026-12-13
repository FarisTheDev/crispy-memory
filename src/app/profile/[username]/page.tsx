import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Crown, MapPin, Play, Star, CalendarDays, Hash } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { ProfileEditor } from "@/components/ProfileEditor";
import { AddFriend } from "@/components/AddFriend";
import { Img } from "@/components/Img";
import type { WatchState } from "@prisma/client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const user = await prisma.user.findUnique({ where: { username: username.toLowerCase() } });
  return { title: user ? `${user.displayName} (@${user.username})` : "Profile" };
}

const STATE_LABEL: Record<WatchState, string> = {
  WATCHING: "Watching",
  COMPLETED: "Completed",
  PLANNING: "Plan to watch",
  ON_HOLD: "On hold",
  DROPPED: "Dropped",
};

export default async function ProfilePage({ params }: Props) {
  const { username } = await params;
  const viewer = await getCurrentUser().catch(() => null);

  const user = await prisma.user.findUnique({
    where: { username: username.toLowerCase() },
    include: {
      watchEntries: { orderBy: { lastPlayedAt: "desc" } },
      groupMemberships: {
        include: { group: { select: { id: true, name: true, iconUrl: true, _count: { select: { members: true } } } } },
        orderBy: { joinedAt: "desc" },
      },
    },
  });

  if (!user) notFound();

  const friendship = viewer
    ? await prisma.friendRequest.findFirst({
        where: {
          OR: [
            { requesterId: viewer.id, addresseeId: user.id },
            { requesterId: user.id, addresseeId: viewer.id },
          ],
        },
      })
    : null;

  const isSelf = viewer?.id === user.id;
  const entries = user.watchEntries;
  const current = entries.find((e) => e.state === "WATCHING") ?? entries.find((e) => e.state === "PLANNING");
  const completed = entries.filter((e) => e.state === "COMPLETED");
  const watching = entries.filter((e) => e.state === "WATCHING" || e.state === "ON_HOLD");
  const planned = entries.filter((e) => e.state === "PLANNING" || e.state === "DROPPED");
  const isOwner = user.role === "OWNER";

  const avatar = user.avatarUrl;

  return (
    <div className="min-h-screen">
      {/* Banner — bleeds to the right edge */}
      <div className="relative mx-auto mt-5 h-[220px] max-w-[1320px] overflow-hidden rounded-[34px] border border-white/8 sm:h-[280px]">
        <Img
          src={user.bannerUrl}
          alt=""
          fallback="plate"
          loading="eager"
          className="h-full w-full object-cover opacity-95"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-chassis via-chassis/30 to-transparent" />
        {isOwner && (
          <span className="absolute right-4 top-4 flex items-center gap-2 rounded-sm border border-tape/50 bg-chassis/80 px-2.5 py-1.5 backdrop-blur">
            <Crown size={12} className="text-tape" />
            <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-tape">
              Owner
            </span>
          </span>
        )}
      </div>

      <div className="mx-auto max-w-[1320px] px-5 sm:px-8">
        {/* Identity block — avatar never overlaps text */}
        <div className="flex items-start gap-5 pt-6">
          <div className="relative -mt-20 h-24 w-24 shrink-0 overflow-hidden rounded-full border-[3px] border-chassis bg-panel shadow-xl sm:h-28 sm:w-28">
            <Img
              src={avatar}
              alt={user.displayName}
              loading="eager"
              className="h-full w-full object-cover"
            />
          </div>

          <div className="min-w-0 flex-1 pt-2">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-[clamp(1.4rem,4vw,2.4rem)] font-semibold leading-tight tracking-[-0.03em] text-bright">
                {user.displayName}
              </h1>
              {isOwner && (
                <span className="owner-glow flex items-center gap-1.5 rounded-sm bg-tape/12 px-2.5 py-1.5">
                  <Crown size={11} className="text-tape" />
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-tape">
                    Owner
                  </span>
                </span>
              )}
              {user.online && (
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-signal tally-dot" />
                  <span className="micro !text-signal">Online</span>
                </span>
              )}
            </div>
            <p className="font-mono text-[12.5px] text-dim">@{user.username}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pb-1">
            {isSelf ? (
              <ProfileEditor
                displayName={user.displayName}
                bio={user.bio ?? ""}
                location={user.location ?? ""}
                favoriteAnime={user.favoriteAnime ?? ""}
                avatarUrl={user.avatarUrl}
                bannerUrl={user.bannerUrl}
              />
            ) : (
              <AddFriend
                username={user.username}
                self={false}
                relation={
                  friendship
                    ? { state: friendship.state, outgoing: friendship.requesterId === viewer?.id }
                    : null
                }
                requestId={friendship?.id ?? null}
              />
            )}
          </div>
        </div>

        {/* Bio + meta */}
        <div className="brand-surface mt-7 grid grid-cols-12 gap-6 rounded-[28px] p-6">
          <div className="col-span-12 lg:col-span-7">
            <span className="micro block">Bio</span>
            <p className="mt-2 max-w-[64ch] text-[14.5px] leading-relaxed text-dim">
              {user.bio || "No bio written yet."}
            </p>

            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
              {user.location && (
                <span className="micro flex items-center gap-1.5">
                  <MapPin size={12} /> {user.location}
                </span>
              )}
              {user.favoriteAnime && (
                <span className="micro flex items-center gap-1.5">
                  <Star size={12} className="text-tape" /> {user.favoriteAnime}
                </span>
              )}
              <span className="micro flex items-center gap-1.5 tabular">
                <CalendarDays size={12} /> joined {user.createdAt.toLocaleDateString("en-GB", {
                  month: "short",
                  year: "numeric",
                })}
              </span>
              <span className="micro flex items-center gap-1.5 tabular">
                <Hash size={12} /> {entries.length} tracked
              </span>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-5">
            <span className="micro block">Groups</span>
            <ul className="mt-2 space-y-1.5">
              {user.groupMemberships.length === 0 && (
                <li className="rounded-2xl border border-line bg-panel/70 px-3 py-3 text-[13px] text-dimmer">
                  Not in any groups yet.
                </li>
              )}
              {user.groupMemberships.map((m) => (
                <li key={m.id}>
                  <Link
                    href={`/chat?group=${m.group.id}`}
                    className="brand-outline flex items-center justify-between rounded-2xl px-3 py-2.5 transition-colors hover:border-signal/60"
                  >
                    <span className="truncate text-[13.5px] text-bright">{m.group.name}</span>
                    <span className="micro tabular">
                      {m.group._count.members} / 10
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Library counts */}
        <dl className="brand-surface mt-6 flex flex-wrap items-baseline gap-x-8 gap-y-3 rounded-[24px] px-5 py-4">
          {[
            { k: "Watching", v: watching.length },
            { k: "Completed", v: completed.length },
            { k: "Planned", v: planned.length },
            { k: "Groups", v: user.groupMemberships.length },
          ].map((s2) => (
            <div key={s2.k} className="flex items-baseline gap-2">
              <dt className="text-[12.5px] text-dimmer">{s2.k}</dt>
              <dd className="font-mono text-[13px] tabular text-bright">
                {String(s2.v).padStart(2, "0")}
              </dd>
            </div>
          ))}
        </dl>

        {/* Currently watching */}
        <div className="brand-surface mt-7 rounded-[28px] p-5">
          <h2 className="text-[15px] font-medium text-bright">Currently watching</h2>
          <div className="flex flex-wrap items-center gap-4 px-4 py-4">
            {current ? (
              <>
                <Link
                  href={`/watch/${current.tmdbId}?t=${encodeURIComponent(current.title)}&s=${current.season}&e=${current.episode}&m=${current.mediaType}`}
                  className="group flex min-w-0 items-center gap-4 rounded-2xl"
                >
                  {current.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={current.posterUrl}
                      alt=""
                      className="h-16 w-11 shrink-0 border border-line object-cover"
                    />
                  ) : (
                    <span className="slipcase flex h-16 w-11 shrink-0 items-center justify-center border border-line">
                      <Play size={14} className="text-signal" />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-[11px] uppercase tracking-[0.14em] text-signal">
                      {STATE_LABEL[current.state]}
                    </span>
                    <span className="display block truncate text-[26px] text-bright">
                      {current.title}
                    </span>
                    <span className="block font-mono text-[12px] tabular text-dim">
                      S{current.season} Ep{current.episode}
                      {current.episodeTitle ? ` · ${current.episodeTitle}` : ""}
                    </span>
                  </span>
                </Link>
                <span className="ml-auto font-mono text-[11px] tabular text-dimmer">
                  {current.progressPct}% ·{" "}
                  {current.lastPlayedAt.toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                  })}
                </span>
              </>
            ) : (
              <p className="mt-3 text-[13.5px] text-dimmer">Nothing yet — open a title and it shows up here.</p>
            )}
          </div>
        </div>

        {/* Library grids */}
        <div className="mt-10 space-y-10 pb-16">
          <LibrarySection
            index="01"
            label={`${completed.length} titles`}
            title="Completed"
            empty="Nothing marked completed yet. Set an episode to Completed and it lands here."
            items={completed.map((e) => ({
              id: e.id,
              tmdbId: e.tmdbId,
              title: e.title,
              poster: e.posterUrl,
              meta: `S${e.season} E${e.episode} · ${e.completedAt?.toLocaleDateString("en-GB") ?? ""}`,
            }))}
          />
          <LibrarySection
            index="02"
            label={`${watching.length} titles`}
            title="In progress"
            empty="Nothing in progress."
            items={watching.map((e) => ({
              id: e.id,
              tmdbId: e.tmdbId,
              title: e.title,
              poster: e.posterUrl,
              meta: `S${e.season} E${e.episode} · ${e.progressPct}%`,
              mediaType: e.mediaType,
              season: e.season,
              episode: e.episode,
            }))}
          />
          <LibrarySection
            index="03"
            label={`${planned.length} titles`}
            title="Planned"
            empty="Nothing planned yet."
            items={planned.map((e) => ({
              id: e.id,
              tmdbId: e.tmdbId,
              title: e.title,
              poster: e.posterUrl,
              meta: STATE_LABEL[e.state],
              mediaType: e.mediaType,
              season: e.season,
              episode: e.episode,
            }))}
          />
        </div>
      </div>
    </div>
  );
}

function LibrarySection({
  index,
  label,
  title,
  items,
  empty,
}: {
  index: string;
  label: string;
  title: string;
  empty: string;
  items: {
    id: string;
    tmdbId: number;
    title: string;
    poster: string | null;
    meta: string;
    mediaType?: string;
    season?: number;
    episode?: number;
  }[];
}) {
  return (
    <section className="pt-2">
      <header className="mb-4 flex items-baseline gap-3">
        <span className="font-mono text-[11px] tabular text-signal">{index}</span>
        <div>
          <span className="micro block">{label}</span>
          <h2 className="mt-2 text-[24px] font-semibold tracking-[-0.03em] text-bright">{title}</h2>
        </div>
      </header>

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-[13.5px] text-dimmer">
          {empty}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
          {items.map((it) => (
            <Link
              key={it.id}
              href={`/watch/${it.tmdbId}?t=${encodeURIComponent(it.title)}&m=${it.mediaType ?? "tv"}&s=${it.season ?? 1}&e=${it.episode ?? 1}`}
              className="group"
            >
              <div className="brand-outline relative aspect-[2/3] overflow-hidden rounded-[24px] transition-colors group-hover:border-signal/70">
                {it.poster ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={it.poster}
                    alt={it.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="slipcase flex h-full w-full flex-col justify-end p-3">
                    <span className="display text-[22px] leading-[0.9] text-bright/90">
                      {it.title}
                    </span>
                  </div>
                )}
              </div>
              <p className="mt-2 truncate text-[13px] text-bright group-hover:text-signal-soft">
                {it.title}
              </p>
              <p className="micro mt-1 truncate tabular">{it.meta}</p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
