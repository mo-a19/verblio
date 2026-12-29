"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { requireUser } from "@/lib/session";
import * as C from "@/modules/children";
import { cancelBooking } from "@/modules/bookings";
const words = z.string().trim().min(10, "Please tell us a little more.").max(3000);
export async function linkAction(_: State, d: FormData) { return run(async () => { await C.sendParentLinks(z.email("Please check your email address.").parse(d.get("email"))); return "If we know that address, a new link is on its way."; }); }
export async function agreeAction(token: string, _: State, d: FormData) {
  return run(async () => {
    if (d.get("adult") !== "on") throw new UserError("Please tick the box to confirm.");
    const v = z.object({ name: z.string().trim().min(2, "Please enter your full name.").max(80), relationship: z.enum(["Parent", "Legal guardian"]), phone: z.string().trim().max(60).optional() }).parse({ name: d.get("name"), relationship: d.get("relationship"), phone: d.get("phone") ?? undefined });
    const waiting = await C.agree(token, v); revalidatePath("/parent", "layout");
    return waiting ? "Thank you. We'll call you before the account is switched on." : "Thank you. The account is active, and we've emailed you the details.";
  });
}
export async function withdrawAction(token: string) { return run(async () => { await C.withdraw(token); revalidatePath("/", "layout"); return "The account is off and upcoming lessons are cancelled."; }); }
export async function eraseAction(token: string) { const r = await run(() => C.erase(token)); if (r.error) return r; redirect("/parent?gone=1"); }
async function own(token: string, id: string) {
  const g = await C.byToken(token), b = g && (await db.booking.findFirst({ where: { id, studentId: g.userId } }));
  if (!g || !b) throw new UserError("This link has expired. Please ask for a new one."); return g;
}
export async function parentCancel(token: string, id: string) { return run(async () => { const g = await own(token, id); await cancelBooking(id, { id: g.userId, role: "STUDENT" }, "Cancelled by the parent"); revalidatePath("/", "layout"); return "Cancelled."; }); }
export async function parentReport(token: string, _: State, d: FormData) { return run(async () => { const id = String(d.get("booking")); await own(token, id); await C.report(id, "parent", words.parse(d.get("body"))); return "Thank you. Our team will read this and contact you."; }); }
export async function reportAction(id: string, _: State, d: FormData) {
  const u = await requireUser();
  return run(async () => {
    const b = await db.booking.findFirst({ where: { id, OR: [{ studentId: u.id }, { teacher: { userId: u.id } }] } }); if (!b) throw new UserError("We couldn't find that lesson.");
    await C.report(id, b.studentId === u.id ? "student" : "teacher", words.parse(d.get("body"))); return "Thank you. Our team will read this.";
  });
}
const admin = () => requireUser("ADMIN", "SUPER_ADMIN");
export async function replyAction(userId: string, _: State, d: FormData) { const a = await admin(); return run(async () => { const w = await C.recordReply(userId, a.id, z.string().trim().min(2, "Enter the parent's name.").max(80).parse(d.get("name"))); revalidatePath("/admin/safety"); return w ? "Recorded. Now call the parent." : "Recorded. The account is active."; }); }
export async function callAction(userId: string) { const a = await admin(); return run(async () => { await C.recordCall(userId, a.id); revalidatePath("/admin/safety"); return "The account is active."; }); }
export async function closeReport(id: string, _: State, d: FormData) {
  const a = await admin();
  return run(async () => {
    const outcome = words.parse(d.get("outcome")), r = await db.safetyReport.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date(), outcome } }); if (!r.count) throw new UserError("This report is already closed.");
    await db.auditLog.create({ data: { actorId: a.id, action: "safety.close", targetType: "SafetyReport", targetId: id } }); revalidatePath("/admin/safety"); return "Closed.";
  });
}
