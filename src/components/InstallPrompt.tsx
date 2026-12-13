"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const installedHandler = () => setInstalled(true);

    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("appinstalled", installedHandler);

    if (window.matchMedia("(display-mode: standalone)").matches) {
      setInstalled(true);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installedHandler);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setDeferredPrompt(null);
  }, [deferredPrompt]);

  if (installed || dismissed || !deferredPrompt) return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 z-[60] mx-auto max-w-[420px] lg:bottom-6 lg:left-auto lg:right-6">
      <div className="brand-surface flex items-center gap-3 rounded-2xl p-4 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://res.cloudinary.com/lgj7uixu/image/upload/w_80,h_80,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png"
          alt=""
          className="h-11 w-11 shrink-0 object-contain"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium text-bright">Install ToonsWorld</p>
          <p className="mt-0.5 text-[12px] text-dimmer">
            Get the app for a faster experience
          </p>
        </div>
        <button
          onClick={install}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-signal via-[#d962ff] to-accent px-3.5 py-2 text-[12px] font-medium text-white shadow-lg"
        >
          <Download size={13} /> Install
        </button>
        <button
          onClick={() => setDismissed(true)}
          className="rounded-lg p-1.5 text-dimmer hover:text-bright"
          aria-label="Dismiss"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
