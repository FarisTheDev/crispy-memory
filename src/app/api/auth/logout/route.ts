import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";

/** Works both as a JSON API call and as a plain HTML form post. */
export async function POST(req: Request) {
  await destroySession();

  const accept = req.headers.get("accept") || "";
  if (accept.includes("text/html")) {
    return NextResponse.redirect(new URL("/login", req.url), { status: 303 });
  }
  return NextResponse.json({ ok: true });
}

export async function GET(req: Request) {
  await destroySession();
  return NextResponse.redirect(new URL("/login", req.url), { status: 303 });
}
