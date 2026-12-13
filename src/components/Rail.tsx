"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  Home,
  Search,
  PlayCircle,
  Inbox,
  MessageSquare,
  User,
  LogIn,
  LogOut,
  Download,
} from "lucide-react";
import type { SafeUser } from "@/lib/auth";
import { Mark } from "@/components/Logo";

const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/search", label: "Search", icon: Search },
  { href: "/watch", label: "Watch", icon: PlayCircle },
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/download", label: "Get App", icon: Download },
];

export function Rail({ user, unread = 0 }: { user: SafeUser | null; unread?: number }) {
  const pathname = usePathname();

  const items = [
    ...NAV,
    user
      ? { href: `/profile/${user.username}`, label: "Profile", icon: User }
      : { href: "/login", label: "Sign in", icon: LogIn },
  ];

  return (
    <>
      <nav className="fixed left-0 top-0 z-50 hidden h-screen w-[82px] flex-col items-center border-r border-white/5 bg-chassis-deep/80 py-4 backdrop-blur-2xl lg:flex">
        <Link
          href="/"
          className="brand-outline mb-6 flex h-12 w-12 items-center justify-center rounded-[18px] transition-transform hover:scale-[1.03]"
          aria-label="ToonsWorld home"
        >
          <Mark className="h-9 w-9" />
        </Link>

        <ul className="flex flex-1 flex-col items-center gap-2">
          {items.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <li key={item.href} className="relative w-full px-2.5">
                <Link
                  href={item.href}
                  className={`group relative flex h-[54px] w-full flex-col items-center justify-center gap-1 rounded-2xl transition-all ${
                    active
                      ? "brand-surface text-bright"
                      : "text-dimmer hover:bg-panel/55 hover:text-bright"
                  }`}
                >
                  <Icon size={17} strokeWidth={1.9} className={active ? "text-accent" : ""} />
                  <span className="micro !text-[8px] !tracking-[0.12em] group-hover:text-inherit">
                    {item.label}
                  </span>
                  {item.label === "Inbox" && unread > 0 && (
                    <span className="absolute right-2 top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-signal px-1 font-mono text-[8px] font-semibold text-white shadow-[0_0_18px_rgba(255,78,166,0.45)]">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId="rail-active"
                      className="absolute -left-2 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-signal to-accent"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>

        {user && (
          <form action="/api/auth/logout" method="post" className="mt-2 w-full px-2.5">
            <button
              type="submit"
              className="flex h-11 w-full flex-col items-center justify-center gap-1 rounded-2xl text-dimmer transition-colors hover:bg-panel/55 hover:text-signal"
              title="Sign out"
            >
              <LogOut size={15} strokeWidth={1.9} />
              <span className="micro !text-[8px] !tracking-[0.12em]">Exit</span>
            </button>
          </form>
        )}
      </nav>

      <nav className="fixed bottom-0 left-0 right-0 z-50 flex border-t border-white/5 bg-chassis-deep/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl lg:hidden">
        {items.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-1 flex-col items-center gap-1 py-2.5 transition-colors ${
                active ? "text-bright" : "text-dimmer"
              }`}
            >
              <Icon size={18} strokeWidth={1.85} className={active ? "text-accent" : ""} />
              <span className="micro !text-[8px] !tracking-[0.1em]">{item.label}</span>
              {active && <span className="absolute top-0 h-[2px] w-9 rounded-b-full bg-gradient-to-r from-signal to-accent" />}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
