import crypto from "crypto";
import { cloudinaryConfig } from "@/lib/runtimeConfig";

/**
 * Cloudinary — avatars, banners, group icons.
 *
 * Signing rule (this is the part people get wrong): Cloudinary expects
 *   signature = SHA1(sorted_params_string + api_secret)
 * — a plain hash concatenation, NOT an HMAC.
 */

export function isCloudinaryConfigured() {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  return Boolean(cloudName && apiKey && apiSecret);
}

export function cloudinaryFolder() {
  return cloudinaryConfig().folder || "toonsworld";
}

function sign(params: Record<string, string | number>): {
  signature: string;
  timestamp: number;
  apiKey: string;
  cloudName: string;
  folder: string;
} {
  const { cloudName, apiKey, apiSecret, folder } = cloudinaryConfig();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Image uploads are not configured on this deployment");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const payload: Record<string, string> = {
    folder,
    timestamp: String(timestamp),
  };
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).length) payload[k] = String(v);
  }

  const toSign = Object.keys(payload)
    .sort()
    .map((k) => `${k}=${payload[k]}`)
    .join("&");

  const signature = crypto
    .createHash("sha1")
    .update(toSign + apiSecret)
    .digest("hex");

  return { signature, timestamp, apiKey, cloudName, folder };
}

/** Upload a data URL, remote URL or File and return its secure URL. */
export async function uploadImage(
  input: string | Blob,
  opts: { folder?: string; transformation?: string } = {},
): Promise<string> {
  const { cloudName } = cloudinaryConfig();
  const signed = sign(opts.transformation ? { transformation: opts.transformation } : {});

  const form = new FormData();
  form.append("file", input);
  form.append("api_key", signed.apiKey);
  form.append("timestamp", String(signed.timestamp));
  form.append("signature", signed.signature);
  form.append("folder", opts.folder || signed.folder);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(45000),
  });

  const json = (await res.json().catch(() => ({}))) as {
    secure_url?: string;
    error?: { message?: string };
  };

  if (!res.ok || !json.secure_url) {
    throw new Error(json.error?.message || "Could not store that image");
  }
  return json.secure_url;
}

/** Delete an asset by the public id derived from a secure URL. */
export async function deleteImage(secureUrl: string): Promise<boolean> {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  if (!cloudName || !secureUrl.includes("/upload/")) return false;

  const match = secureUrl.match(/\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+$/i);
  if (!match) return false;

  const publicId = match[1];
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto
    .createHash("sha1")
    .update(`public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
    .digest("hex");

  const body = new FormData();
  body.append("public_id", publicId);
  body.append("timestamp", String(timestamp));
  body.append("api_key", apiKey);
  body.append("signature", signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
    method: "POST",
    body,
  });
  return res.ok;
}

/** Delivery transform (no signature needed). */
export function transform(
  secureUrl: string,
  opts: { width?: number; height?: number; crop?: string; quality?: number } = {},
): string {
  if (!secureUrl.includes("/upload/")) return secureUrl;
  const parts = [
    opts.width ? `w_${opts.width}` : null,
    opts.height ? `h_${opts.height}` : null,
    opts.crop ? `c_${opts.crop}` : "c_fill",
    "f_auto",
    `q_${opts.quality ?? 80}`,
  ].filter(Boolean);
  return secureUrl.replace("/upload/", `/upload/${parts.join(",")}/`);
}

/**
 * Brand assets. The app ships its own mark so the header and favicon never
 * depend on a remote filename; set BRAND_LOGO_URL to point at the Cloudinary
 * copy once its public id is known.
 */
const SITE_LOGO = "https://res.cloudinary.com/lgj7uixu/image/upload/v1797155240/toonsworld/site-logo.png";

export function brandLogo() {
  return process.env.BRAND_LOGO_URL || SITE_LOGO;
}

export function brandFavicon() {
  return (
    process.env.BRAND_FAVICON_URL ||
    "https://res.cloudinary.com/lgj7uixu/image/upload/w_192,h_192,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png"
  );
}

export function brandFavicon32() {
  return "https://res.cloudinary.com/lgj7uixu/image/upload/w_32,h_32,c_fit,f_png,q_90/v1797155240/toonsworld/site-logo.png";
}
