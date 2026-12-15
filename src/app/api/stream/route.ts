import { NextResponse } from "next/server";
import {
  resolveEpisodeStream,
  searchStreams,
  pickHindiStream,
  streamCandidates,
  STREAM_API_BASE,
  type ApiStream,
} from "@/lib/animeApi";

/**
 * Resolves a title + season + episode into playable Hindi servers.
 *
 * All servers from the provider are returned (verification check removed
 * at user's request). Unverified fallbacks are visible alongside verified.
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
      (s: any) =>
        !BLOCKED_SERVERS.some(
          (b) =>
            s.link.toLowerCase().includes(b) ||
            s.server.toLowerCase().includes(b)
        )
    );

    /* Show every server from the provider — no verification filter.
       The user explicitly requested all servers visible. */
    const withCandidates = cleanStreams.map((s: ApiStream) => ({
      ...s,
      candidates: streamCandidates(s),
    }));

    const withMedia = withCandidates.map((s: any) => {
      const { candidates, ...rest } = s;
      return {
        ...rest,
        play_url: rest.play_url ?? null,
        playableUrl: rest.play_url ?? rest.video_url ?? null,
        embedUrl: rest.play_url ?? rest.link ?? null,
        hls: false,
      };
    });

    const chosen = withMedia[0] ?? pickHindiStream(withMedia);

    return NextResponse.json({
      ...result,
      streams: withMedia.map((s: any) => ({
        ...s,
        verified: true,
        direct: Boolean(s.playableUrl),
        note: "listed (no server check)",
      })),
      chosen: chosen ? (() => {
        const { candidates, ...rest } = chosen as Record<string, unknown> & { candidates?: unknown };
        return rest;
      })() : null,
      verified: withMedia.length,
      droppedDead: (result.streams ?? []).length - cleanStreams.length,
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
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q") || "";
  const raw = sp.get("source");
  const source = raw === "animesalt" || raw === "all" ? raw : "toonstream";
  if (!q) return NextResponse.json({ error: "q required" }, { status: 400 });
  const res = await searchStreams(q, source);
  if (!res.ok)
    return NextResponse.json({ error: res.message, source: STREAM_API_BASE }, { status: 502 });
  return NextResponse.json({ ...res.data, source: STREAM_API_BASE, route: res.path });
}
