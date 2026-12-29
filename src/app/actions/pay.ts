"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { money, toMinor } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { confirmBooking } from "@/modules/bookings";
import { byToken } from "@/modules/children";
import { enrol, sellable } from "@/modules/courses";
import { sendEmail } from "@/modules/email";
import { balance, student } from "@/modules/ledger";
import * as P from "@/modules/payments";
const cash = z.object({ amount: z.coerce.number("Enter an amount.").positive("Enter an amount.").max(1_000_000), currency: z.string().length(3) });
const read = (d: FormData) => { const v = cash.parse({ amount: d.get("amount"), currency: d.get("currency") }); return { currency: v.currency, amountMinor: toMinor(v.amount, v.currency) }; };
/** Pays from credit when there is enough. Otherwise only the missing part goes on the card. */
export async function payBooking(id: string) {
  const u = await requireUser("STUDENT");
  return run(async () => {
    const b = await db.booking.findFirst({ where: { id, studentId: u.id } }); if (!b) throw new UserError("We couldn't find that lesson.");
    const short = b.priceMinor - (await balance(db, student(u.id), b.currency));
    if (short <= 0 || b.status !== "HELD") { await confirmBooking(id, u.id); redirect(`/lessons/${id}?new=1`); }
    if (!b.holdExpiresAt || b.holdExpiresAt <= new Date()) throw new UserError("Your hold ran out. Please choose a time again.");
    redirect((await P.startPayment({ userId: u.id, currency: b.currency, amountMinor: Math.max(short, P.smallest(b.currency)), bookingId: id })).url);
  });
}
export async function buyCourse(id: string) {
  const u = await requireUser("STUDENT");
  return run(async () => {
    const c = await db.course.findUnique({ where: { id }, include: { teacher: { include: { user: true } } } }); if (!c) throw new UserError("We couldn't find that course.");
    const short = c.priceMinor - (await balance(db, student(u.id), c.currency));
    if (short <= 0 || (await db.enrolment.findUnique({ where: { courseId_userId: { courseId: id, userId: u.id } } }))) { await enrol(u.id, id); revalidatePath("/", "layout"); redirect(`/courses/${c.slug}?new=1`); }
    sellable(c); redirect((await P.startPayment({ userId: u.id, currency: c.currency, amountMinor: Math.max(short, P.smallest(c.currency)), courseId: id })).url);
  });
}
export async function addCredit(_: State, d: FormData) { const u = await requireUser("STUDENT"); return run(async () => { redirect((await P.startPayment({ userId: u.id, ...read(d) })).url); }); }
export async function testPayAction(id: string, works: boolean) { const u = await requireUser("STUDENT"); return run(async () => { await P.testPay(id, u.id, works); revalidatePath("/", "layout"); redirect(`/pay/${id}`); }); }
/** The parent pays for a child. In test mode the pretend payment succeeds at once. */
export async function parentCredit(token: string, _: State, d: FormData) {
  return run(async () => {
    const g = await byToken(token); if (g?.status !== "ACTIVE") throw new UserError("This link has expired. Please ask for a new one.");
    const v = read(d), p = await P.startPayment({ userId: g.userId, ...v, byParent: true });
    if (!p.url.startsWith("/")) redirect(p.url);
    await P.testPay(p.id, g.userId, true); revalidatePath("/parent", "layout"); return `${money(v.amountMinor, v.currency)} of test credit added.`;
  });
}
/** A child can't pay, so this asks the parent. At most one email an hour. */
export async function askParent() {
  const u = await requireUser("STUDENT");
  return run(async () => {
    if (!u.guardianEmail) throw new UserError("This only works for accounts with a parent."); const subject = `${u.name} asks you to add lesson credit`;
    if (await db.emailMessage.findFirst({ where: { to: u.guardianEmail, subject, createdAt: { gt: new Date(Date.now() - 36e5) } } })) return "We've already asked your parent. Please give them a little time.";
    await sendEmail(u.email, subject, `${u.name} wants to book and needs more credit. You can add it on your parent page.`); return "We've emailed your parent.";
  });
}
const admin = () => requireUser("ADMIN", "SUPER_ADMIN");
export async function refundAction(id: string, currency: string, _: State, d: FormData) { const a = await admin(); return run(async () => { await P.refundPayment(a, id, toMinor(cash.shape.amount.parse(d.get("amount")), currency), String(d.get("reason") ?? "")); revalidatePath("/admin/payments"); return "Refund sent."; }); }
export async function adjustAction(key: string, _: State, d: FormData) {
  const a = await requireUser("SUPER_ADMIN");
  return run(async () => {
    const who = String(d.get("email") ?? "").trim().toLowerCase(), u = await db.user.findFirst({ where: { OR: [{ email: who }, { email: `${who}@child.invalid` }] } }); if (!u) throw new UserError("No student has that email or username.");
    const v = read(d); await P.adjustCredit(a, u.id, d.get("way") === "remove" ? -v.amountMinor : v.amountMinor, v.currency, String(d.get("reason") ?? ""), key); revalidatePath("/admin/payments"); return "Credit changed.";
  });
}
export async function payoutAction(teacherId: string, currency: string, amountMinor: number, _: State, d: FormData) {
  const a = await requireUser("SUPER_ADMIN");
  return run(async () => { const v = z.object({ method: z.string().trim().min(2, "How did you send it?").max(60), reference: z.string().trim().min(2, "Enter the reference.").max(120) }).parse({ method: d.get("method"), reference: d.get("reference") }); await P.recordPayout(a, teacherId, currency, amountMinor, v.method, v.reference); revalidatePath("/admin/payments"); return "Recorded."; });
}