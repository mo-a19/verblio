import { randomBytes, randomInt } from "node:crypto";
import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { isMinor } from "@/lib/age";
import { LANGUAGES } from "@/lib/languages";
import { when } from "@/lib/time";
import { occupying } from "./bookings";
import { sendEmail } from "./email";
import { createRoom, joinVideo } from "./video";
export const MARKS = ["fluency", "accuracy", "vocabulary", "content"] as const;
const MATCH = 30 * 60_000, EARLY = 10 * 60_000, LATE = 30 * 60_000, site = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const lock = async (tx: Tx, id: string) => { await tx.$queryRaw`SELECT id FROM "Competition" WHERE id = ${id} FOR UPDATE`; const c = await tx.competition.findUnique({ where: { id } }); if (!c) throw new UserError("We couldn't find that competition."); return c; };
const log = (tx: Tx, actorId: string, action: string, id: string, after: object = {}) => tx.auditLog.create({ data: { actorId, action, targetType: "Competition", targetId: id, after } });
export const competitionSchema = z.object({ title: z.string().trim().min(5, "Give it a title.").max(90), description: z.string().trim().min(10, "Describe the competition.").max(2000), languageCode: z.string().refine((c) => LANGUAGES.some((l) => l.code === c), "Choose a language."), prize: z.string().trim().max(160), maxEntries: z.coerce.number().int().min(2).max(256), closesAt: z.date("Enter when sign-up closes."), startsAt: z.date("Enter when it starts.") }).refine((v) => v.startsAt >= v.closesAt, "It can't start before sign-up closes.");
export async function createCompetition(actorId: string, input: unknown) {
  const v = competitionSchema.parse(input); if (v.closesAt <= new Date()) throw new UserError("Sign-up needs to close in the future.");
  return db.$transaction(async (tx) => { const c = await tx.competition.create({ data: { ...v, status: "OPEN" } }); await log(tx, actorId, "competition.create", c.id); return c; });
}
export async function cancelCompetition(actorId: string, id: string) {
  await db.$transaction(async (tx) => { const c = await lock(tx, id); if (!["OPEN", "RUNNING"].includes(c.status)) throw new UserError("This competition is already over."); await tx.competition.update({ where: { id }, data: { status: "CANCELLED" } }); await log(tx, actorId, "competition.cancel", id); });
  for (const e of await db.competitionEntry.findMany({ where: { competitionId: id }, include: { user: true, competition: true } })) await sendEmail(e.user.email, "Competition cancelled", `"${e.competition.title}" won't take place.`);
}
export async function joinCompetition(userId: string, id: string) {
  await db.$transaction(async (tx) => {
    const c = await lock(tx, id), u = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (u.role !== "STUDENT" || u.suspended) throw new UserError("Only student accounts can take part.");
    if (isMinor(u) || u.guardianEmail) throw new UserError("Competitions are for adults for now.");
    if (c.status !== "OPEN" || c.closesAt <= new Date()) throw new UserError("Sign-up has closed.");
    if (await tx.competitionEntry.findUnique({ where: { competitionId_userId: { competitionId: id, userId } } })) return;
    if ((await tx.competitionEntry.count({ where: { competitionId: id } })) >= c.maxEntries) throw new UserError("All places are taken.");
    await tx.competitionEntry.create({ data: { competitionId: id, userId } });
  });
}
export async function leaveCompetition(userId: string, id: string) {
  await db.$transaction(async (tx) => { const c = await lock(tx, id); if (c.status !== "OPEN") throw new UserError("The competition has already started."); await tx.competitionEntry.deleteMany({ where: { competitionId: id, userId } }); });
}
/** Groups of up to four, as even as possible: 5 people become 3 and 2, never 4 and 1. */
export function groupsOf<T>(people: T[]) {
  const n = Math.ceil(people.length / 4), out: T[][] = Array.from({ length: n }, () => []);
  people.forEach((p, i) => out[i % n].push(p)); return out;
}
/** Draws the next round. The first round uses everyone; later rounds use the people who went through. */
export async function drawRound(actorId: string, id: string, startsAt: Date, judgeIds: string[]) {
  if (!(+startsAt > Date.now())) throw new UserError("Choose a start time in the future.");
  const mail = await db.$transaction(async (tx) => {
    const c = await lock(tx, id); let pool: string[];
    if (c.status === "OPEN") {
      if (c.closesAt > new Date()) throw new UserError("Sign-up is still open."); if (startsAt < c.startsAt) throw new UserError("The first round can't be earlier than the date we announced.");
      pool = (await tx.competitionEntry.findMany({ where: { competitionId: id, user: { suspended: false } } })).map((e) => e.id);
      if (pool.length < 2) throw new UserError("At least two people are needed.");
    } else if (c.status === "RUNNING") {
      if (await tx.match.count({ where: { competitionId: id, round: c.round, finishedAt: null } })) throw new UserError("Some groups still need their scores.");
      pool = (await tx.matchSeat.findMany({ where: { advanced: true, match: { competitionId: id, round: c.round } } })).map((s) => s.entryId);
    } else throw new UserError("This competition is over.");
    if (pool.length < 2) { if (pool[0]) await tx.competitionEntry.update({ where: { id: pool[0] }, data: { place: 1 } }); await tx.competition.update({ where: { id }, data: { status: "FINISHED" } }); await log(tx, actorId, "competition.finish", id); return []; }
    const judges = await tx.teacherProfile.findMany({ where: { id: { in: judgeIds }, status: "APPROVED", user: { suspended: false }, languages: { some: { code: c.languageCode, relation: { in: ["TEACHES", "NATIVE"] } } } }, include: { user: true }, orderBy: { id: "asc" } });
    if (!judges.length) throw new UserError("Choose at least one judge who teaches this language.");
    for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const round = c.round + 1, matches = [];
    for (const [i, g] of groupsOf(pool).entries()) {
      const judge = judges[i % judges.length], from = new Date(+startsAt + Math.floor(i / judges.length) * MATCH), to = new Date(+from + MATCH);
      const busy = (await tx.booking.count({ where: { teacherId: judge.id, startsAt: { lt: to }, blockedUntil: { gt: from }, ...occupying(new Date()) } })) + (await tx.match.count({ where: { judgeId: judge.id, finishedAt: null, startsAt: { lt: to, gt: new Date(+from - MATCH) }, competition: { status: "RUNNING" } } }));
      if (busy) throw new UserError(`${judge.user.name} is busy at that time. Choose another time or judge.`);
      const m = await tx.match.create({ data: { competitionId: id, round, number: i + 1, judgeId: judge.id, startsAt: from, seats: { create: g.map((entryId) => ({ entryId })) } }, include: { seats: { include: { entry: { include: { user: true } } } } } });
      await tx.availabilityException.create({ data: { teacherId: judge.id, kind: "BLOCKED", startsAt: from, endsAt: to } }); // Nobody can book the judge during the round.
      matches.push({ title: c.title, judge: judge.user, m });
    }
    await tx.competition.update({ where: { id }, data: { status: "RUNNING", round } }); await log(tx, actorId, "competition.draw", id, { round, groups: matches.length });
    return matches;
  });
  for (const { title, judge, m } of mail) for (const u of [judge, ...m.seats.map((s) => s.entry.user)]) await sendEmail(u.email, `Your group in ${title}`, `Round ${m.round}, group ${m.number} starts ${when(m.startsAt, u.timezone)}. Open the room here: ${site()}/competitions/${id}/room/${m.id}`);
}
const mark = z.coerce.number().int().min(0).max(5);
/** The judge's scores close the group. Absent people get zeros and never go through. */
export async function scoreMatch(judgeUserId: string, matchId: string, input: Record<string, Record<string, unknown>>) {
  await db.$transaction(async (tx) => {
    const first = await tx.match.findFirst({ where: { id: matchId, judge: { userId: judgeUserId } } }); if (!first) throw new UserError("Only the judge can score this group.");
    const c = await lock(tx, first.competitionId), m = await tx.match.findUniqueOrThrow({ where: { id: matchId }, include: { seats: true } });
    if (m.finishedAt || c.status !== "RUNNING") throw new UserError("This group is already finished."); if (m.startsAt > new Date()) throw new UserError("You can score once the group has started.");
    const rows = m.seats.map((s) => { const v = Object.fromEntries(MARKS.map((k) => [k, mark.parse(input[s.entryId]?.[k])])) as Record<(typeof MARKS)[number], number>; return { entryId: s.entryId, ...v, total: MARKS.reduce((n, k) => n + v[k], 0) }; }).sort((a, b) => b.total - a.total);
    const final = (await tx.match.count({ where: { competitionId: c.id, round: m.round } })) === 1, cut = final ? 1 : 2;
    if (rows[cut] && rows[cut - 1].total === rows[cut].total && rows[cut].total > 0) throw new UserError(final ? "First place is a tie. Please change a score." : "Second place is a tie. Please change a score.");
    for (const [i, { entryId, ...v }] of rows.entries()) {
      await tx.matchSeat.update({ where: { matchId_entryId: { matchId, entryId } }, data: { ...v, advanced: !final && i < cut && v.total > 0 } });
      if (final && v.total > 0) await tx.competitionEntry.update({ where: { id: entryId }, data: { place: 1 + rows.filter((r) => r.total > v.total).length } });
    }
    await tx.match.update({ where: { id: matchId }, data: { finishedAt: new Date() } }); if (final) await tx.competition.update({ where: { id: c.id }, data: { status: "FINISHED" } });
  });
}
/** Lets the judge and the people in the group into their video room. */
export async function enterMatch(userId: string, matchId: string) {
  const m = await db.match.findFirst({ where: { id: matchId, OR: [{ judge: { userId } }, { seats: { some: { entry: { userId } } } }] }, include: { competition: true, judge: { include: { user: true } }, seats: { include: { entry: { include: { user: true } } }, orderBy: { entryId: "asc" } } } });
  if (!m) return null;
  const now = Date.now(), closes = new Date(+m.startsAt + MATCH + LATE), judge = m.judge.userId === userId, open = m.competition.status === "RUNNING" && !m.finishedAt && now >= +m.startsAt - EARLY && now <= +closes;
  let room = { roomName: m.roomName, roomUrl: m.roomUrl };
  if (open && !room.roomName) {
    const roomName = `match-${randomBytes(12).toString("hex")}`, roomUrl = await createRoom(roomName, new Date(+m.startsAt - EARLY), closes, 5);
    await db.match.updateMany({ where: { id: matchId, roomName: null }, data: { roomName, roomUrl } }); const r = await db.match.findUniqueOrThrow({ where: { id: matchId } }); room = { roomName: r.roomName, roomUrl: r.roomUrl };
  }
  const name = judge ? m.judge.user.name : m.seats.find((s) => s.entry.userId === userId)!.entry.user.name;
  return { m, judge, open, video: open ? await joinVideo({ roomName: room.roomName!, roomUrl: room.roomUrl }, name, judge, closes) : null };
}
