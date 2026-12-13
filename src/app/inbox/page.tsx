import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { InboxClient } from "@/components/InboxClient";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect("/login");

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

  return (
    <div className="min-h-screen px-5 py-8 sm:px-8">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          
          <h1 className="display text-[clamp(2.6rem,6vw,4rem)] text-bright">Inbox</h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="micro tabular">
            {incoming.length} pending · {unread} unread
          </span>

        </div>
      </div>

      <InboxClient
        initialIncoming={JSON.parse(JSON.stringify(incoming))}
        initialOutgoing={JSON.parse(JSON.stringify(outgoing))}
        initialNotes={JSON.parse(JSON.stringify(notifications))}
        me={user.username}
      />
    </div>
  );
}
