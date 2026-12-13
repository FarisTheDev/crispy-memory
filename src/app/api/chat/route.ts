import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const selectUser = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  role: true,
  online: true,
} as const;

function pairKey(a: string, b: string) {
  return a < b ? [a, b] : [b, a];
}

/**
 * GET            → every conversation with its last message
 * GET ?user=name → one thread (created lazily; only friends may talk)
 * POST { to, body } → send a DM
 */
export async function GET(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to chat" }, { status: 401 });
  }

  const url = new URL(req.url);
  const other = url.searchParams.get("user")?.trim().toLowerCase();

  if (!other) {
    const conversations = await prisma.conversation.findMany({
      where: { OR: [{ userAId: user.id }, { userBId: user.id }] },
      include: {
        userA: { select: selectUser },
        userB: { select: selectUser },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { lastMessageAt: "desc" },
    });

    const rows = conversations.map((c) => {
      const them = c.userAId === user.id ? c.userB : c.userA;
      return {
        id: c.id,
        peer: them,
        last: c.messages[0] ?? null,
        lastMessageAt: c.lastMessageAt,
      };
    });

    return NextResponse.json({ conversations: rows });
  }

  const target = await prisma.user.findUnique({ where: { username: other } });
  if (!target) return NextResponse.json({ error: "No such user" }, { status: 404 });
  if (target.id === user.id)
    return NextResponse.json({ error: "You can't DM yourself" }, { status: 400 });

  const areFriends = await prisma.friendRequest.findFirst({
    where: {
      state: "ACCEPTED",
      OR: [
        { requesterId: user.id, addresseeId: target.id },
        { requesterId: target.id, addresseeId: user.id },
      ],
    },
  });
  if (!areFriends)
    return NextResponse.json(
      { error: `You and @${target.username} aren't friends yet`, code: "NOT_FRIENDS" },
      { status: 403 },
    );

  const [a, b] = pairKey(user.id, target.id);
  let conversation = await prisma.conversation.findUnique({
    where: { userAId_userBId: { userAId: a, userBId: b } },
  });
  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: { userAId: a, userBId: b },
    });
  }

  const messages = await prisma.message.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "asc" },
    take: 200,
    include: { sender: { select: selectUser } },
  });

  await prisma.message.updateMany({
    where: { conversationId: conversation.id, senderId: { not: user.id }, readAt: null },
    data: { readAt: new Date() },
  });

  return NextResponse.json({ conversation, peer: target, messages });
}

export async function POST(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to chat" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}) as { to?: string; body?: string });
  const text = (body.body || "").trim().slice(0, 2000);
  const to = (body.to || "").trim().toLowerCase();

  if (!to || !text)
    return NextResponse.json({ error: "Recipient and message are required" }, { status: 400 });

  const target = await prisma.user.findUnique({ where: { username: to } });
  if (!target) return NextResponse.json({ error: "No such user" }, { status: 404 });

  const areFriends = await prisma.friendRequest.findFirst({
    where: {
      state: "ACCEPTED",
      OR: [
        { requesterId: user.id, addresseeId: target.id },
        { requesterId: target.id, addresseeId: user.id },
      ],
    },
  });
  if (!areFriends)
    return NextResponse.json({ error: "You can only DM friends" }, { status: 403 });

  const [a, b] = pairKey(user.id, target.id);
  let conversation = await prisma.conversation.findUnique({
    where: { userAId_userBId: { userAId: a, userBId: b } },
  });
  if (!conversation)
    conversation = await prisma.conversation.create({ data: { userAId: a, userBId: b } });

  const message = await prisma.message.create({
    data: { conversationId: conversation.id, senderId: user.id, body: text },
    include: { sender: { select: selectUser } },
  });

  await prisma.conversation.update({
    where: { id: conversation.id },
    data: { lastMessageAt: new Date() },
  });

  await prisma.notification.create({
    data: {
      userId: target.id,
      actorId: user.id,
      type: "DM",
      title: `New message from ${user.displayName}`,
      body: text.slice(0, 120),
      href: `/chat?user=${user.username}`,
    },
  });

  return NextResponse.json({ message }, { status: 201 });
}
