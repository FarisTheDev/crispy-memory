"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ImagePlus, Loader2, Save, Upload, X } from "lucide-react";

type Props = {
  displayName: string;
  bio: string;
  location: string;
  favoriteAnime: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
};

export function ProfileEditor(initial: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<"avatar" | "banner" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [drag, setDrag] = useState<"avatar" | "banner" | null>(null);

  async function upload(kind: "avatar" | "banner", file?: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Keep it under 5 MB");
      return;
    }

    setUploading(kind);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("kind", kind);

      const res = await fetch("/api/upload", { method: "POST", body });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed");

      setForm((f) => ({
        ...f,
        [kind === "avatar" ? "avatarUrl" : "bannerUrl"]: json.url,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(null);
      setDrag(null);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not save");
      setSaved(true);
      startTransition(() => router.refresh());
      setTimeout(() => {
        setSaved(false);
        setOpen(false);
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "w-full rounded-sm border border-line bg-chassis px-3 py-2.5 text-[14px] text-bright outline-none transition-colors placeholder:text-dimmer focus:border-signal/80 focus:ring-2 focus:ring-signal/15";

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-sm border border-line bg-panel/70 px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim transition-all hover:border-signal/70 hover:text-signal"
      >
        Edit profile
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-chassis-deep/85 px-4 py-10 backdrop-blur-sm">
      <div className="w-full max-w-[620px] rounded-md border border-line bg-panel shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <span className="micro block">Your profile</span>
            <h2 className="display mt-1 text-[26px] text-bright">Edit details</h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="rounded-sm p-1.5 text-dimmer transition-colors hover:bg-chassis hover:text-bright"
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {/* Banner */}
          <div className="sm:col-span-2">
            <span className="micro mb-2 block">Banner</span>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag("banner");
              }}
              onDragLeave={() => setDrag(null)}
              onDrop={(e) => {
                e.preventDefault();
                upload("banner", e.dataTransfer.files?.[0]);
              }}
              onClick={() => bannerInput.current?.click()}
              className={`relative flex h-[132px] cursor-pointer items-center justify-center overflow-hidden rounded-sm border border-dashed transition-colors ${
                drag === "banner"
                  ? "border-signal bg-signal/10"
                  : "border-line-bright bg-chassis hover:border-signal/70"
              }`}
            >
              {form.bannerUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={form.bannerUrl} alt="" className="h-full w-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center bg-chassis/60 opacity-0 transition-opacity hover:opacity-100">
                    <span className="micro flex items-center gap-2 !text-bright">
                      <Upload size={12} /> Replace banner
                    </span>
                  </span>
                </>
              ) : (
                <span className="micro flex items-center gap-2">
                  <ImagePlus size={14} /> Drop a banner or click to browse
                </span>
              )}
              {uploading === "banner" && (
                <span className="absolute inset-0 flex items-center justify-center bg-chassis/80">
                  <Loader2 size={18} className="animate-spin text-signal" />
                </span>
              )}
            </div>
          </div>

          {/* Avatar */}
          <div className="sm:col-span-2">
            <span className="micro mb-2 block">Avatar</span>
            <div className="flex items-center gap-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag("avatar");
                }}
                onDragLeave={() => setDrag(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  upload("avatar", e.dataTransfer.files?.[0]);
                }}
                onClick={() => avatarInput.current?.click()}
                className={`relative flex h-20 w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border transition-colors ${
                  drag === "avatar" ? "border-signal bg-signal/10" : "border-line-bright bg-chassis"
                }`}
              >
                {form.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={form.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <ImagePlus size={18} className="text-dimmer" />
                )}
                {uploading === "avatar" && (
                  <span className="absolute inset-0 flex items-center justify-center bg-chassis/80">
                    <Loader2 size={16} className="animate-spin text-signal" />
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[13px] text-bright">Square images look best</p>
                <p className="micro mt-1">JPG, PNG or WebP · up to 5 MB</p>
                <button
                  onClick={() => avatarInput.current?.click()}
                  className="mt-2 flex items-center gap-1.5 rounded-sm border border-line px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-dim transition-colors hover:border-signal/70 hover:text-signal"
                >
                  <Upload size={11} /> Choose file
                </button>
              </div>
            </div>
          </div>

          <label className="block sm:col-span-2">
            <span className="micro mb-1.5 block">Display name</span>
            <input
              className={field}
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              maxLength={40}
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="micro mb-1.5 block">Bio</span>
            <textarea
              className={`${field} min-h-[88px] resize-y`}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              maxLength={400}
              placeholder="What are you watching?"
            />
          </label>

          <label className="block">
            <span className="micro mb-1.5 block">Location</span>
            <input
              className={field}
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              maxLength={60}
            />
          </label>

          <label className="block">
            <span className="micro mb-1.5 block">Favourite anime</span>
            <input
              className={field}
              value={form.favoriteAnime}
              onChange={(e) => setForm({ ...form, favoriteAnime: e.target.value })}
              maxLength={80}
            />
          </label>
        </div>

        {error && (
          <p className="mx-5 mb-3 rounded-sm border border-signal/40 bg-signal/10 px-3 py-2 text-[13px] text-signal-soft">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-4">
          <button
            onClick={() => setOpen(false)}
            className="rounded-sm px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim transition-colors hover:text-bright"
          >
            Cancel
          </button>
          <button
            onClick={save}
            disabled={busy || uploading !== null}
            className="flex items-center gap-2 rounded-sm bg-signal px-4 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-chassis transition-colors hover:bg-signal-soft disabled:opacity-50"
          >
            {busy ? (
              <Loader2 size={12} className="animate-spin" />
            ) : saved ? (
              <Check size={12} />
            ) : (
              <Save size={12} />
            )}
            {saved ? "Saved" : "Save changes"}
          </button>
        </div>

        <input
          ref={avatarInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => upload("avatar", e.target.files?.[0])}
        />
        <input
          ref={bannerInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => upload("banner", e.target.files?.[0])}
        />
      </div>
    </div>
  );
}
