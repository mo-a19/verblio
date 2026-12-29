"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { getUser, requireUser } from "@/lib/session";
import { fromLocal, validZone } from "@/lib/time";
import * as B from "@/modules/bookings";
export async function toggleFavourite(teacherId: string) {
  const u = await requireUser(), key = { userId_teacherId: { userId: u.id, teacherId } };
  if (await db.favourite.findUnique({ where: key })) await db.favourite.deleteMany({ where: { userId: u.id, teacherId } });
  else if (await db.teacherProfile.findFirst({ where: { id: teacherId, status: "APPROVED" } })) await db.favourite.create({ data: { userId: u.id, teacherId } });
  revalidatePath("/", "layout");
}
export async function holdAction(slug: string, offerId: string, at: string, key: string): Promise<State> {
  const u = await getUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(`/teachers/${slug}`)}`);
  if (u.role !== "STUDENT") return { error: "Only student accounts can book lessons." };
  let id = "";
  const r = await run(async () => { const v = z.object({ offerId: z.string().max(60), at: z.iso.datetime(), key: z.uuid() }).parse({ offerId, at, key }); id = (await B.holdBooking(u.id, v.offerId, new Date(v.at), `${u.id}:${v.key}`)).id; });
  if (r.error) return r;
  redirect(`/book/${id}`);
}
export async function cancelAction(id: string, _: State, d: FormData) {
  const u = await requireUser();
  return run(async () => { await B.cancelBooking(id, u, String(d.get("reason") ?? "")); revalidatePath("/", "layout"); return "The lesson is cancelled and both people have been told."; });
}
export async function rescheduleAction(id: string, _offer: string, at: string): Promise<State> {
  const u = await requireUser(); let next = "";
  const r = await run(async () => { next = (await B.rescheduleBooking(id, u, new Date(z.iso.datetime().parse(at)))).id; });
  if (r.error) return r;
  redirect(`/lessons/${next}?moved=1`);
}
export async function reviewAction(id: string, _: State, d: FormData) {
  const u = await requireUser("STUDENT");
  return run(async () => { const v = z.object({ rating: z.coerce.number().int().min(1, "Choose a rating.").max(5), body: z.string().trim().min(10, "Please write a sentence or two.").max(1500) }).parse(Object.fromEntries(d)); await B.reviewLesson(id, u.id, v.rating, v.body); revalidatePath(`/lessons/${id}`); return "Thanks. Your review is live."; });
}
export async function accountAction(_: State, d: FormData) {
  const u = await requireUser();
  return run(async () => {
    const v = z.object({ name: z.string().trim().min(1, "Please enter your name.").max(80), timezone: z.string().refine(validZone, "Choose a timezone from the list.") }).parse(Object.fromEntries(d));
    await db.$transaction([db.user.update({ where: { id: u.id }, data: v }), ...(u.teacher && d.get("moveHours") ? [db.availabilityRule.updateMany({ where: { teacherId: u.teacher.id }, data: { timezone: v.timezone } })] : [])]);
    revalidatePath("/", "layout");
  });
}
export async function blockAction(_: State, d: FormData) {
  const u = await requireUser("STUDENT");
  return run(async () => {
    const startsAt = fromLocal(String(d.get("from")), u.timezone), endsAt = fromLocal(String(d.get("to")), u.timezone);
    if (!startsAt || !endsAt || endsAt <= startsAt) throw new UserError("The end needs to be after the start.");
    await db.studentBlock.create({ data: { userId: u.id, startsAt, endsAt } }); revalidatePath("/learn/calendar"); return "Blocked. You won't be offered lessons then.";
  });
}
export async function unblockAction(id: string) { const u = await requireUser("STUDENT"); await db.studentBlock.deleteMany({ where: { id, userId: u.id } }); revalidatePath("/learn/calendar"); }
