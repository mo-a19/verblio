import { randomUUID } from "node:crypto";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { when } from "@/lib/time";
import { isMinor } from "@/lib/age";
import { findSlots } from "./slots";
import { getSettings } from "./settings";
import { sendEmail } from "./email";
import * as L from "./ledger";
import type { BookingStatus, Prisma } from "@/generated/prisma/client";

export const ACTIVE: BookingStatus[] = ["HELD", "PENDING_APPROVAL", "CONFIRMED", "IN_PROGRESS"];
const TAKEN = "Someone has just taken that time. Please choose another.";
const MISSING = "We couldn't find that lesson.";
export type Actor = { id: string; role: string };
export const isAdmin = (a: Actor) => a.role === "ADMIN" || a.role === "SUPER_ADMIN";

/** True when the database refused the booking because it overlaps another one, or two overlapping attempts met. */
function isOverlap(e: unknown) {
  let text = "";
  for (let x = e as Record<string, unknown> | undefined, n = 0; x && n < 6; x = x.cause as typeof x, n++) text += ` ${x.message} ${x.code} ${x.originalCode} ${JSON.stringify(x.meta ?? "")}`;
  return /no_overlap|23P01|40P01|40001|P2034/.test(text);
}
async function move(tx: Tx, id: string, from: BookingStatus[], to: BookingStatus, actorId: string | null, reason?: string, extra: Prisma.BookingUpdateManyMutationInput = {}) {
  const b = await tx.booking.findUnique({ where: { id }, select: { status: true } });
  const r = b && from.includes(b.status) ? await tx.booking.updateMany({ where: { id, status: b.status }, data: { status: to, ...extra } }) : null;
  if (!r?.count) throw new UserError("This lesson has already changed. Refresh the page to see its current state.");
  await tx.bookingEvent.create({ data: { bookingId: id, fromStatus: b!.status, toStatus: to, actorId, reason } });
}
/** An overdue hold still blocks its slot in the database, so it is cleared before anyone books. */
export async function expireHolds(tx: Tx, scope: Prisma.BookingWhereInput = {}, now = new Date()) {
  const old = await tx.booking.findMany({
    where: { AND: [scope, { OR: [{ status: "HELD", holdExpiresAt: { lte: now } }, { status: "PENDING_APPROVAL", approvalExpiresAt: { lte: now } }] }] },
    select: { id: true, status: true, studentId: true, currency: true },
  });
  for (const b of old) {
    const to: BookingStatus = b.status === "HELD" ? "EXPIRED" : "DECLINED";
    const r = await tx.booking.updateMany({ where: { id: b.id, status: b.status }, data: { status: to } });
    if (r.count) { await tx.bookingEvent.create({ data: { bookingId: b.id, fromStatus: b.status, toStatus: to, reason: "Time ran out" } }); await L.release(tx, b, "The teacher didn't answer in time"); }
  }
  return old.length;
}
/** Bookings that really occupy time right now. */
export const occupying = (now: Date): Prisma.BookingWhereInput => ({
  OR: [{ status: { in: ["CONFIRMED", "IN_PROGRESS"] } }, { status: "PENDING_APPROVAL", approvalExpiresAt: { gt: now } }, { status: "HELD", holdExpiresAt: { gt: now } }],
});

type SlotOptions = { studentId?: string; ignoreBookingId?: string; tx?: Tx; now?: Date };
export async function slotsFor(teacherId: string, durationMinutes: number, from: Date, to: Date, o: SlotOptions = {}) {
  const d = o.tx ?? db, now = o.now ?? new Date();
  const t = await d.teacherProfile.findUnique({ where: { id: teacherId }, include: { rules: true, exceptions: { where: { endsAt: { gt: from } } } } });
  if (!t || t.status !== "APPROVED") return [];
  const pad = new Date(+from - 864e5), skip = o.ignoreBookingId ? { id: { not: o.ignoreBookingId } } : {};
  const busy = await d.booking.findMany({ where: { teacherId, ...skip, startsAt: { gte: pad, lt: new Date(+to + 864e5) }, ...occupying(now) }, select: { startsAt: true, blockedUntil: true } });
  const mine = o.studentId ? [
    ...(await d.booking.findMany({ where: { studentId: o.studentId, ...skip, startsAt: { gte: pad, lt: new Date(+to + 864e5) }, ...occupying(now) }, select: { startsAt: true, endsAt: true } })),
    ...(await d.studentBlock.findMany({ where: { userId: o.studentId, endsAt: { gt: from } } })),
  ] : [];
  return findSlots({
    rules: t.rules, open: t.exceptions.filter((e) => e.kind === "OPEN"), blocked: t.exceptions.filter((e) => e.kind === "BLOCKED"),
    busy: busy.map((b) => ({ startsAt: b.startsAt, endsAt: b.blockedUntil })), studentBusy: mine,
    durationMinutes, bufferMinutes: t.bufferMinutes, from, to, now, minNoticeHours: t.minNoticeHours, maxAdvanceDays: t.maxAdvanceDays,
  });
}
async function assertFree(tx: Tx, teacherId: string, minutes: number, start: Date, studentId: string, ignoreBookingId?: string) {
  const s = await slotsFor(teacherId, minutes, start, new Date(+start + 1), { studentId, ignoreBookingId, tx });
  if (!s.some((x) => +x === +start)) throw new UserError(TAKEN);
}

