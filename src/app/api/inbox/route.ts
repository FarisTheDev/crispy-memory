import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

/** GET — friend requests (incoming + outgoing) and notifications. */
export async function GET() {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to open your inbox" }, { status: 401 });
  }

  const [incoming, outgoing, notifications] = await Promise.all([
    prisma.friendRequest.findMany({
      where: { addresseeId: user.id, state: "PENDING" },
      include: {
        requester: {
          select: { id: true, username: true, displayName: true, avatarUrl: true, role: true, bio: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.friendRequest.findMany({
      where: { requesterId: user.id, state: "PENDING" },
      include: {
        addressee: {
          select: { id: true, username: true, displayName: true, avatarUrl: true, role: true, bio: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
  ]);

  const unread = notifications.filter((n) => !n.readAt).length;

  return NextResponse.json({ incoming, outgoing, notifications, unread });
}

/** PATCH { all: true } | { ids: [] } — mark notifications read. */
export async function PATCH(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}) as { all?: boolean; ids?: string[] });

  const result = await prisma.notification.updateMany({
    where: {
      userId: user.id,
      readAt: null,
      ...(body.all ? {} : { id: { in: body.ids ?? [] } }),
    },
    data: { readAt: new Date() },
  });

  return NextResponse.json({ updated: result.count });
}


