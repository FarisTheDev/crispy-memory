import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChatClient } from "@/components/ChatClient";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect("/login");

  return (
    <div className="min-h-screen px-5 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          
          <h1 className="display text-[clamp(2.6rem,6vw,4rem)] text-bright">Chat</h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="micro">signed in as @{user.username}</span>

        </div>
      </div>

      <ChatClient
        me={{
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          role: user.role,
          online: user.online,
        }}
      />
    </div>
  );
}
