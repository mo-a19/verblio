import { db } from "@/lib/db";
import { getUser } from "@/lib/session";
import { readStored } from "@/lib/storage";
import { isAdmin } from "@/modules/bookings";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const f = await db.storedFile.findUnique({ where: { id: (await params).id } }), no = () => new Response("Not found", { status: 404 });
  if (!f) return no();
  const open = f.kind === "PHOTO" && (await db.teacherProfile.findFirst({ where: { photoId: f.id, status: "APPROVED" } }));
  if (!open) { const u = await getUser(); if (!u || (u.id !== f.ownerId && !isAdmin(u))) return no(); }
  try {
    return new Response(new Uint8Array(await readStored(f.id)), { headers: { "Content-Type": f.mime, "Content-Disposition": f.kind === "PHOTO" ? "inline" : `attachment; filename="${f.name}"`, "Cache-Control": open ? "public, max-age=3600" : "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox" } });
  } catch { return no(); }
}
