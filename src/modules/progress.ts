import { z } from "zod";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { at } from "@/lib/time";
import { isMinor } from "@/lib/age";
import { sendEmail } from "./email";
export const SKILLS = ["speaking", "listening", "vocabulary", "grammar", "pronunciation"] as const;
const score = z.coerce.number("Rate every skill.").int().min(1, "Rate every skill.").max(5), words = z.string().trim().min(5, "Please write a little more.").max(2000);
export const evaluationSchema = z.object({ speaking: score, listening: score, vocabulary: score, grammar: score, pronunciation: score, strengths: words, nextSteps: words });
/** A teacher's notes on a finished lesson. The teacher can correct them later. */
export async function evaluate(teacherUserId: string, bookingId: string, input: unknown) {
  const v = evaluationSchema.parse(input), b = await db.booking.findFirst({ where: { id: bookingId, teacher: { userId: teacherUserId } }, include: { student: true, teacher: { include: { user: true } }, evaluation: true } });
  if (!b) throw new UserError("We couldn't find that lesson.");
  if (b.status !== "COMPLETED") throw new UserError("You can add notes after the lesson is completed.");
  await db.evaluation.upsert({ where: { bookingId }, create: { ...v, bookingId, studentId: b.studentId, teacherId: b.teacherId }, update: v });
  if (!b.evaluation) await sendEmail(b.student.email, "Notes from your lesson", `${b.teacher.user.name} wrote down what went well and what to practise next.`);
}
/** Badges come from real records each time, so they can't be edited or go out of date. */
export async function badges(userId: string) {
  const [lessons, courses, played, won, dates] = await Promise.all([
    db.booking.count({ where: { studentId: userId, status: "COMPLETED" } }), db.enrolment.count({ where: { userId, completedAt: { not: null } } }), db.matchSeat.count({ where: { entry: { userId }, total: { gt: 0 } } }), db.competitionEntry.count({ where: { userId, place: 1 } }),
    db.booking.findMany({ where: { studentId: userId, status: "COMPLETED" }, select: { startsAt: true }, orderBy: { startsAt: "desc" }, take: 400 }),
  ]);
  return { lessons, streak: bestStreak(dates.map((d) => d.startsAt)), list: [
    ["First lesson", "Finish one lesson", lessons >= 1], ["Getting going", "Finish 5 lessons", lessons >= 5], ["Regular", "Finish 25 lessons", lessons >= 25], ["Four in a row", "A lesson every week for 4 weeks", bestStreak(dates.map((d) => d.startsAt)) >= 4],
    ["Course complete", "Finish a course", courses >= 1], ["Contender", "Take part in a competition", played >= 1], ["Champion", "Win a competition", won >= 1],
  ] as [string, string, boolean][] };
}
/** The longest run of weeks with at least one finished lesson. */
export function bestStreak(dates: Date[]) {
  const weeks = [...new Set(dates.map((d) => Math.round(at(d, "UTC").startOf("week").toMillis() / (7 * 864e5))))].sort((a, b) => a - b);
  let best = 0, run = 0; weeks.forEach((w, i) => { run = i && w === weeks[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }); return best;
}
export const shortName = (n: string) => { const [a, ...r] = n.trim().split(/\s+/); return r.length ? `${a} ${r.at(-1)![0].toUpperCase()}.` : a; };
/** Ranked by time spent in finished lessons this month, not by marks, so teachers can't lift their own students. Adults who opted in only. */
export async function leaderboard(now = new Date()) {
  const from = at(now, "UTC").startOf("month").toJSDate();
  const rows = await db.$queryRaw<{ id: string; minutes: number }[]>`SELECT b."studentId" AS id, SUM(EXTRACT(EPOCH FROM b."endsAt" - b."startsAt") / 60)::int AS minutes FROM "Booking" b JOIN "User" u ON u.id = b."studentId" WHERE b.status = 'COMPLETED' AND b."startsAt" >= ${from} AND b."startsAt" <= ${now} AND u."onBoard" AND NOT u.suspended GROUP BY 1 HAVING COUNT(*) >= 3 ORDER BY 2 DESC, 1 LIMIT 40`;
  const people = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.id) } } })).map((u) => [u.id, u]));
  return rows.filter((r) => !isMinor(people.get(r.id)!)).slice(0, 10).map((r) => ({ id: r.id, name: shortName(people.get(r.id)!.name), hours: Math.round((r.minutes / 60) * 10) / 10 }));
}
