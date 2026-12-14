import { cookies, headers } from "next/headers";
import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import type { User } from "@prisma/client";

const COOKIE = "tw_session";
const THIRTY_DAYS = 60 * 60 * 24 * 30;

export type SafeUser = Omit<User, "passwordHash">;

export function safeUser(user: User): SafeUser {
  const { passwordHash: _drop, ...rest } = user;
  return rest;
}

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash);
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: {
      token,
      userId,
      expiresAt: new Date(Date.now() + THIRTY_DAYS * 1000),
    },
  });

  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: THIRTY_DAYS,
  });
  return token;
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { token } });
    store.delete(COOKIE);
  }
}

/** Current signed-in user, or null. Sessions are validated against Neon. */
export async function getCurrentUser(): Promise<SafeUser | null> {
  /* /api/embed serves third-party player HTML on our origin, so provider
     scripts run same-origin and could call our authenticated APIs with the
     visitor's cookie attached. A browser fetch from a proxied embed always
     carries a Referer of /api/embed — treat that as unauthenticated. */
  const h = await headers();
  const referer = h.get("referer") || "";
  if (referer.includes("/api/embed")) return null;

  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!session || session.expiresAt < new Date()) return null;
  return safeUser(session.user);
}

export async function requireUser(): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Not signed in");
  return user;
}

export class AuthError extends Error {
  status = 401;
  constructor(message: string) {
    super(message);
  }
}

export const SESSION_COOKIE = COOKIE;
