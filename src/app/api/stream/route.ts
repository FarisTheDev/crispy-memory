import { NextResponse } from "next/server";
import { resolveEpisodeStream, searchStreams, pickHindiStream, STREAM_API_BASE } from "@/lib/animeApi";
import { probeStreams, keepPlayable } from "@/lib/streamProbe";

/**
 * Resolves a title + season + episode into playable Hindi servers.
 *
 * Every server from the ToonsWorld API is verified on the server before it
 * reaches the browser: dead links are dropped, and the player only lists
 * servers that were confirmed to serve a player or a video file.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}) as Record<string, unknown>);
  const title = String(body.title || "").trim();
  const season = Number(body.season) || 1;
  const episode = Number(body.episode) || 1;

  if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });

  try {
    const result = await resolveEpisodeStream({ title, season, episode });

    if (!result.ok) {
      return NextResponse.json({ ...result, source: STREAM_API_BASE });
    }

    /* Servers known to be problematic with popups or poor performance */
    const BLOCKED_SERVERS = ["animedekho", "cloudy", "abyssplayer", "filelions"];

    const cleanStreams = (result.streams ?? []).filter(
      (s) =>
        !BLOCKED_SERVERS.some(
          (b) =>
            s.link.toLowerCase().includes(b) ||
            s.server.toLowerCase().includes(b)
        )
    );

    const probed = await probeStreams(cleanStreams);
    const { playable, verified, dropped } = keepPlayable(probed);

    /* Prioritize the 'Play' server if verified, otherwise use Hindi-first logic. */
    let chosen: any = playable.find(
      (s) =>
        s.server.toLowerCase() === "play" && s.probe.status === "alive"
    );

    if (!chosen) {
      chosen = pickHindiStream(
        playable.length ? playable : cleanStreams
      );
    }

    return NextResponse.json({
      ...result,
      streams: playable.map(({ probe, ...s }) => ({
        ...s,
        verified: probe.status === "alive",
      })),
      chosen,
      verified,
      droppedDead: dropped + ((result.streams ?? []).length - cleanStreams.length),
      source: STREAM_API_BASE,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Stream lookup failed",
        source: STREAM_API_BASE,
      },
      { status: 502 },
    );
  }
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") || "";
  if (!q) return NextResponse.json({ error: "q required" }, { status: 400 });
  const res = await searchStreams(q);
  if (!res.ok)
    return NextResponse.json({ error: res.message, source: STREAM_API_BASE }, { status: 502 });
  return NextResponse.json({ ...res.data, source: STREAM_API_BASE, route: res.path });
}
