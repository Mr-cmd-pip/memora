import { db } from "@/lib/db";

// Profile pictures are public (they appear next to public content).
export async function GET(_req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const user = await db.user.findUnique({ where: { id: userId }, select: { avatar: true, avatarType: true } });
  if (!user?.avatar || !user.avatarType) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(user.avatar), {
    headers: {
      "Content-Type": user.avatarType,
      // URLs carry ?v=<avatarVersion>, so a changed picture gets a new URL.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
