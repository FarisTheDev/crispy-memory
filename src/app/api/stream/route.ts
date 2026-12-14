import { NextResponse } from "next/server";
import {
  resolveEpisodeStream,
  searchStreams,
  pickHindiStream,
  streamCandidates,
  STREAM_API_BASE,
} from "@/lib/animeApi";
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

    /* Candidate order comes straight from the API docs: the player proxy
       (play_url) first, then any resolved video_url, then the raw link.
       Probing play_url rather than link is what makes verification reflect
       what the browser will actually load. */
    const withCandidates = cleanStreams.map((s) => ({
      ...s,
      candidates: streamCandidates(s),
    }));

    const probed = await probeStreams(withCandidates);
    const { playable, verified, dropped } = keepPlayable(probed);

    /* A resolved direct URL lets the client play through our own ad-free
       player instead of embedding the provider's ad-serving iframe.
       Otherwise `embedUrl` is the API proxy player the iframe should load. */
    const withMedia = playable.map((s) => {
      const { candidates, ...rest } = s;
      return {
        ...rest,
        /* Both are sent to the client so it never has to guess. */
        play_url: rest.play_url ?? null,
        playableUrl: s.probe.playableUrl,
        embedUrl: s.probe.embedUrl ?? s.play_url ?? null,
        hls: s.probe.hls ?? false,
      };
    });

    /* Prioritize a server we both verified *and* resolved to real media,
       then the 'Play' server, then Hindi-first order. */
    let chosen: any =
      withMedia.find((s) => s.probe.status === "alive" && s.playableUrl) ??
      withMedia.find((s) => s.server.toLowerCase() === "play" && s.probe.status === "alive");

    if (!chosen) {
      chosen = pickHindiStream(withMedia.length ? withMedia : cleanStreams);
    }

    return NextResponse.json({
      ...result,
      streams: withMedia.map(({ probe, ...s }) => ({
        ...s,
        verified: probe.status === "alive",
        /* Surfaced so the UI can be honest about what it is showing. */
        direct: Boolean(s.playableUrl),
        note: probe.reason,
      })),
      chosen: chosen
        ? (() => {
            const { probe, ...rest } = chosen as { probe?: unknown } & Record<string, unknown>;
            return rest;
          })()
        : null,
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
