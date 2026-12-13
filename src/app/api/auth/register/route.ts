import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, hashPassword, safeUser } from "@/lib/auth";

export async function POST(req: Request) {
  let body: { email?: string; username?: string; displayName?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  const username = (body.username || "").trim().toLowerCase();
  const displayName = (body.displayName || "").trim() || username;
  const password = body.password || "";

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  if (!/^[a-z0-9_]{3,20}$/.test(username))
    return NextResponse.json(
      { error: "Username must be 3–20 characters: a–z, 0–9, _" },
      { status: 400 },
    );
  if (password.length < 8)
    return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });

  const clash = await prisma.user.findFirst({
    where: { OR: [{ email }, { username }] },
  });
  if (clash)
    return NextResponse.json(
      { error: clash.email === email ? "That email is already registered" : "Username taken" },
      { status: 409 },
    );

  const user = await prisma.user.create({
    data: {
      email,
      username,
      displayName,
      passwordHash: await hashPassword(password),
    },
  });

  await createSession(user.id);
  return NextResponse.json({ user: safeUser(user) }, { status: 201 });
}
