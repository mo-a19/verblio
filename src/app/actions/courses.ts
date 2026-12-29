"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { toMinor } from "@/lib/money";
import { requireTeacher, requireUser } from "@/lib/session";
import * as K from "@/modules/courses";
const text = (d: FormData, k: string) => String(d.get(k) ?? "");
export async function courseAction(id: string | null, _: State, d: FormData) {
  const { teacher } = await requireTeacher();
  return run(async () => {
    const currency = text(d, "currency"), c = await K.saveCourse(teacher.id, id, { title: text(d, "title"), summary: text(d, "summary"), description: text(d, "description"), languageCode: text(d, "languageCode"), level: text(d, "level"), category: text(d, "category"), currency, priceMinor: toMinor(Number(d.get("price")) || 0, currency) });
    revalidatePath("/", "layout"); if (!id) redirect(`/teach/courses/${c.id}`);
  });
}
export async function lessonAction(courseId: string, lessonId: string | null, _: State, d: FormData) {
  const { teacher } = await requireTeacher();
  return run(async () => { await K.saveLesson(teacher.id, courseId, lessonId, { title: text(d, "title"), body: text(d, "body"), videoUrl: text(d, "videoUrl"), quiz: JSON.parse(text(d, "quiz") || "[]") }); revalidatePath("/", "layout"); redirect(`/teach/courses/${courseId}`); });
}
export async function removeLessonAction(courseId: string, id: string) { const { teacher } = await requireTeacher(); return run(async () => { await K.removeLesson(teacher.id, courseId, id); revalidatePath("/", "layout"); redirect(`/teach/courses/${courseId}`); }); }
export async function moveUpAction(courseId: string, id: string) { const { teacher } = await requireTeacher(); return run(async () => { await K.moveUp(teacher.id, courseId, id); revalidatePath("/", "layout"); return "Moved."; }); }
export async function submitCourseAction(id: string) { const { teacher } = await requireTeacher(); return run(async () => { await K.submitCourse(teacher.id, id); revalidatePath("/", "layout"); return "Sent. We'll email you when we've looked at it."; }); }
export async function offlineAction(id: string) { const { teacher } = await requireTeacher(); return run(async () => { await K.takeOffline(teacher.id, id); revalidatePath("/", "layout"); return "It's offline. You can change it now."; }); }
export async function decideCourseAction(id: string, _: State, d: FormData) { const a = await requireUser("ADMIN", "SUPER_ADMIN"); return run(async () => { await K.decideCourse(a.id, id, d.get("decision") === "yes", text(d, "note")); revalidatePath("/", "layout"); return "Saved. We've emailed the teacher."; }); }
export async function finishAction(slug: string, lessonId: string, _: State, d: FormData): Promise<State> {
  const u = await requireUser("STUDENT"), l = await db.courseLesson.findUnique({ where: { id: lessonId } }), n = K.quizOf(l?.quiz).length; let next = "";
  const r = await run(async () => {
    const x = await K.completeLesson(u.id, lessonId, Array.from({ length: n }, (_, i) => (d.get(`q${i}`) === null ? null : Number(d.get(`q${i}`)))));
    if (!x.passed) return `!You got ${x.score}%. You need ${K.PASS}% to pass. Have another go.`;
    revalidatePath("/", "layout"); const after = l && (await db.courseLesson.findFirst({ where: { courseId: l.courseId, position: { gt: l.position } }, orderBy: { position: "asc" } }));
    next = x.finished ? `/courses/${slug}?done=1` : after ? `/courses/${slug}/${after.id}` : `/courses/${slug}`;
  });
  if (r.ok?.startsWith("!")) return { error: r.ok.slice(1) };
  if (next) redirect(next); return r;
}