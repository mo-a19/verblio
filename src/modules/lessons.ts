import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { isMinor } from "@/lib/age";
import { finishLesson } from "./bookings";
import { createRoom, joinVideo, videoProvider } from "./video";
const EARLY = 10 * 60_000, LATE = 15 * 60_000;
export const roomOpen = (b: { startsAt: Date; endsAt: Date; status: string }, now = Date.now()) => ["CONFIRMED", "IN_PROGRESS"].includes(b.status) && now >= +b.startsAt - EARLY && now <= +b.endsAt + LATE;
async function access(bookingId: string, userId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { student: true, teacher: { include: { user: true } }, session: { include: { attendance: true } } } });
  const role = b?.studentId === userId ? "student" : b?.teacher.userId === userId ? "teacher" : null;
  if (!b || !role) throw new UserError("We couldn't find that lesson.");
  return { b, role } as const;
}
/** Called when someone opens the room. Records attendance and hands out a personal video pass only when they may enter. */
export async function enterRoom(bookingId: string, userId: string) {
  const { b, role } = await access(bookingId, userId);
  if (!roomOpen(b)) throw new UserError(Date.now() < +b.startsAt ? "The room opens ten minutes before the lesson." : "This room is closed.");
  const closes = new Date(+b.endsAt + LATE);
  let s = b.session;
  if (!s) {
    const roomName = `lesson-${randomBytes(12).toString("hex")}`, roomUrl = await createRoom(roomName, new Date(+b.startsAt - EARLY), closes, isMinor(b.student) ? 3 : 2);
    s = await db.lessonSession.upsert({ where: { bookingId }, create: { bookingId, provider: videoProvider(), roomName, roomUrl }, update: {}, include: { attendance: true } });
  }
  await db.attendance.upsert({ where: { sessionId_userId: { sessionId: s.id, userId } }, create: { sessionId: s.id, userId }, update: { lastSeen: new Date() } });
  if (role === "student" && !s.admitted) return { state: await roomState(bookingId, userId), video: null };
  return { state: await roomState(bookingId, userId), video: await joinVideo(s, role === "teacher" ? b.teacher.user.name : b.student.name, role === "teacher", closes) };
}
export async function roomState(bookingId: string, userId: string) {
  const { b, role } = await access(bookingId, userId), other = role === "teacher" ? b.studentId : b.teacher.userId;
  if (b.session && roomOpen(b)) await db.attendance.updateMany({ where: { sessionId: b.session.id, userId }, data: { lastSeen: new Date() } });
  const seen = b.session?.attendance.find((a) => a.userId === other)?.lastSeen;
  return { role, status: b.status, admitted: b.session?.admitted ?? false, otherHere: Boolean(seen && Date.now() - +seen < 25_000), startedAt: b.session?.startedAt?.toISOString() ?? null, endsAt: b.endsAt.toISOString(), open: roomOpen(b) };
}
export async function admit(bookingId: string, userId: string) {
  const { b, role } = await access(bookingId, userId);
  if (role !== "teacher" || !b.session || !roomOpen(b)) throw new UserError("Only the teacher can let someone in.");
  if (!b.session.attendance.some((a) => a.userId === b.studentId)) throw new UserError("Your student isn't here yet.");
  await db.$transaction(async (tx) => {
    await tx.lessonSession.update({ where: { bookingId }, data: { admitted: true, startedAt: b.session!.startedAt ?? new Date() } });
    const r = await tx.booking.updateMany({ where: { id: bookingId, status: "CONFIRMED" }, data: { status: "IN_PROGRESS" } });
    if (r.count) await tx.bookingEvent.create({ data: { bookingId, fromStatus: "CONFIRMED", toStatus: "IN_PROGRESS", actorId: userId } });
  });
}
/** A parent may watch their own child's running lesson. */
export async function watchLesson(bookingId: string, childId: string) {
  const b = await db.booking.findFirst({ where: { id: bookingId, studentId: childId }, include: { session: true } });
  return b?.session?.admitted && roomOpen(b) ? joinVideo(b.session, "Parent", false, new Date(+b.endsAt + LATE)) : null;
}
export async function endLesson(bookingId: string, userId: string) {
  const { b, role } = await access(bookingId, userId);
  if (role !== "teacher") throw new UserError("Only the teacher can end the lesson.");
  if (b.status !== "IN_PROGRESS") throw new UserError("The lesson hasn't started yet.");
  await finishLesson(bookingId, userId);
}
