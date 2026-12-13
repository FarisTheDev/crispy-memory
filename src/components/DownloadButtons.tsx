"use client";

import { Download } from "lucide-react";

export function DownloadBtn({
  href,
  label,
  variant = "signal",
}: {
  href: string;
  label: string;
  variant?: "signal" | "accent";
}) {
  const gradient =
    variant === "accent"
      ? "from-accent/90 via-[#8b5cf6] to-signal/90"
      : "from-signal via-[#d962ff] to-accent";

  const shadow =
    variant === "accent"
      ? "shadow-[0_12px_28px_-14px_rgba(104,229,255,0.4)]"
      : "shadow-[0_12px_28px_-14px_rgba(255,78,166,0.5)]";

  return (
    <a
      href={href}
      className={`flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r ${gradient} px-4 py-3 text-[12.5px] font-semibold text-white ${shadow} transition-transform hover:-translate-y-0.5`}
    >
      <Download size={14} />
      {label}
    </a>
  );
}
