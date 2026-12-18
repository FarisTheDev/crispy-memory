import { NextResponse } from "next/server";
import {
  resolveEpisodeStream,
  searchToon,
  TOON_API_BASE,
} from "@/lib/toonStreamApi";

export const dynamic = "force-dynamic";
/* Cold starts + retries against the scraper API (search → episode → embed
   resolution) can stack up; give the route room before Vercel cuts it. */
export const maxDuration = 30;

/**
 * Resolves a title + season + episode into playable ToonStream servers.
 *
 * Fully remapped to the got-scraping ToonStream API — every lookup is
 * retried client-side (3 attempts, backoff) before giving up.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}) as Record<string, unknown>);
  const title = String(body.title || "").trim();
  const season = Number(body.season) || 1;
  const episode = Number(body.episode) || 1;
  const mediaType = body.mediaType === "movie" ? "movie" : "tv";
  const year = Number(body.year) || undefined;

  if (!title) return NextResponse.json({ error: "title is required" }, { status: 400 });

  try {
    const result = await resolveEpisodeStream({ title, season, episode, mediaType, year });

    if (!result.ok) {
      return NextResponse.json({ ...result, source: TOON_API_BASE });
    }

    return NextResponse.json({
      ...result,
      /* How many servers actually passed the backend probe. */
      verified: result.streams.filter((s) => s.verified).length,
      source: TOON_API_BASE,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Stream lookup failed",
        source: TOON_API_BASE,
      },
      { status: 502 },
    );
  }
}

/** Search proxy — the search page calls searchToon() directly; this stays
 *  for API consumers and quick curl checks. */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q") || "";
  const page = Number(sp.get("page")) || 1;
  if (!q) return NextResponse.json({ error: "q required" }, { status: 400 });

  const res = await searchToon(q, { page });
  if (!res.ok) {
    return NextResponse.json({ error: res.message, source: TOON_API_BASE }, { status: 502 });
  }
  return NextResponse.json({ ...res.data, source: TOON_API_BASE, route: res.path });
}