export async function holdBooking(studentId: string, offerId: string, startsAt: Date, idempotencyKey: string) {
  const again = await db.booking.findUnique({ where: { idempotencyKey } });
  if (again) { if (again.studentId !== studentId) throw new UserError("Please try again."); return again; }
  const s = await getSettings();
  try {
    return await db.$transaction(async (tx) => {
      const offer = await tx.lessonOffer.findUnique({ where: { id: offerId }, include: { teacher: true } });
      if (!offer?.active || offer.teacher.status !== "APPROVED") throw new UserError("This lesson is no longer offered.");
      if (offer.teacher.userId === studentId) throw new UserError("You can't book a lesson with yourself.");
      // Locks the student row, so two requests from one student are handled one after the other.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${studentId} FOR UPDATE`;
      const student = await tx.user.findUniqueOrThrow({ where: { id: studentId }, include: { guardian: true } });
      if (student.suspended) throw new UserError("This account can't book lessons. Please contact us.");
      if (isMinor(student)) {
        if (student.guardian?.status !== "ACTIVE") throw new UserError("Your parent or guardian needs to agree first.");
        if (!offer.teacher.checkedAt) throw new UserError("This teacher can't teach students under 18 yet. Please choose another.");
      }
      await expireHolds(tx, { OR: [{ teacherId: offer.teacherId }, { studentId }] });
      if (offer.type === "TRIAL") {
        const trials = await tx.booking.findMany({ where: { studentId, type: "TRIAL", status: { in: [...ACTIVE, "COMPLETED", "NO_SHOW"] } }, select: { teacherId: true } });
        if (trials.some((t) => t.teacherId === offer.teacherId)) throw new UserError("You've already booked a trial with this teacher. Please choose a regular lesson.");
        if (trials.length >= s.maxTrials) throw new UserError(`You've used your ${s.maxTrials} trial lessons. Please choose a regular lesson.`);
      }
      await assertFree(tx, offer.teacherId, offer.durationMinutes, startsAt, studentId);
      const endsAt = new Date(+startsAt + offer.durationMinutes * 60_000);
      return tx.booking.create({ data: {
        studentId, teacherId: offer.teacherId, offerId, type: offer.type, startsAt, endsAt,
        blockedUntil: new Date(+endsAt + offer.teacher.bufferMinutes * 60_000), holdExpiresAt: new Date(Date.now() + s.holdMinutes * 60_000),
        priceMinor: offer.priceMinor, currency: offer.currency, cancelHours: s.cancelHours, idempotencyKey,
        commissionBps: Math.round((offer.type === "TRIAL" ? s.trialCommissionPercent : s.commissionPercent) * 100),
        events: { create: { toStatus: "HELD", actorId: studentId } },
      } });
    });
  } catch (e) { if (isOverlap(e)) throw new UserError(TAKEN); throw e; }
}

