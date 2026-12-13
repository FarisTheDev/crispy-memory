import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import type { WatchState } from "@prisma/client";

const STATES: WatchState[] = ["PLANNING", "WATCHING", "COMPLETED", "ON_HOLD", "DROPPED"];

/**
 * POST — record playback. The last non-COMPLETED row with a season/episode
 * becomes the profile's "Currently Watching: Title - S1 Ep4" line.
 */
export async function POST(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to track watching" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const tmdbId = Number(body.tmdbId);
  if (!Number.isFinite(tmdbId))
    return NextResponse.json({ error: "tmdbId required" }, { status: 400 });

  const state = (STATES.includes(body.state as WatchState)
    ? body.state
    : "WATCHING") as WatchState;
  const season = Math.max(1, Number(body.season) || 1);
  const episode = Math.max(1, Number(body.episode) || 1);
  const completed = state === "COMPLETED";

  const entry = await prisma.watchEntry.upsert({
    where: {
      userId_tmdbId_mediaType: {
        userId: user.id,
        tmdbId,
        mediaType: String(body.mediaType || "tv"),
      },
    },
    create: {
      userId: user.id,
      tmdbId,
      mediaType: String(body.mediaType || "tv"),
      title: String(body.title || "Untitled"),
      posterUrl: (body.posterUrl as string) || null,
      backdropUrl: (body.backdropUrl as string) || null,
      season,
      episode,
      episodeTitle: (body.episodeTitle as string) || null,
      state,
      progressPct: Math.min(100, Math.max(0, Number(body.progressPct) || 0)),
      totalEpisodes: body.totalEpisodes ? Number(body.totalEpisodes) : null,
      completedAt: completed ? new Date() : null,
      lastPlayedAt: new Date(),
    },
    update: {
      title: String(body.title) || undefined,
      posterUrl: (body.posterUrl as string) || undefined,
      backdropUrl: (body.backdropUrl as string) || undefined,
      season,
      episode,
      episodeTitle: (body.episodeTitle as string) || undefined,
      state,
      progressPct: Math.min(100, Math.max(0, Number(body.progressPct) || 0)),
      totalEpisodes: body.totalEpisodes ? Number(body.totalEpisodes) : undefined,
      completedAt: completed ? new Date() : null,
      lastPlayedAt: new Date(),
    },
  });

  return NextResponse.json({ entry });
}

/** GET — this viewer's tracked titles. */
export async function GET() {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in" }, { status: 401 });
  }

  const entries = await prisma.watchEntry.findMany({
    where: { userId: user.id },
    orderBy: { lastPlayedAt: "desc" },
  });

  const current =
    entries.find((e) => e.state === "WATCHING") ?? entries.find((e) => e.state !== "COMPLETED");

  return NextResponse.json({ entries, current });
}

/** DELETE ?id=… — drop a tracked title. */
export async function DELETE(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in" }, { status: 401 });
  }
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  await prisma.watchEntry.deleteMany({ where: { id, userId: user.id } });
  return NextResponse.json({ ok: true });
}
