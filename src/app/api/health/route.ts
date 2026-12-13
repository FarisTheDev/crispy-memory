export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { prisma } = await import("@/lib/prisma");
    await prisma.user.count();
    return Response.json({ ok: true });
  } catch {
    // Even if DB is down, the app should still serve pages
    return Response.json({ ok: true, db: false });
  }
}
