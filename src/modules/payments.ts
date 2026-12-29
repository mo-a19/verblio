import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { isMinor } from "@/lib/age";
import { fromMinor, money, toMinor } from "@/lib/money";
import type { Prisma } from "@/generated/prisma/client";
import { confirmBooking } from "./bookings";
import { enrol } from "./courses";
import { sendEmail } from "./email";
import * as L from "./ledger";
import { getSettings } from "./settings";
import { createCheckout, getCheckout, paymentMode, refundCard, StripeRefused } from "./stripe";
const site = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
/** Card companies refuse very small charges, so the smallest top-up is one main unit (100 for yen). */
export const smallest = (currency: string) => Math.max(100, toMinor(1, currency));
type Start = { userId: string; amountMinor: number; currency: string; bookingId?: string; courseId?: string; byParent?: boolean };
/** Starts a card payment and returns the page to open. */
export async function startPayment(p: Start) {
  const mode = paymentMode(), u = await db.user.findUniqueOrThrow({ where: { id: p.userId } });
  if (mode === "off") throw new UserError("Card payments aren't switched on yet. Please contact us.");
  if (u.role !== "STUDENT") throw new UserError("Only student accounts can add credit.");
  if (isMinor(u) && !p.byParent) throw new UserError("Please ask your parent to add credit on their parent page.");
  if (!(await db.currency.findFirst({ where: { code: p.currency, enabled: true } }))) throw new UserError("That currency isn't available.");
  if (!Number.isInteger(p.amountMinor) || p.amountMinor < smallest(p.currency) || fromMinor(p.amountMinor, p.currency) > 100_000 || (p.currency !== "JPY" && fromMinor(p.amountMinor, p.currency) > 2000)) throw new UserError("Please choose an amount between 1 and 2,000.");
  if ((await db.payment.count({ where: { userId: p.userId, createdAt: { gt: new Date(Date.now() - 36e5) } } })) >= 20) throw new UserError("That's a lot of payments in one hour. Please try again later.");
  const row = await db.payment.create({ data: { userId: p.userId, amountMinor: p.amountMinor, currency: p.currency, provider: mode, bookingId: p.bookingId, courseId: p.courseId } });
  if (mode === "test") return { id: row.id, url: `/pay/${row.id}` };
  // A parent's private link is never sent to Stripe, so parents come back to the general parent page.
  const s = await createCheckout({ id: row.id, amountMinor: p.amountMinor, currency: p.currency, label: `${(await getSettings()).brandName} lesson credit`, back: p.byParent ? `${site()}/parent?paid=1` : `${site()}/pay/${row.id}` });
  await db.payment.update({ where: { id: row.id }, data: { providerRef: s.id } });
  return { id: row.id, url: s.url! };
}
/** Turns a finished payment into credit, once, then tries to finish what it was for. If that no longer works, the credit stays. */
export async function completePayment(id: string, intent: string | null = null) {
  const done = await db.$transaction(async (tx) => {
    const r = await tx.payment.updateMany({ where: { id, status: { not: "PAID" } }, data: { status: "PAID", paidAt: new Date(), providerPay: intent } });
    if (!r.count) return null;
    const p = await tx.payment.findUniqueOrThrow({ where: { id } });
    await L.post(tx, `pay:${id}`, "payment", p.currency, [[L.OUTSIDE, -p.amountMinor], [L.student(p.userId), p.amountMinor]], "Card payment");
    return p;
  });
  if (!done) return false;
  try {
    if (done.bookingId) await confirmBooking(done.bookingId, done.userId);
    if (done.courseId) await enrol(done.userId, done.courseId);
  } catch (e) { if (!(e instanceof UserError)) console.error(e); }
  const u = await db.user.findUniqueOrThrow({ where: { id: done.userId } });
  await sendEmail(u.email, "Payment received", `We received ${money(done.amountMinor, done.currency)}.${done.provider === "test" ? " This was a test payment. No card was charged." : ""}`);
  return true;
}
/** Used by the webhook and by the return page, whichever comes first. The amount is checked against our own record. */
export async function settleSession(s: { id: string; payment_status: string; status?: string; amount_total: number; currency: string; payment_intent: string | null }) {
  const p = await db.payment.findUnique({ where: { providerRef: s.id } });
  if (!p || p.provider !== "stripe") return false;
  if (s.payment_status === "paid") {
    if (s.amount_total !== p.amountMinor || s.currency.toUpperCase() !== p.currency) throw new Error(`Payment ${p.id} has the wrong amount`);
    return completePayment(p.id, s.payment_intent);
  }
  if (s.status === "expired") await db.payment.updateMany({ where: { id: p.id, status: "PENDING" }, data: { status: "FAILED" } });
  return false;
}
export async function checkPayment(id: string) {
  const p = await db.payment.findUnique({ where: { id } });
  if (p?.provider === "stripe" && p.status === "PENDING" && p.providerRef) await settleSession(await getCheckout(p.providerRef));
}
/** The pretend card. Refused unless test payments are switched on. */
export async function testPay(id: string, userId: string, works: boolean) {
  const p = await db.payment.findFirst({ where: { id, userId, provider: "test", status: { not: "PAID" } } });
  if (!p || paymentMode() !== "test") throw new UserError("This payment isn't waiting any more.");
  if (works) await completePayment(id); else await db.payment.update({ where: { id }, data: { status: "FAILED" } });
}
type Actor = { id: string; role: string };
const audit = (tx: Prisma.TransactionClient, actorId: string, action: string, targetType: string, targetId: string, after: object) => tx.auditLog.create({ data: { actorId, action, targetType, targetId, after } });
/** Sends unused credit back to the card it came from. */
export async function refundPayment(actor: Actor, paymentId: string, amountMinor: number, reason: string) {
  const s = await getSettings();
  if (!["ADMIN", "SUPER_ADMIN"].includes(actor.role)) throw new UserError("Only an admin can do that.");
  if (reason.trim().length < 3) throw new UserError("Please give a reason.");
  const { refund, p } = await db.$transaction(async (tx) => {
    const first = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } }); await L.lockUser(tx, first.userId);
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (p.status !== "PAID" || +p.paidAt! < Date.now() - s.refundDays * 864e5) throw new UserError(`Only payments from the last ${s.refundDays} days can go back to the card.`);
    if (!Number.isInteger(amountMinor) || amountMinor <= 0 || amountMinor > p.amountMinor - p.refundedMinor) throw new UserError("That's more than is left of this payment.");
    if (actor.role !== "SUPER_ADMIN" && amountMinor > toMinor(s.adminRefundLimit, p.currency)) throw new UserError(`Refunds above ${money(toMinor(s.adminRefundLimit, p.currency), p.currency)} need a super admin.`);
    if ((await L.balance(tx, L.student(p.userId), p.currency)) < amountMinor) throw new UserError("Only unused credit can be refunded.");
    const refund = await tx.refund.create({ data: { paymentId, amountMinor, reason, actorId: actor.id } });
    await tx.payment.update({ where: { id: paymentId }, data: { refundedMinor: { increment: amountMinor } } });
    await L.post(tx, `refund:${refund.id}`, "refund", p.currency, [[L.student(p.userId), -amountMinor], [L.OUTSIDE, amountMinor]], reason);
    await audit(tx, actor.id, "payment.refund", "Payment", paymentId, { amountMinor, currency: p.currency, reason });
    return { refund, p };
  });
  try { if (p.provider === "stripe") await refundCard(refund.id, p.providerPay!, amountMinor); }
  catch (e) {
    // A clear no from Stripe is undone. A timeout is not, because the refund may have gone through.
    if (!(e instanceof StripeRefused)) { console.error(e); throw new UserError("Stripe didn't answer. Check this refund in Stripe before trying again."); }
    await db.$transaction(async (tx) => {
      await tx.payment.update({ where: { id: paymentId }, data: { refundedMinor: { decrement: amountMinor } } });
      await L.post(tx, `refund-undo:${refund.id}`, "refund-undo", p.currency, [[L.OUTSIDE, -amountMinor], [L.student(p.userId), amountMinor]], "Refused by Stripe");
      await tx.refund.delete({ where: { id: refund.id } });
    });
    throw new UserError(`Stripe refused the refund: ${e.message}`);
  }
  await db.refund.update({ where: { id: refund.id }, data: { done: true } });
  await sendEmail((await db.user.findUniqueOrThrow({ where: { id: p.userId } })).email, "Refund sent", `We sent ${money(amountMinor, p.currency)} back to your card. It can take a few days to arrive.`);
}
/** Adds or removes credit by hand. Always leaves a reason behind. */
export async function adjustCredit(actor: Actor, userId: string, amountMinor: number, currency: string, reason: string, key: string) {
  if (actor.role !== "SUPER_ADMIN") throw new UserError("Only a super admin can do that.");
  if (reason.trim().length < 3) throw new UserError("Please give a reason.");
  if (!Number.isInteger(amountMinor) || !amountMinor || Math.abs(fromMinor(amountMinor, currency)) > 1_000_000) throw new UserError("Enter an amount.");
  await db.$transaction(async (tx) => {
    await L.lockUser(tx, userId);
    if (!(await tx.user.findFirst({ where: { id: userId, role: "STUDENT" } })) || !(await tx.currency.findUnique({ where: { code: currency } }))) throw new UserError("We couldn't find that student.");
    if ((await L.balance(tx, L.student(userId), currency)) + amountMinor < 0) throw new UserError("Credit can't go below zero.");
    if (await L.post(tx, `adjust:${key}`, "adjust", currency, [[L.ADJUSTMENTS, -amountMinor], [L.student(userId), amountMinor]], reason)) await audit(tx, actor.id, "credit.adjust", "User", userId, { amountMinor, currency, reason });
  });
}
/** Earnings past the waiting time, without an open safety report. */
export const payable = (now = new Date()): Prisma.EarningWhereInput => ({ payoutId: null, netMinor: { gt: 0 }, availableAt: { lte: now }, OR: [{ bookingId: null }, { booking: { reports: { none: { closedAt: null } } } }] });
/** Records money that was sent to a teacher outside this site. It doesn't move money by itself. */
export async function recordPayout(actor: Actor, teacherId: string, currency: string, expectedMinor: number, method: string, reference: string) {
  if (actor.role !== "SUPER_ADMIN") throw new UserError("Only a super admin can do that.");
  const p = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "TeacherProfile" WHERE id = ${teacherId} FOR UPDATE`;
    const list = await tx.earning.findMany({ where: { teacherId, currency, ...payable() } }), sum = list.reduce((n, e) => n + e.netMinor, 0);
    if (!sum || sum !== expectedMinor) throw new UserError("The amount has changed. Refresh the page and check it again.");
    const p = await tx.payout.create({ data: { teacherId, currency, amountMinor: sum, method, reference, actorId: actor.id } });
    await tx.earning.updateMany({ where: { id: { in: list.map((e) => e.id) } }, data: { payoutId: p.id } });
    await L.post(tx, `payout:${p.id}`, "payout", currency, [[L.teacher(teacherId), -sum], [L.OUTSIDE, sum]], `${method}, ${reference}`);
    await audit(tx, actor.id, "payout.record", "TeacherProfile", teacherId, { amountMinor: sum, currency, method, reference });
    return p;
  });
  const t = await db.teacherProfile.findUniqueOrThrow({ where: { id: teacherId }, include: { user: true } });
  await sendEmail(t.user.email, "Payout sent", `We sent you ${money(p.amountMinor, currency)} by ${method}. Reference: ${reference}`);
}
