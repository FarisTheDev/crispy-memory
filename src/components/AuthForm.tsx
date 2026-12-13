"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";

export function AuthForm({ mode: initial }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [mode, setMode] = useState(initial);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({
    identifier: "",
    email: "",
    username: "",
    displayName: "",
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          mode === "login"
            ? { identifier: form.identifier, password: form.password }
            : {
                email: form.email,
                username: form.username,
                displayName: form.displayName || form.username,
                password: form.password,
              },
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Something went wrong");
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  const field =
    "w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5 text-[14px] text-bright outline-none transition-all placeholder:text-dimmer focus:border-accent/70 focus:bg-white/[0.04] focus:ring-2 focus:ring-accent/10";

  return (
    <motion.form
      onSubmit={submit}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-[400px]"
    >
      <div className="mb-6 flex rounded-2xl bg-white/[0.04] p-1">
        {(["login", "register"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={`flex-1 rounded-2xl py-2.5 text-[11px] font-medium transition-all ${
              mode === m
                ? "bg-white text-chassis shadow-[0_10px_24px_-12px_rgba(255,255,255,0.6)]"
                : "text-dimmer hover:text-bright"
            }`}
          >
            {m === "login" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {mode === "login" ? (
          <label className="block">
            <span className="mb-2 block text-[12px] text-dimmer">Username or email</span>
            <input
              className={field}
              value={form.identifier}
              onChange={(e) => setForm({ ...form, identifier: e.target.value })}
              placeholder="example@gmail"
              autoComplete="username"
              required
            />
          </label>
        ) : (
          <>
            <label className="block">
              <span className="mb-2 block text-[12px] text-dimmer">Email</span>
              <input
                className={field}
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="example@gmail"
                autoComplete="email"
                required
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-2 block text-[12px] text-dimmer">Username</span>
                <input
                  className={field}
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                  placeholder="yourname"
                  autoComplete="username"
                  required
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-[12px] text-dimmer">Display name</span>
                <input
                  className={field}
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  placeholder="Your Name"
                />
              </label>
            </div>
          </>
        )}

        <label className="block">
          <span className="mb-2 block text-[12px] text-dimmer">Password</span>
          <span className="relative block">
            <input
              className={`${field} pr-12`}
              type={show ? "text" : "password"}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••••"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl p-1.5 text-dimmer transition-colors hover:text-bright"
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </span>
        </label>
      </div>

      {error && (
        <motion.p
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 rounded-2xl border border-signal/25 bg-signal/10 px-4 py-3 text-[13px] text-signal-soft"
        >
          {error}
        </motion.p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-signal via-[#d962ff] to-accent px-4 py-3.5 text-[13px] font-semibold text-white shadow-[0_18px_40px_-18px_rgba(255,78,166,0.55)] transition-transform hover:-translate-y-0.5 disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
        {mode === "login" ? "Sign in" : "Create account"}
      </button>

      <p className="mt-4 text-center text-[12.5px] leading-relaxed text-dimmer">
        {mode === "login" ? (
          <>
            New here?{" "}
            <button type="button" onClick={() => setMode("register")} className="text-accent-soft hover:underline">
              Create an account
            </button>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <button type="button" onClick={() => setMode("login")} className="text-accent-soft hover:underline">
              Sign in
            </button>
          </>
        )}
      </p>
    </motion.form>
  );
}
