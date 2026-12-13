import type { MetadataRoute } from "next";
import { CATALOGUE } from "@/lib/catalogue";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://toonsworld.bond";
  const now = new Date().toISOString();

  const pages: MetadataRoute.Sitemap = [
    { url: base, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${base}/watch`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/search`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/download`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
  ];

  for (const anime of CATALOGUE) {
    pages.push({
      url: `${base}/watch/${anime.id}?t=${encodeURIComponent(anime.title)}&m=${anime.mediaType}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.7,
    });
  }

  return pages;
}
