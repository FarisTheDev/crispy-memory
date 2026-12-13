"use client";

const LOGO =
  "https://res.cloudinary.com/lgj7uixu/image/upload/w_160,h_160,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png";

export function LoadingScreen({ text }: { text?: string }) {
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-chassis">
      <img
        src={LOGO}
        alt="ToonsWorld"
        className="h-20 w-20 object-contain animate-pulse"
      />
      <div className="relative h-8 w-8">
        <svg className="h-8 w-8 animate-spin" viewBox="0 0 32 32" fill="none">
          <circle
            cx="16"
            cy="16"
            r="13"
            stroke="url(#spinner-grad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="60 20"
          />
          <defs>
            <linearGradient id="spinner-grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
              <stop stopColor="#ff4ea6" />
              <stop offset="0.5" stopColor="#c985ff" />
              <stop offset="1" stopColor="#68e5ff" />
            </linearGradient>
          </defs>
        </svg>
      </div>
      {text && (
        <p className="text-[13px] text-dimmer">{text}</p>
      )}
    </div>
  );
}
