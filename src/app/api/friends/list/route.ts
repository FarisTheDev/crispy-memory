import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

/** Accepted friends of the signed-in user. */
export async function GET() {
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in" }, { status: 401 });
  }

  const requests = await prisma.friendRequest.findMany({
    where: {
      state: "ACCEPTED",
      OR: [{ requesterId: user.id }, { addresseeId: user.id }],
    },
    include: {
      requester: {
        select: { id: true, username: true, displayName: true, avatarUrl: true, role: true, online: true },
      },
      addressee: {
        select: { id: true, username: true, displayName: true, avatarUrl: true, role: true, online: true },
      },
    },
    orderBy: { respondedAt: "desc" },
  });

  const friends = requests.map((r) =>
    r.requesterId === user.id ? r.addressee : r.requester,
  );

  return NextResponse.json({ friends, requestIds: requests.map((r) => r.id) });
}
