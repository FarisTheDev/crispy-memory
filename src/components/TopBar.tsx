"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, LogIn, LogOut, Search, Sparkles } from "lucide-react";
import { Img } from "@/components/Img";
import { Wordmark } from "@/components/Logo";
import type { SafeUser } from "@/lib/auth";

export function TopBar({ user, unread = 0 }: { user: SafeUser | null; unread?: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");

  useEffect(() => setQ(""), [pathname]);

  if (pathname === "/login") return null;

  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-chassis/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-4 sm:px-6">
        <div className="min-w-0 shrink-0">
          <Wordmark compact={false} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!q.trim()) return;
            router.push(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
          className="brand-surface ml-auto hidden h-11 w-full max-w-[440px] items-center gap-2 rounded-2xl px-3 sm:flex"
        >
          <Search size={15} className="shrink-0 text-dimmer" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search anime"
            className="w-full bg-transparent text-[13.5px] text-bright outline-none placeholder:text-dimmer"
          />
          <kbd className="rounded-md border border-line/80 px-1.5 py-0.5 font-mono text-[9px] text-dimmer">
            /
          </kbd>
        </form>

        <div className="ml-auto flex items-center gap-1.5 sm:ml-0">
          <Link
            href="/search"
            className="rounded-xl p-2 text-dim transition-colors hover:bg-panel/70 hover:text-bright sm:hidden"
            aria-label="Search"
          >
            <Search size={18} />
          </Link>

          {user ? (
            <>
              <Link
                href="/inbox"
                className="relative rounded-xl p-2 text-dim transition-colors hover:bg-panel/70 hover:text-bright"
                aria-label="Inbox"
              >
                <Bell size={18} />
                {unread > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-signal px-1 font-mono text-[8px] font-semibold text-white shadow-[0_0_20px_rgba(255,78,166,0.45)]">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </Link>

              <Link
                href={`/profile/${user.username}`}
                className="brand-surface ml-1 flex items-center gap-2 rounded-2xl py-1 pl-1 pr-2.5 transition-all hover:border-line-bright"
              >
                <span className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-chassis">
                  <Img src={user.avatarUrl} alt={user.displayName} className="h-full w-full object-cover" />
                </span>
                <span className="hidden max-w-[120px] truncate text-[12.5px] text-bright md:block">
                  {user.displayName}
                </span>
                {user.role === "OWNER" && (
                  <span className="hidden rounded-full bg-white/8 px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.14em] text-accent sm:block">
                    Owner
                  </span>
                )}
              </Link>

              <form action="/api/auth/logout" method="post" className="hidden sm:block">
                <button
                  type="submit"
                  className="rounded-xl p-2 text-dimmer transition-colors hover:bg-panel/70 hover:text-signal"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={17} />
                </button>
              </form>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2 text-[12.5px] font-medium text-chassis transition-transform hover:-translate-y-0.5"
            >
              <Sparkles size={14} />
              Sign in
            </Link>
          )}

          {!user && (
            <Link
              href="/login"
              className="hidden items-center gap-2 rounded-2xl bg-signal px-4 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-signal-soft sm:inline-flex"
            >
              <LogIn size={14} />
              Join
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
