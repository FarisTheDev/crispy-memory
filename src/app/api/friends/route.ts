import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, requireUser } from "@/lib/auth";

/** GET ?q= — search accounts by username / display name. */
export async function GET(req: Request) {
  const viewer = await getCurrentUser();
  const q = new URL(req.url).searchParams.get("q")?.trim().toLowerCase() || "";

  if (!q) return NextResponse.json({ results: [] });

  const users = await prisma.user.findMany({
    where: {
      OR: [
        { username: { contains: q, mode: "insensitive" } },
        { displayName: { contains: q, mode: "insensitive" } },
      ],
    },
    take: 20,
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarUrl: true,
      role: true,
      online: true,
    },
  });

  const pairs = viewer
    ? await prisma.friendRequest.findMany({
        where: {
          OR: [
            { requesterId: viewer.id, addresseeId: { in: users.map((u) => u.id) } },
            { addresseeId: viewer.id, requesterId: { in: users.map((u) => u.id) } },
          ],
        },
      })
    : [];

  const results = users.map((u) => {
    const rel = pairs.find(
      (p) =>
        (p.requesterId === viewer?.id && p.addresseeId === u.id) ||
        (p.addresseeId === viewer?.id && p.requesterId === u.id),
    );
    return {
      ...u,
      self: viewer?.id === u.id,
      relation: rel
        ? { state: rel.state, outgoing: rel.requesterId === viewer?.id }
        : null,
    };
  });

  return NextResponse.json({ results });
}

/** POST { username } — send a friend request (never to yourself). */
export async function POST(req: Request) {
  let viewer;
  try {
    viewer = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to add friends" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}) as { username?: string });
  const username = (body.username || "").trim().toLowerCase();
  if (!username) return NextResponse.json({ error: "username required" }, { status: 400 });

  const target = await prisma.user.findUnique({ where: { username } });
  if (!target) return NextResponse.json({ error: "No account with that username" }, { status: 404 });
  if (target.id === viewer.id)
    return NextResponse.json({ error: "You can't add yourself" }, { status: 400 });

  const existing = await prisma.friendRequest.findFirst({
    where: {
      OR: [
        { requesterId: viewer.id, addresseeId: target.id },
        { requesterId: target.id, addresseeId: viewer.id },
      ],
    },
  });

  if (existing) {
    if (existing.state === "ACCEPTED")
      return NextResponse.json({ error: "Already friends" }, { status: 409 });
    if (existing.state === "PENDING")
      return NextResponse.json({ error: "Request already pending" }, { status: 409 });

    const revived = await prisma.friendRequest.update({
      where: { id: existing.id },
      data: { requesterId: viewer.id, addresseeId: target.id, state: "PENDING", respondedAt: null },
    });
    return NextResponse.json({ request: revived });
  }

  const request = await prisma.friendRequest.create({
    data: { requesterId: viewer.id, addresseeId: target.id },
  });

  await prisma.notification.create({
    data: {
      userId: target.id,
      actorId: viewer.id,
      type: "FRIEND_REQUEST",
      title: `${viewer.displayName} sent you a friend request`,
      body: `@${viewer.username} wants to add you on ToonsWorld.`,
      href: "/inbox",
      data: { requestId: request.id },
    },
  });

  return NextResponse.json({ request }, { status: 201 });
}

/** PATCH { id, action: accept | decline | cancel | remove } */
export async function PATCH(req: Request) {
  let viewer;
  try {
    viewer = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}) as { id?: string; action?: string });
  const { id, action } = body;
  if (!id || !action) return NextResponse.json({ error: "id and action required" }, { status: 400 });

  const request = await prisma.friendRequest.findUnique({ where: { id } });
  if (!request) return NextResponse.json({ error: "Request not found" }, { status: 404 });

  const isAddressee = request.addresseeId === viewer.id;
  const isRequester = request.requesterId === viewer.id;
  if (!isAddressee && !isRequester)
    return NextResponse.json({ error: "Not your request" }, { status: 403 });

  if (action === "accept" && isAddressee) {
    const updated = await prisma.friendRequest.update({
      where: { id },
      data: { state: "ACCEPTED", respondedAt: new Date() },
    });
    await prisma.notification.create({
      data: {
        userId: request.requesterId,
        actorId: viewer.id,
        type: "FRIEND_ACCEPTED",
        title: `${viewer.displayName} accepted your request`,
        body: `You and @${viewer.username} are now friends.`,
        href: `/profile/${viewer.username}`,
      },
    });
    return NextResponse.json({ request: updated });
  }

  if (action === "decline" && isAddressee) {
    const updated = await prisma.friendRequest.update({
      where: { id },
      data: { state: "DECLINED", respondedAt: new Date() },
    });
    return NextResponse.json({ request: updated });
  }

  if (action === "cancel" && isRequester) {
    await prisma.friendRequest.delete({ where: { id } });
    return NextResponse.json({ request: null });
  }

  if (action === "remove" && (isAddressee || isRequester)) {
    await prisma.friendRequest.delete({ where: { id } });
    return NextResponse.json({ request: null });
  }

  return NextResponse.json({ error: "That action isn't allowed here" }, { status: 400 });
}


