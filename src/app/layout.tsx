import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { Bebas_Neue, Space_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Rail } from "@/components/Rail";
import { TopBar } from "@/components/TopBar";
import { PWARegister } from "@/components/PWARegister";
import { InstallPrompt } from "@/components/InstallPrompt";
import { GlobalLoader } from "@/components/GlobalLoader";
import { brandFavicon, brandFavicon32, brandLogo } from "@/lib/cloudinary";

const bebas = Bebas_Neue({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-bebas",
  display: "swap",
});

const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-jet",
  display: "swap",
});

const LOGO = brandLogo();
const FAVICON = brandFavicon();
const FAVICON_32 = brandFavicon32();

export const metadata: Metadata = {
  metadataBase: new URL("https://toonsworld.bond"),
  title: {
    default: "ToonsWorld",
    template: "%s · ToonsWorld",
  },
  description:
    "Watch Hindi-dubbed anime free — stream episodes, track your watchlist, chat with friends. ToonsWorld is the home for Hindi anime fans.",
  keywords: [
    "hindi anime",
    "anime hindi dubbed",
    "watch anime hindi",
    "anime streaming",
    "ToonsWorld",
    "hindi anime online",
    "naruto hindi",
    "jujutsu kaisen hindi",
    "demon slayer hindi",
    "anime watch free",
  ],
  icons: {
    icon: [
      { url: FAVICON_32, sizes: "32x32", type: "image/png" },
      { url: FAVICON, sizes: "192x192", type: "image/png" },
    ],
    apple: { url: FAVICON, sizes: "192x192" },
  },
  openGraph: {
    title: "ToonsWorld — Watch Hindi Anime",
    description:
      "Stream Hindi-dubbed anime free. Track your watchlist, message friends, and join group watch parties.",
    url: "https://toonsworld.bond",
    images: [{ url: LOGO, width: 512, height: 512 }],
    siteName: "ToonsWorld",
    type: "website",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: "ToonsWorld — Watch Hindi Anime",
    description: "Stream Hindi-dubbed anime free with watchlist and group chat.",
    images: [LOGO],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  alternates: {
    canonical: "https://toonsworld.bond",
  },
};

export const viewport: Viewport = {
  themeColor: "#070B18",
  width: "device-width",
  initialScale: 1,
};

async function getLayoutData() {
  try {
    const { getCurrentUser } = await import("@/lib/auth");
    const user = await getCurrentUser();
    if (!user) return { user: null, unread: 0 };
    const { prisma } = await import("@/lib/prisma");
    const unread = await prisma.notification
      .count({ where: { userId: user.id, readAt: null } })
      .catch(() => 0);
    return { user, unread };
  } catch {
    return { user: null, unread: 0 };
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { user, unread } = await getLayoutData();

  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="ToonsWorld" />
      </head>
      <body
        className={`${bebas.variable} ${grotesk.variable} ${jetbrains.variable} grain min-h-screen bg-chassis text-bright`}
      >
        {/* Immediate navigation loader */}
        <div
          id="global-loader"
          style={{ display: "none" }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-chassis/80 backdrop-blur-md"
        >
          <img
            src="https://res.cloudinary.com/lgj7uixu/image/upload/w_120,h_120,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png"
            alt="ToonsWorld"
            className="h-16 w-16 animate-pulse"
          />
          <div className="h-1 w-32 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-full origin-left animate-[sweep_1.5s_infinite] bg-gradient-to-r from-signal via-accent to-signal" />
          </div>
        </div>

        <Suspense fallback={null}>
          <GlobalLoader />
        </Suspense>

        <PWARegister />
        <InstallPrompt />
        <Rail user={user} unread={unread} />
        <div className="pb-[68px] lg:pb-0 lg:pl-[82px]">
          <TopBar user={user} unread={unread} />
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
