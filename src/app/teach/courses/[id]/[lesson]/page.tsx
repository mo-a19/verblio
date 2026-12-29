import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/session";
import { quizOf } from "@/modules/courses";
import { lessonAction, removeLessonAction } from "@/app/actions/courses";
import { Form } from "@/components/form";
import { QuizEditor } from "@/components/quiz-editor";
export const metadata: Metadata = { title: "Edit lesson" };
export default async function Page({ params }: { params: Promise<{ id: string; lesson: string }> }) {
  const { teacher } = await requireTeacher(), { id, lesson } = await params, c = await db.course.findFirst({ where: { id, teacherId: teacher.id }, include: { lessons: { where: { id: lesson } } } }), l = c?.lessons[0]; if (!c || (lesson !== "new" && !l)) notFound(); if (!["DRAFT", "REJECTED"].includes(c.status)) redirect(`/teach/courses/${id}`);
  return <div className="st" style={{ maxWidth: 760 }}><p><Link href={`/teach/courses/${id}`}>{c.title}</Link></p><h1>{l ? "Edit lesson" : "New lesson"}</h1><Form action={lessonAction.bind(null, id, l?.id ?? null)} submit="Save lesson"><label>Title<input name="title" defaultValue={l?.title} maxLength={90} required /></label><label>Video link (YouTube or Vimeo, optional)<input name="videoUrl" defaultValue={l?.videoUrl ?? ""} maxLength={300} /></label><label>Text<textarea name="body" style={{ minHeight: 280 }} defaultValue={l?.body} maxLength={20000} /></label><h2>Quiz (optional)</h2><QuizEditor initial={quizOf(l?.quiz)} /></Form>{l && <Form className="" action={removeLessonAction.bind(null, id, l.id)} submit="Delete lesson" tone="" confirm="Delete this lesson? Students lose their progress on it." />}</div>;
}