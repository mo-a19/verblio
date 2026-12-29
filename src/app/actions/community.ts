"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { requireTeacher, requireUser } from "@/lib/session";
import { fromLocal } from "@/lib/time";
import * as M from "@/modules/chats";
import * as C from "@/modules/competitions";
import { evaluate } from "@/modules/progress";
export async function openChatAction(otherId: string) { const u = await requireUser("STUDENT", "TEACHER"); return run(async () => { redirect(`/messages/${(await M.openChat(u, otherId)).id}`); }); }
export async function sendAction(id: string, _: State, d: FormData) { const u = await requireUser("STUDENT", "TEACHER"); return run(async () => { await M.sendMessage(u, id, String(d.get("body") ?? "")); revalidatePath(`/messages/${id}`); }); }
export async function reportChatAction(id: string, _: State, d: FormData) { const u = await requireUser("STUDENT", "TEACHER"); return run(async () => { await M.reportChat(u, id, String(d.get("reason") ?? "")); return "Thank you. Our team will read this chat."; }); }
export async function closeChatReport(id: string, _: State, d: FormData) {
  const a = await requireUser("ADMIN", "SUPER_ADMIN");
  return run(async () => {
    const outcome = String(d.get("outcome") ?? "").trim(); if (outcome.length < 5) throw new UserError("Write what you did.");
    if (!(await db.conversation.updateMany({ where: { id, reportedAt: { not: null } }, data: { reportedAt: null, outcome } })).count) throw new UserError("This report is already closed.");
    await db.auditLog.create({ data: { actorId: a.id, action: "chat.close_report", targetType: "Conversation", targetId: id, after: { outcome } } }); revalidatePath("/admin", "layout"); redirect("/admin/safety");
  });
}
export async function evaluateAction(id: string, _: State, d: FormData) { const { user } = await requireTeacher(); return run(async () => { await evaluate(user.id, id, Object.fromEntries(d)); revalidatePath(`/lessons/${id}`); return "Saved. Your student can see it."; }); }
export async function boardAction(on: boolean) { const u = await requireUser("STUDENT"); return run(async () => { if (u.guardianEmail) throw new UserError("The leaderboard is for adults only."); await db.user.update({ where: { id: u.id }, data: { onBoard: on } }); revalidatePath("/", "layout"); }); }
export async function joinAction(id: string) { const u = await requireUser("STUDENT"); return run(async () => { await C.joinCompetition(u.id, id); revalidatePath("/competitions", "layout"); return "You're in. We'll email you your group and time."; }); }
export async function leaveAction(id: string) { const u = await requireUser("STUDENT"); return run(async () => { await C.leaveCompetition(u.id, id); revalidatePath("/competitions", "layout"); return "You've left the competition."; }); }
export async function scoreAction(id: string, matchId: string, _: State, d: FormData) {
  const { user } = await requireTeacher();
  return run(async () => { const v: Record<string, Record<string, unknown>> = {}; for (const [k, x] of d) { const [e, m] = k.split(":"); if (m) (v[e] ??= {})[m] = x; } await C.scoreMatch(user.id, matchId, v); revalidatePath("/", "layout"); redirect(`/competitions/${id}`); });
}
const admin = () => requireUser("ADMIN", "SUPER_ADMIN");
export async function createAction(_: State, d: FormData) { const a = await admin(); return run(async () => { const c = await C.createCompetition(a.id, { ...Object.fromEntries(d), closesAt: fromLocal(String(d.get("closesAt")), a.timezone) ?? undefined, startsAt: fromLocal(String(d.get("startsAt")), a.timezone) ?? undefined }); revalidatePath("/", "layout"); redirect(`/admin/competitions/${c.id}`); }); }
export async function cancelCompetitionAction(id: string) { const a = await admin(); return run(async () => { await C.cancelCompetition(a.id, id); revalidatePath("/", "layout"); return "Cancelled. Everyone has been emailed."; }); }
export async function drawAction(id: string, _: State, d: FormData) { const a = await admin(); return run(async () => { const at = fromLocal(String(d.get("startsAt")), a.timezone); if (!at) throw new UserError("Choose a start time."); await C.drawRound(a.id, id, at, d.getAll("judge").map(String)); revalidatePath("/", "layout"); return "Done. Everyone has been emailed."; }); }
export async function finishCompetition(id: string) { const a = await admin(); return run(async () => { await C.drawRound(a.id, id, new Date(Date.now() + 6e4), []); revalidatePath("/", "layout"); return "Finished."; }); }