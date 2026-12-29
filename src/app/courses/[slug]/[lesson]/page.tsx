import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { isAdmin } from "@/modules/bookings";
import { PASS, quizOf } from "@/modules/courses";
import { videoEmbed } from "@/modules/teachers";
import { finishAction } from "@/app/actions/courses";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Course lesson" };
export default async function LessonPage({ params }: { params: Promise<{ slug: string; lesson: string }> }) {
  const u = await requireUser(), { slug, lesson } = await params, l = await db.courseLesson.findFirst({ where: { id: lesson, course: { slug } }, include: { course: { include: { teacher: true, lessons: { orderBy: { position: "asc" }, select: { id: true, title: true } } } } } }); if (!l) notFound();
  const e = await db.enrolment.findUnique({ where: { courseId_userId: { courseId: l.courseId, userId: u.id } }, include: { progress: true } }); if (!e && !isAdmin(u) && l.course.teacher.userId !== u.id) notFound();
  const i = l.course.lessons.findIndex((x) => x.id === l.id), next = l.course.lessons[i + 1], quiz = quizOf(l.quiz), video = videoEmbed(l.videoUrl), done = e?.progress.find((p) => p.lessonId === l.id);
  return <section className="band"><div className="in c-read"><p><Link href={`/courses/${slug}`}>{l.course.title}</Link> <span className="mut">Lesson {i + 1} of {l.course.lessons.length}</span></p><h1>{l.title}</h1>
    {video && <div className="vid"><iframe src={video} title={l.title} allow="fullscreen" loading="lazy" /></div>}{l.body && <div className="c-text">{l.body}</div>}
    {done && <p className="ok">Done{done.score !== null && `, ${done.score}%`}.{next && <> <Link href={`/courses/${slug}/${next.id}`}>Next lesson</Link></>}</p>}
    {quiz.length > 0 && <h2>Quick quiz</h2>}{e ? (!done || quiz.length > 0) && <Form action={finishAction.bind(null, slug, l.id)} submit={quiz.length ? "Check my answers" : "Mark as done"} tone="go">{quiz.map((q, n) => <fieldset key={n} className="c-q"><legend className="b">{n + 1}. {q.q}</legend>{q.options.map((o, k) => <label key={k} className="opt"><input type="radio" name={`q${n}`} value={k} required />{o}</label>)}</fieldset>)}{quiz.length > 0 && <p className="mut sm">You need {PASS}% to pass. You can try as often as you like.</p>}</Form>
      : quiz.map((q, n) => <div key={n} className="c-q"><b>{n + 1}. {q.q}</b><p>{q.options.map((o, k) => (k === q.answer ? `${o} (right)` : o)).join(", ")}</p></div>)}</div></section>;
}