import { db } from "@/lib/db";
import { fromMinor } from "@/lib/money";
import { getUser } from "@/lib/session";
import { isAdmin } from "@/modules/bookings";
import { csv } from "@/lib/csv";
export async function GET() {
  const u = await getUser(); if (!u || !isAdmin(u)) return new Response("Not found", { status: 404 });
  const list = await db.booking.findMany({ include: { student: true, teacher: { include: { user: true } } }, orderBy: { startsAt: "desc" }, take: 20_000 });
  await db.auditLog.create({ data: { actorId: u.id, action: "bookings.export", targetType: "Booking", after: { rows: list.length } } });
  return csv("bookings.csv", [["Booking", "Starts (UTC)", "Minutes", "Student", "Teacher", "Type", "Price", "Currency", "Status"], ...list.map((b) => [b.id, b.startsAt.toISOString(), (+b.endsAt - +b.startsAt) / 60_000, b.student.name, b.teacher.user.name, b.type, fromMinor(b.priceMinor, b.currency), b.currency, b.status])]);
}
