import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { Wordmark } from "@/components/Logo";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to ToonsWorld.",
};

export default async function LoginPage() {
  const user = await getCurrentUser().catch(() => null);
  if (user) redirect("/");

  return (
    <div className="relative min-h-[calc(100vh-64px)] overflow-hidden">
      <div className="absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_15%,rgba(104,229,255,0.2),transparent_22%),radial-gradient(circle_at_82%_18%,rgba(255,78,166,0.18),transparent_20%)]" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://s4.anilist.co/file/anilistcdn/media/anime/banner/1735.jpg"
          alt=""
          className="h-full w-full object-cover object-[62%_25%] opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-chassis via-chassis/90 to-chassis/45" />
        <div className="absolute inset-0 bg-gradient-to-t from-chassis via-transparent to-chassis/60" />
      </div>

      <div className="relative mx-auto grid min-h-[calc(100vh-64px)] max-w-[1320px] items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_440px]">
        <div className="max-w-[600px]">
          <Wordmark />
          <h1 className="mt-10 text-[clamp(2.8rem,6vw,5rem)] font-semibold leading-[0.94] tracking-[-0.05em] text-bright">
            Welcome back.
          </h1>
          <p className="mt-4 max-w-[44ch] text-[14.5px] leading-relaxed text-dim">
            Pick up where you left off, update your list and jump back into the next episode.
          </p>
        </div>

        <div className="brand-surface rounded-[32px] p-6 shadow-[0_40px_90px_-46px_rgba(0,0,0,0.95)] sm:p-7">
          <AuthForm mode="login" />
        </div>
      </div>
    </div>
  );
}