const people = { student: true, teacher: { include: { user: true } } } as const;
async function load(id: string) {
  const b = await db.booking.findUnique({ where: { id }, include: people });
  if (!b) throw new UserError(MISSING);
  return b;
}
async function notifyBoth(b: Awaited<ReturnType<typeof load>>, subject: string, line: (zone: string) => string) {
  await sendEmail(b.student.email, subject, `Your lesson with ${b.teacher.user.name} ${line(b.student.timezone)}`);
  await sendEmail(b.teacher.user.email, subject, `Your lesson with ${b.student.name} ${line(b.teacher.user.timezone)}`);
}
/** Books the lesson and sets the price aside from the student's credit, in one step. Fails if there isn't enough credit. */
export async function confirmBooking(id: string, studentId: string) {
  const b = await load(id), s = await getSettings();
  if (b.studentId !== studentId) throw new UserError(MISSING);
  if (b.status === "CONFIRMED" || b.status === "PENDING_APPROVAL") return b.status;
  if (b.status !== "HELD" || !b.holdExpiresAt || b.holdExpiresAt <= new Date()) throw new UserError("Your hold ran out. Please choose a time again.");
  const to: BookingStatus = b.teacher.autoAccept ? "CONFIRMED" : "PENDING_APPROVAL";
  const extra = to === "PENDING_APPROVAL" ? { approvalExpiresAt: new Date(Math.min(+b.startsAt, Date.now() + s.approvalHours * 36e5)) } : {};
  await db.$transaction(async (tx) => { await L.spend(tx, studentId, L.held(id), b.priceMinor, b.currency, `hold:${id}`, "hold", "Lesson booked"); await move(tx, id, ["HELD"], to, studentId, undefined, extra); });
  if (to === "CONFIRMED") await notifyBoth(b, "Lesson booked", (z) => `is booked for ${when(b.startsAt, z)}.`);
  else await sendEmail(b.teacher.user.email, "New lesson request", `${b.student.name} asked for a lesson on ${when(b.startsAt, b.teacher.user.timezone)}. Please accept or decline it in your dashboard.`);
  return to;
}
export async function answerRequest(id: string, actor: Actor, accept: boolean) {
  const b = await load(id);
  if (b.teacher.userId !== actor.id) throw new UserError(MISSING);
  if (!b.approvalExpiresAt || b.approvalExpiresAt <= new Date()) throw new UserError("This request has expired.");
  await db.$transaction(async (tx) => { await move(tx, id, ["PENDING_APPROVAL"], accept ? "CONFIRMED" : "DECLINED", actor.id); if (!accept) await L.release(tx, b, "Declined by the teacher"); });
  if (accept) await notifyBoth(b, "Lesson confirmed", (z) => `is confirmed for ${when(b.startsAt, z)}.`);
  else await sendEmail(b.student.email, "Lesson request declined", `${b.teacher.user.name} can't teach on ${when(b.startsAt, b.student.timezone)}. Please choose another time.`);
}
export const isLate = (b: { startsAt: Date; cancelHours: number }, now = new Date()) => +b.startsAt - +now < b.cancelHours * 36e5;
export async function cancelBooking(id: string, actor: Actor, reason: string) {
  const b = await load(id), student = b.studentId === actor.id, teacher = b.teacher.userId === actor.id;
  if (!student && !teacher && !isAdmin(actor)) throw new UserError(MISSING);
  const who = student ? "student" : teacher ? "teacher" : "admin";
  if (who === "admin" && !reason.trim()) throw new UserError("Please give a reason.");
  if (b.startsAt <= new Date()) throw new UserError("This lesson has already started, so it can't be cancelled.");
  await db.$transaction(async (tx) => {
    await move(tx, id, ["HELD", "PENDING_APPROVAL", "CONFIRMED"], "CANCELLED", actor.id, `By ${who}${isLate(b) ? ", late" : ""}: ${reason.trim().slice(0, 300) || "no reason given"}`);
    // A late cancellation by the student is paid like a normal lesson. In every other case the credit goes back.
    if (who === "student" && b.status === "CONFIRMED" && isLate(b)) await L.earn(tx, { ...b, kind: "booking" }, "Cancelled late by the student"); else await L.release(tx, b, `Cancelled by the ${who}`);
    if (who === "admin") await tx.auditLog.create({ data: { actorId: actor.id, action: "booking.cancel", targetType: "Booking", targetId: id, after: { reason } } });
  });
  if (b.status !== "HELD") await notifyBoth(b, "Lesson cancelled", (z) => `on ${when(b.startsAt, z)} was cancelled by the ${who}.`);
}
export async function rescheduleBooking(id: string, actor: Actor, startsAt: Date) {
  const b = await load(id), student = b.studentId === actor.id;
  if (!student && b.teacher.userId !== actor.id) throw new UserError(MISSING);
  if (b.status !== "CONFIRMED" || b.startsAt <= new Date()) throw new UserError("Only an upcoming confirmed lesson can be moved.");
  if (student && isLate(b)) throw new UserError(`Lessons can be moved until ${b.cancelHours} hours before they start.`);
  const minutes = (+b.endsAt - +b.startsAt) / 60_000;
  try {
    const next = await db.$transaction(async (tx) => {
      await move(tx, id, ["CONFIRMED"], "RESCHEDULED", actor.id);
      await expireHolds(tx, { OR: [{ teacherId: b.teacherId }, { studentId: b.studentId }] });
      await assertFree(tx, b.teacherId, minutes, startsAt, b.studentId, id);
      const endsAt = new Date(+startsAt + minutes * 60_000);
      const n = await tx.booking.create({ data: {
        studentId: b.studentId, teacherId: b.teacherId, offerId: b.offerId, type: b.type, startsAt, endsAt, blockedUntil: new Date(+endsAt + b.teacher.bufferMinutes * 60_000),
        status: "CONFIRMED", priceMinor: b.priceMinor, currency: b.currency, commissionBps: b.commissionBps, cancelHours: b.cancelHours, idempotencyKey: randomUUID(), rescheduledFromId: id,
        events: { create: { toStatus: "CONFIRMED", actorId: actor.id, reason: "Moved from another time" } },
      } });
      await L.moveHeld(tx, id, n.id, b.currency); return n;
    });
    await notifyBoth(b, "Lesson moved", (z) => `moved from ${when(b.startsAt, z)} to ${when(startsAt, z)}.`);
    return next;
  } catch (e) { if (isOverlap(e)) throw new UserError(TAKEN); throw e; }
}
export async function reviewLesson(id: string, studentId: string, rating: number, body: string) {
  const b = await load(id);
  if (b.studentId !== studentId) throw new UserError(MISSING);
  if (b.status !== "COMPLETED") throw new UserError("You can review a lesson after it is completed.");
  if (await db.review.findUnique({ where: { bookingId: id } })) throw new UserError("You've already reviewed this lesson.");
  await db.$transaction(async (tx) => {
    await tx.review.create({ data: { bookingId: id, studentId, teacherId: b.teacherId, rating, body } });
    const a = await tx.review.aggregate({ where: { teacherId: b.teacherId, hidden: false }, _avg: { rating: true }, _count: true });
    await tx.teacherProfile.update({ where: { id: b.teacherId }, data: { ratingAvg: a._avg.rating ?? 0, ratingCount: a._count } });
  });
}
/** The teacher is paid when the lesson took place, or when only the student stayed away. */
export async function finishLesson(id: string, actorId: string | null, noShow?: string, payTeacher = !noShow) {
  await db.$transaction(async (tx) => {
    await move(tx, id, ["CONFIRMED", "IN_PROGRESS"], noShow ? "NO_SHOW" : "COMPLETED", actorId, noShow);
    const b = await tx.booking.findUniqueOrThrow({ where: { id } });
    await tx.lessonSession.updateMany({ where: { bookingId: id }, data: { endedAt: new Date() } });
    if (payTeacher) await L.earn(tx, { ...b, kind: "booking" }, noShow ?? "Lesson completed"); else await L.release(tx, b, noShow ?? "Lesson missed");
    if (!noShow) await tx.teacherProfile.update({ where: { id: b.teacherId }, data: { lessonsCompleted: { increment: 1 } } });
  });
}
/** Runs every 15 minutes. Safe to run twice: each step only touches rows that still need it. */
export async function runJobs(now = new Date()) {
  const expired = await db.$transaction((tx) => expireHolds(tx, {}, now));
  let reminders = 0, closed = 0;
  for (const hours of [1, 24]) {
    const flag = hours === 1 ? { reminded1h: false } : { reminded24h: false };
    const due = await db.booking.findMany({ where: { status: "CONFIRMED", ...flag, startsAt: { gt: now, lte: new Date(+now + hours * 36e5) } }, include: people, take: 200 });
    for (const b of due) {
      const claimed = await db.booking.updateMany({ where: { id: b.id, ...flag }, data: hours === 1 ? { reminded1h: true, reminded24h: true } : { reminded24h: true } });
      if (claimed.count) { await notifyBoth(b, "Lesson reminder", (z) => `starts ${when(b.startsAt, z)}.`); reminders++; }
    }
  }
  const over = await db.booking.findMany({
    where: { status: { in: ["CONFIRMED", "IN_PROGRESS"] }, endsAt: { lt: new Date(+now - 15 * 60_000) } },
    include: { teacher: true, session: { include: { attendance: true } } }, take: 200,
  });
  for (const b of over) {
    const here = new Set(b.session?.attendance.map((a) => a.userId)), s = here.has(b.studentId), t = here.has(b.teacher.userId);
    try { await finishLesson(b.id, null, s && t ? undefined : s ? "The teacher didn't attend" : t ? "The student didn't attend" : "Nobody attended", t); closed++; }
    catch (e) { if (!(e instanceof UserError)) throw e; }
  }
  return { expired, reminders, closed };
}
