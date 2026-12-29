import { createHash, randomBytes, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { ageOn, usernameOf } from "@/lib/age";
import { getSettings } from "./settings";
import { sendEmail } from "./email";
import { ACTIVE, cancelBooking } from "./bookings";
/** Change this whenever the wording a parent agrees to changes. The version agreed to is stored with each consent. */
export const NOTICE_VERSION = "2026-12-draft-2", DAYS_TO_ANSWER = 14;
const hash = (t: string) => createHash("sha256").update(t).digest("hex"), day = 864e5;
const site = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
async function newLink(userId: string) {
  const token = randomBytes(32).toString("base64url"), data = { tokenHash: hash(token), tokenExpires: new Date(Date.now() + DAYS_TO_ANSWER * day), lastSentAt: new Date() };
  await db.guardian.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return `${site()}/parent/${token}`;
}
/** Emails the parent the first request. Runs after sign-up, and again if the child tries to log in before the parent has answered. */
export async function askGuardian(userId: string) {
  const u = await db.user.findUnique({ where: { id: userId }, include: { guardian: true } }), g = u?.guardian;
  if (!u?.guardianEmail || (g && g.status !== "ASKED") || (g?.lastSentAt && Date.now() - +g.lastSentAt < 10 * 60_000)) return;
  // Stops someone from flooding a stranger's inbox with requests.
  if ((await db.guardian.count({ where: { status: "ASKED", lastSentAt: { gt: new Date(Date.now() - day) }, user: { guardianEmail: u.guardianEmail } } })) >= 5) return;
  const s = await getSettings(), link = await newLink(userId);
  await sendEmail(u.guardianEmail, `${u.name} needs your permission to join ${s.brandName}`, `Hello,

${u.name} wants to learn a language on ${s.brandName}, with private live video lessons from teachers we have interviewed and checked. ${u.name} gave us your email address so we can ask you first.

The account stays off until you say yes. Read the details and decide here:
${link}

So far we have only ${u.name}'s first name or nickname, date of birth and your email address. If you don't answer within ${DAYS_TO_ANSWER} days, we delete them.

If you don't know this child, please ignore this email.`);
}
export async function byToken(token: string) {
  const g = await db.guardian.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } });
  return g && g.tokenExpires! > new Date() ? g : null;
}
async function need(token: string) { const g = await byToken(token); if (!g) throw new UserError("This link has expired. Please ask for a new one."); return g; }
export const age = (u: { birthDate: string | null }) => ageOn(u.birthDate) ?? 0;
export const needsCall = async (g: { callCheckedAt: Date | null; user: { birthDate: string | null } }) => !g.callCheckedAt && age(g.user) < 13 && (await getSettings()).callParentUnder13 === "yes";
const log = (action: string, userId: string, after: object = {}, actorId: string | null = null) => db.auditLog.create({ data: { actorId, action, targetType: "User", targetId: userId, after } });

