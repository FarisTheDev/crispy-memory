import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  transform,
  uploadImage,
  isCloudinaryConfigured,
  cloudinaryFolder,
} from "@/lib/cloudinary";

const MAX_BYTES = 5 * 1024 * 1024;
const KINDS = new Set(["avatar", "banner", "icon"]);

/** Avatar / banner / group icon upload. Accepts multipart or JSON base64. */
export async function POST(req: Request) {
  try {
    await requireUser();
  } catch {
    return NextResponse.json({ error: "Sign in to upload" }, { status: 401 });
  }

  if (!isCloudinaryConfigured()) {
    return NextResponse.json({ error: "Image uploads are unavailable right now" }, { status: 503 });
  }

  const contentType = req.headers.get("content-type") || "";
  let file: Blob | string | null = null;
  let kind = "avatar";

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const entry = form.get("file");
      const k = String(form.get("kind") || "avatar");
      if (KINDS.has(k)) kind = k;
      if (entry instanceof File) {
        if (entry.size > MAX_BYTES)
          return NextResponse.json({ error: "Image must be under 5 MB" }, { status: 413 });
        if (!entry.type.startsWith("image/"))
          return NextResponse.json({ error: "That file isn't an image" }, { status: 415 });
        file = entry;
      }
    } else {
      const body = (await req.json().catch(() => ({}))) as { file?: string; kind?: string };
      if (body.kind && KINDS.has(body.kind)) kind = body.kind;
      const raw = body.file || "";
      if (raw.startsWith("data:image/")) {
        const bytes = Math.floor((raw.length * 3) / 4);
        if (bytes > MAX_BYTES)
          return NextResponse.json({ error: "Image must be under 5 MB" }, { status: 413 });
        file = raw;
      } else if (/^https?:\/\//.test(raw)) {
        file = raw;
      }
    }
  } catch {
    return NextResponse.json({ error: "Could not read that upload" }, { status: 400 });
  }

  if (!file) return NextResponse.json({ error: "Choose an image first" }, { status: 400 });

  try {
    const secure = await uploadImage(file, { folder: cloudinaryFolder() });
    const shaped =
      kind === "avatar"
        ? transform(secure, { width: 480, height: 480, crop: "fill" })
        : kind === "banner"
          ? transform(secure, { width: 1800, height: 600, crop: "fill" })
          : transform(secure, { width: 320, height: 320, crop: "fill" });

    return NextResponse.json({ url: shaped });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 502 },
    );
  }
}
