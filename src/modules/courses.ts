import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { isMinor } from "@/lib/age";
import { LANGUAGES, SPECIALTIES } from "@/lib/languages";
import { sendEmail } from "./email";
import * as L from "./ledger";
import { getSettings } from "./settings";
import { SAMPLE_EMAIL } from "./samples";
import { pretend } from "./stripe";
import { videoEmbed } from "./teachers";
export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"], LEVEL_NAME: Record<string, string> = { A1: "Beginner", A2: "Elementary", B1: "Intermediate", B2: "Upper intermediate", C1: "Advanced", C2: "Mastery" };
export const PASS = 70;
const question = z.object({ q: z.string().trim().min(3, "Write each question.").max(300), options: z.array(z.string().trim().min(1, "Fill in every answer.").max(200)).min(2).max(4), answer: z.number().int().min(0).max(3) }).refine((x) => x.answer < x.options.length, "Mark the right answer.");
export const quizSchema = z.array(question).max(20);
export type Quiz = z.infer<typeof quizSchema>;
export const quizOf = (v: unknown): Quiz => quizSchema.catch([]).parse(v);
export const courseSchema = z.object({
  title: z.string().trim().min(5, "Give the course a title.").max(90), summary: z.string().trim().min(10, "Write one line about the course.").max(160), description: z.string().trim().max(3000).default(""),
  languageCode: z.string().refine((c) => LANGUAGES.some((l) => l.code === c), "Choose a language."), level: z.string().refine((l) => LEVELS.includes(l), "Choose a level."), category: z.string().refine((c) => SPECIALTIES.includes(c), "Choose a topic."),
  priceMinor: z.number().int().min(0).max(100_000_000), currency: z.string(),
});
/** What the public may see. */
export const LIVE = { status: "PUBLISHED" as const, teacher: { status: "APPROVED" as const, user: { suspended: false } } };
const slugOf = (t: string) => `${t.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "course"}-${randomBytes(3).toString("hex")}`;
/** Only the author, and only while the course isn't live or being reviewed. Otherwise the review would mean nothing. */
async function editable(tx: Tx, id: string, teacherId: string) {
  const c = await tx.course.findFirst({ where: { id, teacherId } });
  if (!c) throw new UserError("We couldn't find that course.");
  if (!["DRAFT", "REJECTED"].includes(c.status)) throw new UserError("Take the course offline before you change it.");
  return c;
}
export async function saveCourse(teacherId: string, id: string | null, input: z.input<typeof courseSchema>) {
  const v = courseSchema.parse(input);
  if (!(await db.currency.findFirst({ where: { code: v.currency, enabled: true } }))) throw new UserError("That currency isn't available.");
  if (v.priceMinor > 0 && v.priceMinor < 100) throw new UserError("Choose a price of at least 1, or make it free.");
  return db.$transaction(async (tx) => {
    if (id) { await editable(tx, id, teacherId); return tx.course.update({ where: { id }, data: v }); }
    if ((await tx.course.count({ where: { teacherId } })) >= 50) throw new UserError("You've reached the limit of 50 courses.");
    return tx.course.create({ data: { ...v, teacherId, slug: slugOf(v.title) } });
  });
}
export async function saveLesson(teacherId: string, courseId: string, lessonId: string | null, input: { title: string; body: string; videoUrl: string; quiz: unknown }) {
  const v = z.object({ title: z.string().trim().min(3, "Give the lesson a title.").max(90), body: z.string().trim().max(20_000), videoUrl: z.string().trim().max(300), quiz: quizSchema }).parse(input);
  if (v.videoUrl && !videoEmbed(v.videoUrl)) throw new UserError("Please use a YouTube or Vimeo link.");
  if (!v.body && !v.videoUrl) throw new UserError("Add some text or a video.");
  const data = { ...v, videoUrl: v.videoUrl || null };
  return db.$transaction(async (tx) => {
    await editable(tx, courseId, teacherId);
    if (lessonId) { if (!(await tx.courseLesson.updateMany({ where: { id: lessonId, courseId }, data })).count) throw new UserError("We couldn't find that lesson."); return lessonId; }
    const n = await tx.courseLesson.aggregate({ where: { courseId }, _max: { position: true }, _count: true });
    if (n._count >= 100) throw new UserError("A course can have up to 100 lessons.");
    return (await tx.courseLesson.create({ data: { ...data, courseId, position: (n._max.position ?? 0) + 1 } })).id;
  });
}
export const removeLesson = (teacherId: string, courseId: string, id: string) => db.$transaction(async (tx) => { await editable(tx, courseId, teacherId); await tx.courseLesson.deleteMany({ where: { id, courseId } }); });
export const moveUp = (teacherId: string, courseId: string, id: string) => db.$transaction(async (tx) => {
  await editable(tx, courseId, teacherId);
  const me = await tx.courseLesson.findFirst({ where: { id, courseId } }), up = me && (await tx.courseLesson.findFirst({ where: { courseId, position: { lt: me.position } }, orderBy: { position: "desc" } }));
  if (me && up) { await tx.courseLesson.update({ where: { id: me.id }, data: { position: up.position } }); await tx.courseLesson.update({ where: { id: up.id }, data: { position: me.position } }); }
});
export async function submitCourse(teacherId: string, id: string) {
  const t = await db.teacherProfile.findUniqueOrThrow({ where: { id: teacherId } });
  if (t.status !== "APPROVED") throw new UserError("Your teacher profile needs to be live first.");
  if (!(await db.courseLesson.count({ where: { courseId: id } }))) throw new UserError("Add at least one lesson first.");
  if (!(await db.course.updateMany({ where: { id, teacherId, status: { in: ["DRAFT", "REJECTED"] } }, data: { status: "SUBMITTED", reviewNote: null } })).count) throw new UserError("This course has already been sent.");
}
export async function takeOffline(teacherId: string, id: string) {
  if (!(await db.course.updateMany({ where: { id, teacherId, status: { in: ["PUBLISHED", "SUBMITTED"] } }, data: { status: "DRAFT" } })).count) throw new UserError("This course is already offline.");
}
export async function decideCourse(actorId: string, id: string, ok: boolean, note: string) {
  if (!ok && !note.trim()) throw new UserError("Please tell the teacher what to change.");
  const c = await db.course.findUniqueOrThrow({ where: { id }, include: { teacher: { include: { user: true } } } });
  await db.$transaction(async (tx) => {
    const r = await tx.course.updateMany({ where: { id, status: { in: ok ? ["SUBMITTED"] : ["SUBMITTED", "PUBLISHED"] } }, data: ok ? { status: "PUBLISHED", publishedAt: new Date(), reviewNote: null } : { status: "REJECTED", reviewNote: note.trim().slice(0, 1000) } });
    if (!r.count) throw new UserError("Someone has already decided this. Refresh the page.");
    await tx.auditLog.create({ data: { actorId, action: ok ? "course.publish" : "course.reject", targetType: "Course", targetId: id, after: { note } } });
  });
  await sendEmail(c.teacher.user.email, ok ? "Your course is live" : "Your course needs changes", ok ? `Students can now join "${c.title}".` : note);
}
/** A paid sample course can be bought with test money, never with real money. */
export const sellable = (c: { priceMinor: number; teacher: { user: { email: string } } }) => { if (c.priceMinor && !pretend() && c.teacher.user.email === SAMPLE_EMAIL) throw new UserError("This course isn't on sale yet."); };
/** Joins a course and pays for it from credit. Repeating it changes nothing. */
export async function enrol(userId: string, courseId: string) {
  const s = await getSettings();
  return db.$transaction(async (tx) => {
    await L.lockUser(tx, userId);
    const already = await tx.enrolment.findUnique({ where: { courseId_userId: { courseId, userId } } }); if (already) return already;
    const c = await tx.course.findFirst({ where: { id: courseId, ...LIVE }, include: { teacher: { include: { user: true } } } }), u = await tx.user.findUniqueOrThrow({ where: { id: userId }, include: { guardian: true } });
    if (!c) throw new UserError("This course isn't available any more.");
    if (u.role !== "STUDENT" || u.suspended) throw new UserError("Only student accounts can join a course.");
    if (isMinor(u) && (u.guardian?.status !== "ACTIVE" || !c.teacher.checkedAt)) throw new UserError("Your parent or guardian needs to agree first.");
    sellable(c); const id = randomUUID();
    await L.spend(tx, userId, L.held(id), c.priceMinor, c.currency, `course:${id}`, "course", c.title);
    const e = await tx.enrolment.create({ data: { id, courseId, userId, priceMinor: c.priceMinor, currency: c.currency } });
    await L.earn(tx, { id, kind: "course", teacherId: c.teacherId, currency: c.currency, commissionBps: Math.round(s.commissionPercent * 100) }, c.title);
    return e;
  });
}
/** Marks a lesson as done. A quiz is checked here, so the right answers never reach the browser first. */
export async function completeLesson(userId: string, lessonId: string, answers: (number | null)[]) {
  const l = await db.courseLesson.findUnique({ where: { id: lessonId } }), e = l && (await db.enrolment.findUnique({ where: { courseId_userId: { courseId: l.courseId, userId } } }));
  if (!l || !e) throw new UserError("Join the course first.");
  const quiz = quizOf(l.quiz), right = quiz.filter((q, i) => answers[i] === q.answer).length, score = quiz.length ? Math.round((right / quiz.length) * 100) : null;
  if (score !== null && score < PASS) return { passed: false, score, finished: false };
  return db.$transaction(async (tx) => {
    const key = { enrolmentId: e.id, lessonId }, old = await tx.lessonProgress.findUnique({ where: { enrolmentId_lessonId: key } });
    await tx.lessonProgress.upsert({ where: { enrolmentId_lessonId: key }, create: { ...key, score }, update: { score: Math.max(old?.score ?? 0, score ?? 0) || score } });
    const [all, done] = await Promise.all([tx.courseLesson.count({ where: { courseId: l.courseId } }), tx.lessonProgress.count({ where: { enrolmentId: e.id } })]), finished = done >= all;
    if (finished) await tx.enrolment.updateMany({ where: { id: e.id, completedAt: null }, data: { completedAt: new Date(), certificateCode: randomBytes(9).toString("base64url") } });
    return { passed: true, score, finished };
  });
}