async function activate(userId: string) {
  const u = await db.user.update({ where: { id: userId }, data: { emailVerified: true } }), s = await getSettings(), link = await newLink(userId);
  await sendEmail(u.guardianEmail!, `${u.name}'s account is active`, `${u.name} can now log in at ${site()}/login with the username ${usernameOf(u.email)}.

You will get an email for every lesson. On your parent page you can see and cancel lessons, watch a lesson, report a problem, or take back your permission:
${link}

Did you not agree to this? Open the page above and choose "Take back my permission"${s.supportEmail ? `, or write to ${s.supportEmail}` : ""}.`);
}
/** Records a yes. Under-13s then wait for a short call, because an email alone doesn't prove who answered. */
async function recordYes(g: NonNullable<Awaited<ReturnType<typeof byToken>>>, method: string, data: { name?: string; relationship?: string; phone?: string | null }, actorId: string | null) {
  if (g.status === "ACTIVE" || g.status === "AGREED") throw new UserError("We already have a yes for this account.");
  const call = await needsCall(g);
  const r = await db.guardian.updateMany({ where: { userId: g.userId, status: g.status }, data: { ...data, method, noticeVersion: NOTICE_VERSION, agreedAt: new Date(), withdrawnAt: null, status: call ? "AGREED" : "ACTIVE" } });
  if (!r.count) throw new UserError("This has already changed. Refresh the page.");
  await log("guardian.agree", g.userId, { method, notice: NOTICE_VERSION, waitingForCall: call }, actorId);
  if (!call) { await activate(g.userId); return false; }
  const s = await getSettings(); if (s.supportEmail) await sendEmail(s.supportEmail, "A parent is waiting for a call", `Open ${site()}/admin/safety to see who to call.`);
  return true;
}
export async function agree(token: string, v: { name: string; relationship: string; phone?: string }) {
  const g = await need(token);
  if (await needsCall(g) && !v.phone) throw new UserError("Please give a phone number so we can call you.");
  return recordYes(g, "EMAIL_LINK", { ...v, phone: v.phone || null }, null);
}
const forStaff = async (userId: string) => (await db.guardian.findUnique({ where: { userId }, include: { user: true } })) ?? (() => { throw new UserError("We couldn't find that account."); })();
/** For a parent who replied to the email instead of using the link. */
export async function recordReply(userId: string, adminId: string, name: string) {
  const g = await forStaff(userId); if (g.status !== "ASKED") throw new UserError("This account isn't waiting for an answer.");
  return recordYes(g, "EMAIL_REPLY", { name }, adminId);
}
export async function recordCall(userId: string, adminId: string) {
  const r = await db.guardian.updateMany({ where: { userId, status: "AGREED" }, data: { status: "ACTIVE", callCheckedAt: new Date(), phone: null } });
  if (!r.count) throw new UserError("This account isn't waiting for a call.");
  await log("guardian.call_checked", userId, {}, adminId); await activate(userId);
}
export async function withdraw(token: string) {
  const g = await need(token), id = g.userId;
  await db.$transaction([db.guardian.update({ where: { userId: id }, data: { status: "WITHDRAWN", withdrawnAt: new Date() } }), db.user.update({ where: { id }, data: { emailVerified: false } }), db.session.deleteMany({ where: { userId: id } })]);
  await log("guardian.withdraw", id);
  for (const b of await db.booking.findMany({ where: { studentId: id, status: { in: ACTIVE }, startsAt: { gt: new Date() } } })) await cancelBooking(b.id, { id, role: "STUDENT" }, "The parent took back permission");
}
async function forgetGuardian(email: string) { if (!(await db.user.count({ where: { guardianEmail: email } }))) await db.emailMessage.deleteMany({ where: { to: email } }); }
/** Removes the child's details. Lesson records stay for accounts, without a name. */
export async function erase(token: string) {
  const g = await need(token), id = g.userId; await withdraw(token);
  await db.$transaction([
    db.guardian.delete({ where: { userId: id } }), db.account.deleteMany({ where: { userId: id } }), db.favourite.deleteMany({ where: { userId: id } }), db.studentBlock.deleteMany({ where: { userId: id } }), db.review.updateMany({ where: { studentId: id }, data: { body: "" , hidden: true } }), db.conversation.deleteMany({ where: { studentId: id } }), db.evaluation.deleteMany({ where: { studentId: id } }), db.enrolment.updateMany({ where: { userId: id }, data: { certificateCode: null } }),
    db.user.update({ where: { id }, data: { name: "Deleted student", email: `deleted-${randomUUID()}@deleted.invalid`, birthDate: null, guardianEmail: null, suspended: true } }),
  ]);
  await log("child.erase", id); if (g.user.guardianEmail) await forgetGuardian(g.user.guardianEmail);
}
/** Sends fresh links to a parent. Says nothing about whether the address is known. */
export async function sendParentLinks(email: string) {
  for (const u of await db.user.findMany({ where: { guardianEmail: email.toLowerCase() }, include: { guardian: true }, take: 10 })) {
    if (u.guardian?.lastSentAt && Date.now() - +u.guardian.lastSentAt < 5 * 60_000) continue;
    await sendEmail(u.guardianEmail!, `Your parent page for ${u.name}`, `Open your parent page here:\n${await newLink(u.id)}`);
  }
}
/** Children whose parent never answered are deleted, as promised in the email. */
export async function purgePending(now = new Date()) {
  const cut = new Date(+now - DAYS_TO_ANSWER * day), old = await db.user.findMany({ where: { guardianEmail: { not: null }, emailVerified: false, createdAt: { lt: cut }, bookings: { none: {} }, OR: [{ guardian: null }, { guardian: { status: "ASKED" } }] }, take: 200 });
  if (!old.length) return 0;
  await db.user.deleteMany({ where: { id: { in: old.map((u) => u.id) } } });
  for (const e of new Set(old.map((u) => u.guardianEmail!))) await forgetGuardian(e);
  return old.length;
}
export async function report(bookingId: string, fromRole: "student" | "teacher" | "parent", body: string) {
  if ((await db.safetyReport.count({ where: { bookingId, closedAt: null } })) >= 5) throw new UserError("We already have your reports and are looking into them.");
  await db.safetyReport.create({ data: { bookingId, fromRole, body } });
  const s = await getSettings(); if (s.supportEmail) await sendEmail(s.supportEmail, "Safety report", `A ${fromRole} reported a problem. Read it at ${site()}/admin/safety`);
}
