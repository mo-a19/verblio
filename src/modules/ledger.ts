import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { money, split } from "@/lib/money";
import { getSettings } from "./settings";
/** Double-entry ledger. Accounts are plain names; a positive balance is money we owe to, or hold for, that account. */
export const student = (id: string) => `student:${id}`, held = (id: string) => `held:${id}`, teacher = (id: string) => `teacher:${id}`;
export const OUTSIDE = "outside", COMMISSION = "commission", ADJUSTMENTS = "adjustments";
type Line = [account: string, amountMinor: number];
type Reader = Pick<Tx, "ledgerEntry">;
/** Records one event. The key makes a repeated event harmless; the database refuses anything that doesn't add up to zero. */
export async function post(tx: Tx, key: string, type: string, currency: string, lines: Line[], note?: string) {
  const list = lines.filter(([, n]) => n !== 0);
  if (!list.length || (await tx.ledgerTransaction.findUnique({ where: { key } }))) return false;
  await tx.ledgerTransaction.create({ data: { key, type, note, entries: { create: list.map(([account, amountMinor]) => ({ account, amountMinor, currency })) } } });
  return true;
}
export async function balance(d: Reader, account: string, currency: string) {
  return (await d.ledgerEntry.aggregate({ where: { account, currency }, _sum: { amountMinor: true } }))._sum.amountMinor ?? 0;
}
export async function balances(account: string, d: Reader = db) {
  const rows = await d.ledgerEntry.groupBy({ by: ["currency"], where: { account }, _sum: { amountMinor: true }, orderBy: { currency: "asc" } });
  return rows.map((r) => ({ currency: r.currency, minor: r._sum.amountMinor ?? 0 })).filter((r) => r.minor !== 0);
}
/** One wallet, one change at a time. */
export const lockUser = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
/** Moves money out of a student's credit, or refuses if there isn't enough. */
export async function spend(tx: Tx, userId: string, to: string, amount: number, currency: string, key: string, type: string, note?: string) {
  if (!amount) return;
  await lockUser(tx, userId);
  const has = await balance(tx, student(userId), currency);
  if (has < amount) throw new UserError(`You need ${money(amount - Math.max(0, has), currency)} more credit.`);
  await post(tx, key, type, currency, [[student(userId), -amount], [to, amount]], note);
}
type Held = { id: string; studentId: string; currency: string };
/** Gives held money back to the student as credit. Does nothing for lessons booked before payments existed. */
export async function release(tx: Tx, b: Held, note: string) {
  const n = await balance(tx, held(b.id), b.currency);
  if (n > 0) await post(tx, `release:${b.id}`, "release", b.currency, [[held(b.id), -n], [student(b.studentId), n]], note);
}
/** Splits held money between the teacher and the platform. The teacher can be paid once the waiting time is over. */
export async function earn(tx: Tx, ref: { id: string; kind: "booking" | "course"; teacherId: string; currency: string; commissionBps: number }, note: string) {
  const gross = await balance(tx, held(ref.id), ref.currency);
  if (gross <= 0) return;
  const { commission, teacher: net } = split(gross, ref.commissionBps), wait = (await getSettings(tx)).payoutWaitHours;
  if (!(await post(tx, `earn:${ref.id}`, "earn", ref.currency, [[held(ref.id), -gross], [teacher(ref.teacherId), net], [COMMISSION, commission]], note))) return;
  await tx.earning.create({ data: { teacherId: ref.teacherId, ...(ref.kind === "booking" ? { bookingId: ref.id } : { enrolmentId: ref.id }), grossMinor: gross, commissionMinor: commission, netMinor: net, currency: ref.currency, availableAt: new Date(Date.now() + wait * 36e5) } });
}
export async function moveHeld(tx: Tx, from: string, to: string, currency: string) {
  const n = await balance(tx, held(from), currency);
  if (n > 0) await post(tx, `move:${from}`, "move", currency, [[held(from), -n], [held(to), n]], "Lesson moved");
}
