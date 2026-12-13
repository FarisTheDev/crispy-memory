import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, requireUser } from "@/lib/auth";

/** PATCH — edit display name, bio, avatar, banner, location, favourite. */
export async function PATCH(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to edit your profile" }, { status: 401 });
  }

  let body: Record<string, string | undefined>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const data: Record<string, string | null> = {};
  if (typeof body.displayName === "string") {
    const name = body.displayName.trim();
    if (name.length < 2 || name.length > 40)
      return NextResponse.json({ error: "Display name must be 2–40 characters" }, { status: 400 });
    data.displayName = name;
  }
  if (typeof body.bio === "string") data.bio = body.bio.slice(0, 400);
  if (typeof body.location === "string") data.location = body.location.slice(0, 60);
  if (typeof body.favoriteAnime === "string") data.favoriteAnime = body.favoriteAnime.slice(0, 80);
  if (typeof body.avatarUrl === "string") data.avatarUrl = body.avatarUrl || null;
  if (typeof body.bannerUrl === "string") data.bannerUrl = body.bannerUrl || null;

  const updated = await prisma.user.update({ where: { id: user.id }, data });
  const { passwordHash: _h, ...safe } = updated;
  return NextResponse.json({ user: safe });
}

/** GET — public profile payload for /profile/[username]. */
export async function GET(req: Request) {
  const username = new URL(req.url).searchParams.get("username")?.toLowerCase();
  if (!username) return NextResponse.json({ error: "username required" }, { status: 400 });

  const viewer = await getCurrentUser();

  const user = await prisma.user.findUnique({
    where: { username },
    include: {
      watchEntries: { orderBy: { lastPlayedAt: "desc" } },
      groupMemberships: { include: { group: true }, orderBy: { joinedAt: "desc" } },
      _count: { select: { sentRequests: true, receivedRequests: true } },
    },
  });

  if (!user) return NextResponse.json({ error: "No such user" }, { status: 404 });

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

  const { passwordHash: _h, ...safe } = user;

  return NextResponse.json({
    user: safe,
    isSelf: viewer?.id === user.id,
    friendship: friendship
      ? {
          id: friendship.id,
          state: friendship.state,
          outgoing: friendship.requesterId === viewer?.id,
        }
      : null,
  });
}
