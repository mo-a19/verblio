import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { isMinor } from "@/lib/age";
import { sendEmail } from "./email";
import type { Prisma } from "@/generated/prisma/client";
const site = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const include = { student: { include: { guardian: true } }, teacher: { include: { user: true } } } as const;
const hasLesson = (studentId: string, teacherId: string) => db.booking.count({ where: { studentId, teacherId, status: { in: ["PENDING_APPROVAL", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "RESCHEDULED", "NO_SHOW"] } } });
/** Email addresses, links and phone numbers. Not perfect, but it stops the easy cases when a child is in the chat. */
export const hasContact = (t: string) => /\S+@\S+|https?:|www\.|\b[a-z0-9-]+\.(com|net|org|io|me|co|uk|in|pk)\b|(?:\d[\s().-]*){7,}/i.test(t);
type Me = { id: string; role: string };
const mine = (me: Me): Prisma.ConversationWhereInput => (me.role === "TEACHER" ? { teacher: { userId: me.id } } : { studentId: me.id });
/** Adults may write to any teacher. Teachers, and children, need a lesson together first. */
export async function openChat(me: Me, otherId: string) {
  const [studentId, teacherId] = me.role === "TEACHER" ? [otherId, (await db.teacherProfile.findUniqueOrThrow({ where: { userId: me.id } })).id] : [me.id, otherId];
  const old = await db.conversation.findUnique({ where: { studentId_teacherId: { studentId, teacherId } } }); if (old) return old;
  const [s, t] = await Promise.all([db.user.findUnique({ where: { id: studentId } }), db.teacherProfile.findFirst({ where: { id: teacherId, status: "APPROVED", user: { suspended: false } } })]);
  if (!s || s.role !== "STUDENT" || !t || !["STUDENT", "TEACHER"].includes(me.role)) throw new UserError("You can't write to this person.");
  if ((me.role === "TEACHER" || isMinor(s)) && !(await hasLesson(studentId, teacherId))) throw new UserError(me.role === "TEACHER" ? "You can write once this student has booked a lesson." : "You can write to this teacher after you book a lesson.");
  return db.conversation.upsert({ where: { studentId_teacherId: { studentId, teacherId } }, create: { studentId, teacherId }, update: {} });
}
export const listChats = (me: Me) => db.conversation.findMany({ where: mine(me), include: { ...include, messages: { orderBy: { createdAt: "desc" }, take: 1 }, _count: { select: { messages: { where: { readAt: null, senderId: { not: me.id } } } } } }, orderBy: { updatedAt: "desc" }, take: 100 });
export const unread = (me: Me) => db.message.count({ where: { readAt: null, senderId: { not: me.id }, conversation: mine(me) } });
export async function readChat(me: Me, id: string) {
  const c = await db.conversation.findFirst({ where: { id, ...mine(me) }, include: { ...include, messages: { orderBy: { createdAt: "desc" }, take: 200 } } });
  if (c) await db.message.updateMany({ where: { conversationId: id, senderId: { not: me.id }, readAt: null }, data: { readAt: new Date() } });
  return c;
}
export async function sendMessage(me: Me, id: string, text: string) {
  const c = await db.conversation.findFirst({ where: { id, ...mine(me) }, include }), body = text.trim();
  if (!c) throw new UserError("We couldn't find that chat.");
  if (!body) throw new UserError("Write a message first."); if (body.length > 2000) throw new UserError("Please keep it under 2,000 characters.");
  const minor = isMinor(c.student), other = me.role === "TEACHER" ? c.student : c.teacher.user, from = me.role === "TEACHER" ? c.teacher.user : c.student;
  if (c.student.suspended || c.teacher.user.suspended || c.teacher.status !== "APPROVED" || (minor && c.student.guardian?.status !== "ACTIVE")) throw new UserError("This chat is closed.");
  if (minor && hasContact(body)) throw new UserError("To keep young students safe, please don't share contact details or links.");
  if ((await db.message.count({ where: { senderId: me.id, createdAt: { gt: new Date(Date.now() - 6e5) } } })) >= 30) throw new UserError("You're writing very fast. Please wait a few minutes.");
  // One email per unread batch, not one for every message.
  const quiet = !(await db.message.count({ where: { conversationId: id, senderId: me.id, readAt: null } }));
  await db.$transaction([db.message.create({ data: { conversationId: id, senderId: me.id, body } }), db.conversation.update({ where: { id }, data: { updatedAt: new Date() } })]);
  if (quiet) await sendEmail(other.email, `New message from ${from.name}`, `${from.name} wrote to you. Read it here: ${site()}/messages/${id}`);
}
export async function reportChat(me: Me, id: string, reason: string) {
  if (reason.trim().length < 10) throw new UserError("Please tell us a little more.");
  const r = await db.conversation.updateMany({ where: { id, ...mine(me), reportedAt: null }, data: { reportedAt: new Date(), reportedBy: me.role === "TEACHER" ? "teacher" : "student", reportReason: reason.trim().slice(0, 3000), outcome: null } });
  if (!r.count) throw new UserError("We already have your report and are looking into it.");
}
