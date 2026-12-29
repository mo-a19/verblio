import { db } from "@/lib/db";
import { getUser } from "@/lib/session";
import { student } from "@/modules/ledger";
/** Everything we keep about the person who asks, as one file. */
export async function GET() {
  const u = await getUser(); if (!u) return new Response("Please log in", { status: 401 });
  const by = { studentId: u.id }, tid = u.teacher?.id ?? "-";
  const [bookings, reviews, notes, payments, credit, courses, competitions, messages, earnings, payouts] = await Promise.all([
    db.booking.findMany({ where: { OR: [by, { teacherId: tid }] }, select: { type: true, startsAt: true, endsAt: true, status: true, priceMinor: true, currency: true } }), db.review.findMany({ where: by, select: { rating: true, body: true, createdAt: true } }), db.evaluation.findMany({ where: by, omit: { studentId: true, teacherId: true } }),
    db.payment.findMany({ where: { userId: u.id }, select: { amountMinor: true, refundedMinor: true, currency: true, status: true, createdAt: true } }), db.ledgerEntry.findMany({ where: { account: student(u.id) }, select: { amountMinor: true, currency: true, transaction: { select: { type: true, createdAt: true } } } }),
    db.enrolment.findMany({ where: { userId: u.id }, select: { createdAt: true, completedAt: true, course: { select: { title: true } } } }), db.competitionEntry.findMany({ where: { userId: u.id }, select: { place: true, createdAt: true, competition: { select: { title: true } } } }), db.message.findMany({ where: { senderId: u.id }, select: { body: true, createdAt: true } }),
    db.earning.findMany({ where: { teacherId: tid }, select: { grossMinor: true, commissionMinor: true, netMinor: true, currency: true, createdAt: true } }), db.payout.findMany({ where: { teacherId: tid }, select: { amountMinor: true, currency: true, method: true, reference: true, createdAt: true } }),
  ]);
  const { name, email, birthDate, timezone, createdAt, guardianEmail } = u;
  return Response.json({ account: { name, email, birthDate, timezone, createdAt, guardianEmail }, bookings, reviews, notes, payments, credit, courses, competitions, messages, earnings, payouts }, { headers: { "Content-Disposition": 'attachment; filename="my-data.json"', "Cache-Control": "private, no-store" } });
}