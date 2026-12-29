import { db } from "@/lib/db";
import { getUser } from "@/lib/session";
import { slotsFor } from "@/modules/bookings";
const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });
/** GET /api/v1/teachers/:id/slots?offer=&from= returns one week of free start times in UTC. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, q = new URL(req.url).searchParams, from = Number(q.get("from")), now = Date.now();
  if (!Number.isFinite(from) || from < now - 2 * 864e5 || from > now + 370 * 864e5) return fail(400, "bad_range", "Choose a date within the next year.");
  const offer = await db.lessonOffer.findFirst({ where: { id: q.get("offer") ?? "", teacherId: id } });
  if (!offer) return fail(404, "not_found", "That lesson type doesn't exist.");
  const u = await getUser(), ignore = q.get("ignore");
  // A lesson may only be ignored, when moving it, by the people in it.
  const own = u && ignore ? await db.booking.findFirst({ where: { id: ignore, teacherId: id, OR: [{ studentId: u.id }, { teacher: { userId: u.id } }] } }) : null;
  const slots = await slotsFor(id, own ? (+own.endsAt - +own.startsAt) / 60_000 : offer.durationMinutes, new Date(from), new Date(from + 7 * 864e5), { studentId: own?.studentId ?? u?.id, ignoreBookingId: own?.id });
  return Response.json({ slots }, { headers: { "Cache-Control": "no-store" } });
}
