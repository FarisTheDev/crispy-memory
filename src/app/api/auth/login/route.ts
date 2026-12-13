import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession, safeUser, verifyPassword } from "@/lib/auth";

export async function POST(req: Request) {
  let body: { identifier?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const id = (body.identifier || "").trim().toLowerCase();
  const password = body.password || "";
  if (!id || !password)
    return NextResponse.json({ error: "Enter your username/email and password" }, { status: 400 });

  const user = await prisma.user.findFirst({
    where: { OR: [{ email: id }, { username: id }] },
  });

  if (!user || !(await verifyPassword(password, user.passwordHash)))
    return NextResponse.json({ error: "Those details don't match an account" }, { status: 401 });

  await createSession(user.id);
  await prisma.user.update({
    where: { id: user.id },
    data: { online: true, lastSeenAt: new Date() },
  });

  return NextResponse.json({ user: safeUser(user) });
}
