import { Wordmark } from "@/components/Logo";
import { WifiOff } from "lucide-react";

export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-6 px-6 text-center">
      <Wordmark />
      <WifiOff size={40} className="text-dimmer" />
      <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-bright">
        You&apos;re offline
      </h1>
      <p className="max-w-[38ch] text-[14.5px] leading-relaxed text-dim">
        Check your connection and try again. Your watchlist will be here when you&apos;re back.
      </p>
    </div>
  );
}
