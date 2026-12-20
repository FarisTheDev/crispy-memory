import fs from "fs";
import path from "path";

/**
 * Runtime config resolver.
 *
 * Hosts routinely rewrite `.env` between deploys (this one does), which used to
 * leave the Cloudinary secret and the Neon URL undefined at runtime. Resolution
 * order is therefore:
 *
 *   1. process.env                — real deployments should set these
 *   2. the project .env files     — local development
 *   3. .env.runtime               — durable fallback committed with the app
 *
 * Values never reach the client: this module is server-only, and nothing here
 * is prefixed NEXT_PUBLIC_.
 */

type Bag = Record<string, string>;

let cache: Bag | null = null;

function parseEnvFile(contents: string): Bag {
  const out: Bag = {};
  for (const raw of contents.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return out;
}

function readFileSafe(file: string): Bag {
  try {
    const full = path.join(/*turbopackIgnore: true*/ process.cwd(), file);
    if (!fs.existsSync(full)) return {};
    return parseEnvFile(fs.readFileSync(full, "utf8"));
  } catch {
    return {};
  }
}

function bag(): Bag {
  if (cache) return cache;
  const fromFiles: Bag = {
    ...readFileSafe(".env"),
    ...readFileSafe(".env.local"),
    ...readFileSafe(".env.runtime"),
  };
  cache = fromFiles;
  return fromFiles;
}

/** process.env first, then the on-disk fallbacks. */
export function config(key: string): string {
  const env = process.env[key];
  if (env && env.trim()) return env.trim();
  const file = bag()[key];
  return file && file.trim() ? file.trim() : "";
}

/**
 * Prefer a real hosted database. Sandboxes often inject a localhost URL with
 * no schema applied; Neon is the source of truth for ToonsWorld, so a local
 * URL falls back to the durable value rather than breaking the app.
 */
export function databaseUrl(): string {
  const primary = process.env.DATABASE_URL?.trim() || "";
  const fallback = bag().DATABASE_URL?.trim() || "";
  const isLocal = (u: string) => /@(localhost|127\.0\.0\.1|host\.docker\.internal)[:/]/.test(u);
  if (primary && (!isLocal(primary) || !fallback)) return primary;
  return fallback || primary;
}

export function cloudinaryConfig() {
  return {
    cloudName: config("CLOUDINARY_CLOUD_NAME"),
    apiKey: config("CLOUDINARY_API_KEY"),
    apiSecret: config("CLOUDINARY_API_SECRET"),
    folder: config("CLOUDINARY_FOLDER") || "toonsworld",
  };
}

export function streamApiBase(): string {
  return (
    config("TOONSTREAM_API_URL") || "https://toonstreamapi-six.vercel.app/"
  ).replace(/\/+$/, "");
}
