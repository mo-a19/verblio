import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/session";
import { quizOf } from "@/modules/courses";
import { enabledCurrencies } from "@/modules/settings";
import { moveUpAction, offlineAction, submitCourseAction } from "@/app/actions/courses";
import { COURSE_STATUS, CourseForm } from "@/components/course-form";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Edit course" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { teacher } = await requireTeacher(), c = await db.course.findFirst({ where: { id: (await params).id, teacherId: teacher.id }, include: { lessons: { orderBy: { position: "asc" } } } }); if (!c) notFound();
  const open = ["DRAFT", "REJECTED"].includes(c.status), cur = (await enabledCurrencies()).map((x) => x.code), [label, tone] = COURSE_STATUS[c.status];
  return <div className="st" style={{ gap: 30 }}><div className="row sb"><div><p><Link href="/teach/courses">My courses</Link></p><h1>{c.title}</h1></div><div className="row"><span className={`pill ${tone}`}>{label}</span><Link className="btn" href={`/courses/${c.slug}`}>Preview</Link>{open ? <Form className="" action={submitCourseAction.bind(null, c.id)} submit="Send for review" /> : <Form className="" action={offlineAction.bind(null, c.id)} submit="Take offline to edit" tone="" confirm="New students can't join while it's offline, and we review it again before it goes live. Continue?" />}</div></div>{c.reviewNote && <p className="note">{c.reviewNote}</p>}
    <div className="dash"><div className="st"><div className="row sb"><h2>Lessons</h2>{open && <Link className="btn blue" href={`/teach/courses/${c.id}/new`}>Add a lesson</Link>}</div>{c.lessons.length ? <div className="lines">{c.lessons.map((l, i) => <div key={l.id} className="row"><span><b>{i + 1}. {l.title}</b><br /><span className="mut sm">{[l.videoUrl && "video", l.body && "text", quizOf(l.quiz).length && `${quizOf(l.quiz).length}-question quiz`].filter(Boolean).join(", ")}</span></span>{open && <div className="row">{i > 0 && <Form className="" action={moveUpAction.bind(null, c.id, l.id)} submit="Move up" tone="" />}<Link className="btn" href={`/teach/courses/${c.id}/${l.id}`}>Edit</Link></div>}</div>)}</div> : <p className="mut">Add your first lesson.</p>}</div>{open && <div className="panel st" style={{ alignSelf: "start" }}><h2>Details</h2><CourseForm c={c} currencies={cur} /></div>}</div></div>;
}