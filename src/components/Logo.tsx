"use client";

import Link from "next/link";

const LOGO_SM =
  "https://res.cloudinary.com/lgj7uixu/image/upload/w_80,h_80,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png";

const LOGO_LG =
  "https://res.cloudinary.com/lgj7uixu/image/upload/w_400,h_400,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png";

export function Mark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <img
      src={LOGO_SM}
      alt="TW"
      className={`${className} object-contain`}
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.opacity = "0.3";
      }}
    />
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="ToonsWorld home">
      <img
        src={LOGO_SM}
        alt="ToonsWorld"
        className="h-9 w-9 object-contain drop-shadow-[0_4px_14px_rgba(100,225,255,0.18)]"
      />
      {!compact && (
        <span className="brand-wordmark text-[20px] font-bold tracking-[-0.02em] sm:text-[22px]">
          ToonsWorld
        </span>
      )}
    </Link>
  );
}

export function LogoFull({ className = "h-16" }: { className?: string }) {
  return (
    <img
      src={LOGO_LG}
      alt="ToonsWorld"
      className={`${className} object-contain`}
    />
  );
}
