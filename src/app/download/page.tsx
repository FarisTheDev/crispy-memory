import type { Metadata } from "next";
import Link from "next/link";
import { Monitor, Smartphone, Globe, ChevronRight, Shield, Zap, Check } from "lucide-react";
import { DownloadBtn } from "@/components/DownloadButtons";

export const metadata: Metadata = {
  title: "Download",
  description: "Get the ToonsWorld app for Android or Windows. Real standalone apps.",
};

const LOGO =
  "https://res.cloudinary.com/lgj7uixu/image/upload/w_320,h_320,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png";

// Direct permanent Cloudinary link for Android project
const ANDROID_URL = "https://res.cloudinary.com/lgj7uixu/raw/upload/v1797164812/toonsworld/android-project";
// Served from this domain — same-origin download, always works
const WINDOWS_URL = "/downloads/ToonsWorld-Windows.zip";

export default function DownloadPage() {
  return (
    <div className="min-h-screen">
      <div className="relative overflow-hidden border-b border-white/5">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_15%,rgba(104,229,255,0.16),transparent_26%),radial-gradient(circle_at_75%_20%,rgba(255,78,166,0.14),transparent_22%)]" />
        <div className="relative mx-auto max-w-[960px] px-5 py-14 text-center sm:px-8 sm:py-20">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={LOGO}
            alt="ToonsWorld"
            className="mx-auto mb-6 h-20 w-20 object-contain drop-shadow-[0_8px_24px_rgba(100,225,255,0.2)] sm:h-24 sm:w-24"
          />
          <h1 className="text-[clamp(2.2rem,5.5vw,3.8rem)] font-semibold leading-[0.96] tracking-[-0.04em] text-bright">
            Get ToonsWorld
          </h1>
          <p className="mx-auto mt-4 max-w-[44ch] text-[14.5px] leading-relaxed text-dim">
            Real standalone apps for your devices.
          </p>
        </div>
      </div>

      <div className="mx-auto -mt-4 grid max-w-[960px] gap-4 px-5 sm:grid-cols-3 sm:px-8">
        {/* Android */}
        <div className="brand-surface flex flex-col rounded-[24px] p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5">
            <Smartphone size={22} className="text-signal" />
          </span>
          <h2 className="mt-3 text-[16px] font-semibold text-bright">Android</h2>
          <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-dimmer">
            Native app project. Supports Android 4.4 KitKat through Android 14+.
          </p>
          <div className="mt-4 space-y-2">
            <DownloadBtn href={ANDROID_URL} label="Download project" variant="signal" />
            <p className="text-[10.5px] text-dimmer">ZIP · Open in Android Studio</p>
          </div>
        </div>

        {/* Windows */}
        <div className="brand-surface flex flex-col rounded-[24px] p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5">
            <Monitor size={22} className="text-accent" />
          </span>
          <h2 className="mt-3 text-[16px] font-semibold text-bright">Windows</h2>
          <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-dimmer">
            Standalone desktop app. Works on Windows 7, 8.1, 10, and 11.
          </p>
          <div className="mt-4 space-y-2">
            <DownloadBtn href={WINDOWS_URL} label="Download for Windows" variant="accent" />
            <p className="text-[10.5px] text-dimmer">
              ZIP · 67 MB · Unzip and run ToonsWorld.exe
            </p>
          </div>
        </div>

        {/* Browser */}
        <div className="brand-surface flex flex-col rounded-[24px] p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5">
            <Globe size={22} className="text-tape" />
          </span>
          <h2 className="mt-3 text-[16px] font-semibold text-bright">Browser</h2>
          <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-dimmer">
            Use ToonsWorld directly in any browser — always up to date.
          </p>
          <div className="mt-4">
            <Link
              href="/"
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[12.5px] font-medium text-bright transition-colors hover:border-white/20"
            >
              Open ToonsWorld <ChevronRight size={13} />
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[960px] px-5 py-14 sm:px-8">
        <h2 className="text-center text-[20px] font-semibold tracking-[-0.02em] text-bright">
          Installation
        </h2>

        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          <div className="brand-surface rounded-[20px] p-5">
            <div className="flex items-center gap-2">
              <Monitor size={16} className="text-accent" />
              <h3 className="text-[14px] font-medium text-bright">Windows</h3>
            </div>
            <ol className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-dim">
              <li className="flex gap-2.5">
                <span className="shrink-0 font-mono text-[10px] text-accent">1</span>
                Click &quot;Get Windows App&quot; above to open the download page
              </li>
              <li className="flex gap-2.5">
                <span className="shrink-0 font-mono text-[10px] text-accent">2</span>
                Download the .exe file
              </li>
              <li className="flex gap-2.5">
                <span className="shrink-0 font-mono text-[10px] text-accent">3</span>
                Run it — if Windows warns you, click &quot;More info&quot; → &quot;Run anyway&quot;
              </li>
            </ol>
          </div>

          <div className="brand-surface rounded-[20px] p-5">
            <div className="flex items-center gap-2">
              <Smartphone size={16} className="text-signal" />
              <h3 className="text-[14px] font-medium text-bright">Android</h3>
            </div>
            <ol className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-dim">
              <li className="flex gap-2.5">
                <span className="shrink-0 font-mono text-[10px] text-signal">1</span>
                Download the project ZIP
              </li>
              <li className="flex gap-2.5">
                <span className="shrink-0 font-mono text-[10px] text-signal">2</span>
                Open it in Android Studio
              </li>
              <li className="flex gap-2.5">
                <span className="shrink-0 font-mono text-[10px] text-signal">3</span>
                Connect your phone and click &quot;Run&quot;
              </li>
            </ol>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-6">
          {[
            { icon: Zap, text: "No browser needed" },
            { icon: Shield, text: "Runs standalone" },
            { icon: Check, text: "Real native app" },
          ].map((f) => (
            <span key={f.text} className="flex items-center gap-2 text-[12.5px] text-dim">
              <f.icon size={14} className="text-accent" />
              {f.text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
