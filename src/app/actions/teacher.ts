"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { LANGUAGES, SPECIALTIES } from "@/lib/languages";
import { toMinor } from "@/lib/money";
import { requireTeacher } from "@/lib/session";
import { saveFile } from "@/lib/storage";
import { fromLocal } from "@/lib/time";
import * as B from "@/modules/bookings";
import { missing } from "@/modules/onboarding";
import { videoEmbed } from "@/modules/teachers";
const codes = (d: FormData, k: string) => [...new Set(d.getAll(k).map(String))].filter((c) => LANGUAGES.some((l) => l.code === c));
export async function answerAction(id: string, accept: boolean) { const { user } = await requireTeacher(); return run(async () => { await B.answerRequest(id, user, accept); revalidatePath("/", "layout"); return accept ? "Accepted. It's in your calendar." : "Declined. We've told the student."; }); }
export async function profileAction(_: State, d: FormData) {
  const { teacher } = await requireTeacher();
  return run(async () => {
    const text = (max: number) => z.string().trim().max(max, `Please keep this under ${max} characters.`);
    const v = z.object({ headline: text(160), bio: text(3000), methodology: text(2000), country: text(60), videoUrl: text(300), yearsExperience: z.coerce.number("Enter your years of experience.").int().min(0).max(70) }).parse(Object.fromEntries(["headline", "bio", "methodology", "country", "videoUrl", "yearsExperience"].map((k) => [k, d.get(k)])));
    if (v.videoUrl && !videoEmbed(v.videoUrl)) throw new UserError("Please use a YouTube or Vimeo link for your video.");
    const native = codes(d, "native"), langs = (["TEACHES", "SPEAKS", "NATIVE"] as const).flatMap((relation) => (relation === "NATIVE" ? native : codes(d, relation.toLowerCase())).map((code) => ({ teacherId: teacher.id, code, relation })));
    const photo = d.get("photo"), photoId = photo instanceof File && photo.size ? await saveFile(teacher.userId, "PHOTO", photo) : undefined;
    await db.$transaction([
      db.teacherLanguage.deleteMany({ where: { teacherId: teacher.id } }), db.teacherLanguage.createMany({ data: langs }),
      db.teacherProfile.update({ where: { id: teacher.id }, data: { ...v, videoUrl: v.videoUrl || null, photoId, specialties: d.getAll("specialty").map(String).filter((s) => SPECIALTIES.includes(s)) } }),
    ]);
    revalidatePath("/", "layout");
  });
}
export async function offerAction(_: State, d: FormData) {
  const { teacher } = await requireTeacher();
  return run(async () => {
    const v = z.object({ type: z.enum(["TRIAL", "REGULAR"]), durationMinutes: z.coerce.number().refine((n) => [30, 45, 60, 90].includes(n)), price: z.coerce.number("Enter a price.").min(0, "Enter a price.").max(10_000_000), currency: z.string() }).parse(Object.fromEntries(d));
    if (!(await db.currency.findFirst({ where: { code: v.currency, enabled: true } }))) throw new UserError("That currency isn't available.");
    if (await db.lessonOffer.findFirst({ where: { teacherId: teacher.id, active: true, currency: { not: v.currency } } })) throw new UserError("All your prices need to use the same currency. Remove the old ones first.");
    await db.$transaction(async (tx) => {
      // The old price is switched off, not edited, because existing bookings point to it.
      await tx.lessonOffer.updateMany({ where: { teacherId: teacher.id, active: true, type: v.type, ...(v.type === "TRIAL" ? {} : { durationMinutes: v.durationMinutes }) }, data: { active: false } });
      await tx.lessonOffer.create({ data: { teacherId: teacher.id, type: v.type, durationMinutes: v.type === "TRIAL" ? 30 : v.durationMinutes, priceMinor: toMinor(v.price, v.currency), currency: v.currency } });
      await refreshHourly(tx, teacher.id);
    });
    revalidatePath("/", "layout"); return "Price saved.";
  });
}
async function refreshHourly(tx: Pick<typeof db, "lessonOffer" | "teacherProfile">, id: string) {
  const o = await tx.lessonOffer.findMany({ where: { teacherId: id, active: true, type: "REGULAR" } }), best = o.find((x) => x.durationMinutes === 60) ?? o[0];
  await tx.teacherProfile.update({ where: { id }, data: { hourlyMinor: best ? Math.round((best.priceMinor * 60) / best.durationMinutes) : null, hourlyCurrency: best?.currency ?? null } });
}
export async function removeOffer(id: string) { const { teacher } = await requireTeacher(); await db.$transaction(async (tx) => { await tx.lessonOffer.updateMany({ where: { id, teacherId: teacher.id }, data: { active: false } }); await refreshHourly(tx, teacher.id); }); revalidatePath("/", "layout"); }
export async function credentialAction(_: State, d: FormData) {
  const { teacher } = await requireTeacher();
  return run(async () => {
    const v = z.object({ title: z.string().trim().min(2, "Enter the qualification.").max(120), issuer: z.string().trim().min(2, "Enter who issued it.").max(120), year: z.coerce.number("Enter the year.").int().min(1950, "Check the year.").max(new Date().getFullYear(), "Check the year.") }).parse({ title: d.get("title"), issuer: d.get("issuer"), year: d.get("year") });
    const f = d.get("file"), fileId = f instanceof File && f.size ? await saveFile(teacher.userId, "CREDENTIAL", f) : null;
    await db.credential.create({ data: { ...v, fileId, teacherId: teacher.id } }); revalidatePath("/teach/profile"); return "Added. Students see it once our team has checked it.";
  });
}
export async function removeCredential(id: string) { const { teacher } = await requireTeacher(); await db.credential.deleteMany({ where: { id, teacherId: teacher.id } }); revalidatePath("/teach/profile"); }
export async function submitAction() {
  const { teacher } = await requireTeacher();
  return run(async () => {
    const left = await missing(teacher.id); if (left.length) throw new UserError(`Still to do: ${left.join(", ")}.`);
    const r = await db.teacherProfile.updateMany({ where: { id: teacher.id, status: { in: ["DRAFT", "REJECTED"] } }, data: { status: "SUBMITTED", submittedAt: new Date(), reviewNote: null } });
    if (!r.count) throw new UserError("Your profile has already been sent."); revalidatePath("/", "layout"); return "Sent. We'll email you when we've reviewed it.";
  });
}
export async function hoursAction(_: State, d: FormData) {
  const { teacher, user } = await requireTeacher();
  return run(async () => {
    const list = z.array(z.object({ weekday: z.number().int().min(1).max(7), startMinute: z.number().int().min(0).max(1410), endMinute: z.number().int().min(30).max(1440) }).refine((r) => r.endMinute > r.startMinute, "Each end time needs to be after its start time.")).max(60).parse(JSON.parse(String(d.get("rules"))));
    const set = z.object({ bufferMinutes: z.coerce.number().int().min(0).max(120), minNoticeHours: z.coerce.number().int().min(0).max(168), maxAdvanceDays: z.coerce.number().int().min(1).max(180) }).parse(Object.fromEntries(["bufferMinutes", "minNoticeHours", "maxAdvanceDays"].map((k) => [k, d.get(k)])));
    await db.$transaction([db.availabilityRule.deleteMany({ where: { teacherId: teacher.id } }), db.availabilityRule.createMany({ data: list.map((r) => ({ ...r, teacherId: teacher.id, timezone: user.timezone })) }), db.teacherProfile.update({ where: { id: teacher.id }, data: { ...set, autoAccept: d.get("autoAccept") === "on" } })]);
    revalidatePath("/", "layout"); return "Your hours are saved.";
  });
}
export async function exceptionAction(_: State, d: FormData) {
  const { teacher, user } = await requireTeacher();
  return run(async () => {
    const kind = z.enum(["OPEN", "BLOCKED"]).parse(d.get("kind")), startsAt = fromLocal(String(d.get("from")), user.timezone), endsAt = fromLocal(String(d.get("to")), user.timezone);
    if (!startsAt || !endsAt || endsAt <= startsAt) throw new UserError("The end needs to be after the start.");
    await db.availabilityException.create({ data: { teacherId: teacher.id, kind, startsAt, endsAt } });
    const clash = kind === "BLOCKED" ? await db.booking.count({ where: { teacherId: teacher.id, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, ...B.occupying(new Date()) } }) : 0;
    revalidatePath("/teach/availability"); return clash ? `Saved, but you still have ${clash} booked ${clash === 1 ? "lesson" : "lessons"} then. Please move or cancel ${clash === 1 ? "it" : "them"}.` : "Saved.";
  });
}
export async function removeException(id: string) { const { teacher } = await requireTeacher(); await db.availabilityException.deleteMany({ where: { id, teacherId: teacher.id } }); revalidatePath("/teach/availability"); }
