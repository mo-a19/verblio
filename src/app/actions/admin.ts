"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import { saveCurrencies, saveSettings } from "@/modules/settings";
import { emailMode, lastEmailError, madeUp, sendEmail } from "@/modules/email";
import { hideSamples, showSamples } from "@/modules/samples";
import { checkKey, paymentMode } from "@/modules/stripe";
const admin = () => requireUser("ADMIN", "SUPER_ADMIN");
export async function decideTeacher(id: string, _: State, d: FormData) {
  const a = await admin();
  return run(async () => {
    const to = z.enum(["APPROVED", "REJECTED", "SUSPENDED"]).parse(d.get("decision")), note = String(d.get("note") ?? "").trim().slice(0, 1000);
    if (to !== "APPROVED" && !note) throw new UserError("Please tell the teacher why.");
    const passed = String(d.get("checkNote") ?? "").trim().slice(0, 1000), met = new Date(String(d.get("interviewed") ?? ""));
    const from = { APPROVED: ["SUBMITTED", "SUSPENDED"], REJECTED: ["SUBMITTED"], SUSPENDED: ["APPROVED"] }[to] as ("SUBMITTED" | "SUSPENDED" | "APPROVED")[];
    const t = await db.teacherProfile.findUniqueOrThrow({ where: { id }, include: { user: true } }), first = to === "APPROVED" && !t.checkedAt;
    if (first && (Number.isNaN(+met) || met > new Date())) throw new UserError("Enter the date you interviewed this teacher.");
    if (first && (d.get("passed") !== "on" || passed.length < 5)) throw new UserError("Write how the background check was done, and tick that it was passed.");
    await db.$transaction(async (tx) => {
      const r = await tx.teacherProfile.updateMany({ where: { id, status: { in: from } }, data: { status: to, reviewNote: to === "APPROVED" ? null : note, ...(first ? { interviewedAt: met, checkedAt: new Date(), checkNote: passed } : {}) } });
      if (!r.count) throw new UserError("Someone has already decided this. Refresh the page.");
      await tx.auditLog.create({ data: { actorId: a.id, action: `teacher.${to.toLowerCase()}`, targetType: "TeacherProfile", targetId: id, before: { status: t.status }, after: { status: to, note } } });
    });
    await sendEmail(t.user.email, to === "APPROVED" ? "Your teacher profile is live" : to === "REJECTED" ? "Your teacher profile needs changes" : "Your teacher profile is paused", to === "APPROVED" ? "Good news: students can now find and book you." : note);
    revalidatePath("/", "layout"); return "Decision saved. We've emailed the teacher.";
  });
}
export async function checkCredential(id: string, checked: boolean) { const a = await admin(); await db.$transaction([db.credential.update({ where: { id }, data: { checked } }), db.auditLog.create({ data: { actorId: a.id, action: checked ? "credential.check" : "credential.uncheck", targetType: "Credential", targetId: id } })]); revalidatePath("/admin/teachers"); }
export async function suspendUser(id: string, suspended: boolean) {
  const a = await admin();
  return run(async () => {
    const u = await db.user.findUniqueOrThrow({ where: { id } });
    if (u.id === a.id) throw new UserError("You can't suspend yourself.");
    if (["ADMIN", "SUPER_ADMIN"].includes(u.role) && a.role !== "SUPER_ADMIN") throw new UserError("Only a super admin can do that.");
    await db.$transaction([db.user.update({ where: { id }, data: { suspended } }), db.session.deleteMany({ where: { userId: id } }), db.auditLog.create({ data: { actorId: a.id, action: suspended ? "user.suspend" : "user.restore", targetType: "User", targetId: id } })]);
    revalidatePath("/admin/people"); return suspended ? "Suspended." : "Restored.";
  });
}
export async function hideReview(id: string, hidden: boolean) {
  const a = await admin();
  await db.$transaction(async (tx) => {
    const r = await tx.review.update({ where: { id }, data: { hidden } }), g = await tx.review.aggregate({ where: { teacherId: r.teacherId, hidden: false }, _avg: { rating: true }, _count: true });
    await tx.teacherProfile.update({ where: { id: r.teacherId }, data: { ratingAvg: g._avg.rating ?? 0, ratingCount: g._count } });
    await tx.auditLog.create({ data: { actorId: a.id, action: hidden ? "review.hide" : "review.show", targetType: "Review", targetId: id } });
  });
  revalidatePath("/", "layout");
}
export async function setAdmin(id: string, on: boolean) {
  const a = await requireUser("SUPER_ADMIN");
  return run(async () => {
    const u = await db.user.findUniqueOrThrow({ where: { id }, include: { teacher: true } });
    if (u.role === "SUPER_ADMIN" || u.teacher || u.guardianEmail || (on && !u.emailVerified)) throw new UserError("Only a confirmed student account can become an admin.");
    await db.$transaction([db.user.update({ where: { id }, data: { role: on ? "ADMIN" : "STUDENT" } }), db.auditLog.create({ data: { actorId: a.id, action: on ? "admin.grant" : "admin.revoke", targetType: "User", targetId: id } })]);
    revalidatePath("/admin/people"); return "Saved.";
  });
}
export async function settingsAction(_: State, d: FormData) { const a = await requireUser("SUPER_ADMIN"); return run(async () => { await saveSettings(a.id, Object.fromEntries([...d].filter(([k]) => !k.startsWith("$")))); revalidatePath("/", "layout"); return "Saved. New bookings use these settings."; }); }
export async function currencyAction(_: State, d: FormData) { const a = await requireUser("SUPER_ADMIN"); return run(async () => { await saveCurrencies(a.id, String(d.get("main")), d.getAll("on").map(String)); revalidatePath("/", "layout"); return "Currencies saved."; }); }

export async function testEmailAction(_: State, d: FormData) {
  await requireUser("SUPER_ADMIN");
  return run(async () => {
    if (emailMode() === "off") throw new UserError("Email isn't set up yet. Add RESEND_API_KEY and EMAIL_FROM on your hosting, then restart the site.");
    const to = z.email("Please check the email address.").parse(String(d.get("to") ?? "").trim().toLowerCase());
    if (madeUp(to)) throw new UserError("That is a sample address, so nothing can arrive there. Use your own.");
    const since = new Date(); await sendEmail(to, "Test email", "This is a test. If you can read it in your inbox, sign-up emails work.");
    const error = await lastEmailError(to, since); if (error) throw new UserError(error);
    return emailMode() === "test" ? "Saved in the test mailbox. Nothing was really sent." : `Handed to Resend for ${to}. Check that inbox.`;
  });
}
export async function testStripeAction() {
  await requireUser("SUPER_ADMIN");
  return run(async () => {
    if (paymentMode() !== "stripe") throw new UserError("Stripe isn't set up yet. Add STRIPE_SECRET_KEY on your hosting, then restart the site.");
    let live = false; try { live = (await checkKey()).livemode; } catch (e) { throw new UserError(e instanceof Error ? e.message : "Stripe didn't answer."); }
    return live ? "Stripe answered. This is a LIVE key, so payments are real." : "Stripe answered. This is a test key, so no real money moves.";
  });
}
export async function samplesAction(on: boolean) { const a = await requireUser("SUPER_ADMIN"); return run(async () => { if (on) await showSamples(a.id); else await hideSamples(a.id); revalidatePath("/", "layout"); return on ? "Sample courses are on the site." : "Sample courses are hidden."; }); }
