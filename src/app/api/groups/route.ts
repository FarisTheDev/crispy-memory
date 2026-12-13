import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const MIN_MEMBERS = 2;
const MAX_MEMBERS = 10;

const selectUser = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  role: true,
  online: true,
} as const;

/** GET — groups I belong to, or ?groupId= for one room's message feed. */
export async function GET(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to see groups" }, { status: 401 });
  }

  const groupId = new URL(req.url).searchParams.get("groupId");
  if (groupId) {
    const mine = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: user.id } },
    });
    if (!mine) return NextResponse.json({ error: "Join this group first" }, { status: 403 });

    const [group, messages] = await Promise.all([
      prisma.group.findUnique({
        where: { id: groupId },
        include: {
          owner: { select: selectUser },
          members: { include: { user: { select: selectUser } }, orderBy: { joinedAt: "asc" } },
        },
      }),
      prisma.groupMessage.findMany({
        where: { groupId },
        orderBy: { createdAt: "asc" },
        take: 200,
        include: { sender: { select: selectUser } },
      }),
    ]);
    if (!group) return NextResponse.json({ error: "Group not found" }, { status: 404 });

    return NextResponse.json({
      group: { ...group, myRole: mine.role, memberCount: group.members.length },
      messages,
    });
  }

  const memberships = await prisma.groupMember.findMany({
    where: { userId: user.id },
    include: {
      group: {
        include: {
          owner: { select: selectUser },
          members: { include: { user: { select: selectUser } }, orderBy: { joinedAt: "asc" } },
          messages: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
    },
    orderBy: { joinedAt: "desc" },
  });

  return NextResponse.json({
    groups: memberships.map((m) => ({
      ...m.group,
      myRole: m.role,
      memberCount: m.group.members.length,
      last: m.group.messages[0] ?? null,
    })),
    limits: { min: MIN_MEMBERS, max: MAX_MEMBERS },
  });
}

/**
 * POST — create / send / join / leave.
 * Group size is enforced here as well as in the UI: 2 minimum, 10 maximum,
 * counting the owner.
 */
export async function POST(req: Request) {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}) as Record<string, unknown>);
  const action = String(body.action || "create");

  if (action === "create") {
    const name = String(body.name || "").trim();
    if (name.length < 2 || name.length > 40)
      return NextResponse.json({ error: "Group name must be 2–40 characters" }, { status: 400 });

    const invited = Array.isArray(body.members)
      ? (body.members as string[])
          .map((s) => String(s).trim().toLowerCase())
          .filter((s, i, arr) => s && arr.indexOf(s) === i)
          .slice(0, MAX_MEMBERS)
      : [];

    const total = invited.length + 1;
    if (total < MIN_MEMBERS)
      return NextResponse.json(
        { error: `A group needs at least ${MIN_MEMBERS} people (you + ${MIN_MEMBERS - 1} more)` },
        { status: 400 },
      );
    if (total > MAX_MEMBERS)
      return NextResponse.json(
        { error: `A group can hold at most ${MAX_MEMBERS} people` },
        { status: 400 },
      );

    const found = invited.length
      ? await prisma.user.findMany({ where: { username: { in: invited } } })
      : [];
    const missing = invited.filter((u) => !found.some((f) => f.username === u));
    if (missing.length)
      return NextResponse.json(
        { error: `No account for: ${missing.map((m) => "@" + m).join(", ")}` },
        { status: 404 },
      );

    // Every invitee must actually be a friend of the creator.
    const friendRows = await prisma.friendRequest.findMany({
      where: {
        state: "ACCEPTED",
        OR: [
          { requesterId: user.id, addresseeId: { in: found.map((f) => f.id) } },
          { addresseeId: user.id, requesterId: { in: found.map((f) => f.id) } },
        ],
      },
    });
    const notFriends = found.filter(
      (f) => !friendRows.some((r) => r.requesterId === f.id || r.addresseeId === f.id),
    );
    if (notFriends.length)
      return NextResponse.json(
        {
          error: `You can only add friends: ${notFriends.map((f) => "@" + f.username).join(", ")}`,
        },
        { status: 400 },
      );

    const group = await prisma.group.create({
      data: {
        name,
        description: (body.description as string)?.slice(0, 200) || null,
        ownerId: user.id,
        members: {
          create: [
            { userId: user.id, role: "OWNER" },
            ...found.map((f) => ({ userId: f.id, role: "MEMBER" as const })),
          ],
        },
      },
      include: {
        owner: { select: selectUser },
        members: { include: { user: { select: selectUser } } },
      },
    });

    await prisma.notification.createMany({
      data: found.map((f) => ({
        userId: f.id,
        actorId: user.id,
        type: "GROUP_INVITE",
        title: `${user.displayName} added you to “${name}”`,
        body: "Open Chat to see the room.",
        href: `/chat?group=${group.id}`,
      })),
    });

    return NextResponse.json({ group: { ...group, memberCount: group.members.length } }, { status: 201 });
  }

  if (action === "send") {
    const groupId = String(body.groupId || "");
    const text = String(body.body || "").trim().slice(0, 2000);
    if (!groupId || !text)
      return NextResponse.json({ error: "Group and message are required" }, { status: 400 });

    const member = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: user.id } },
    });
    if (!member) return NextResponse.json({ error: "Join the group first" }, { status: 403 });

    const message = await prisma.groupMessage.create({
      data: { groupId, senderId: user.id, body: text },
      include: { sender: { select: selectUser } },
    });

    const others = await prisma.groupMember.findMany({
      where: { groupId, userId: { not: user.id } },
      select: { userId: true },
    });
    await prisma.notification.createMany({
      data: others.map((o) => ({
        userId: o.userId,
        actorId: user.id,
        type: "GROUP_MESSAGE",
        title: `${user.displayName} posted in a group`,
        body: text.slice(0, 120),
        href: `/chat?group=${groupId}`,
      })),
    });

    return NextResponse.json({ message }, { status: 201 });
  }

  if (action === "join" || action === "leave") {
    const groupId = String(body.groupId || "");
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      include: { _count: { select: { members: true } } },
    });
    if (!group) return NextResponse.json({ error: "Group not found" }, { status: 404 });

    if (action === "leave") {
      if (group.ownerId === user.id)
        return NextResponse.json(
          { error: "You own this group — delete it instead" },
          { status: 400 },
        );
      await prisma.groupMember.deleteMany({ where: { groupId, userId: user.id } });
      return NextResponse.json({ ok: true });
    }

    const already = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: user.id } },
    });
    if (already) return NextResponse.json({ error: "Already in this group" }, { status: 409 });
    if (group._count.members + 1 > MAX_MEMBERS)
      return NextResponse.json({ error: `Groups cap at ${MAX_MEMBERS} people` }, { status: 400 });

    await prisma.groupMember.create({ data: { groupId, userId: user.id } });
    return NextResponse.json({ ok: true });
  }

  if (action === "delete") {
    const groupId = String(body.groupId || "");
    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) return NextResponse.json({ error: "Group not found" }, { status: 404 });
    if (group.ownerId !== user.id)
      return NextResponse.json({ error: "Only the owner can delete a group" }, { status: 403 });
    await prisma.group.delete({ where: { id: groupId } });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: `Unknown action “${action}”` }, { status: 400 });
}
