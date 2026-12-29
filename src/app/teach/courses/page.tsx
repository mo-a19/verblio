import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requireTeacher } from "@/lib/session";
import { enabledCurrencies } from "@/modules/settings";
import { COURSE_STATUS, CourseForm } from "@/components/course-form";
export const metadata: Metadata = { title: "My courses" };
export default async function Page() {
  const { teacher } = await requireTeacher(), [list, cur] = await Promise.all([db.course.findMany({ where: { teacherId: teacher.id }, include: { _count: { select: { lessons: true, enrolments: true } } }, orderBy: { createdAt: "desc" } }), enabledCurrencies()]);
  return <div className="dash"><div className="st"><h1>My courses</h1>{list.length ? <div className="lines">{list.map((c) => <div key={c.id} className="row"><span><b>{c.title}</b> <span className={`pill ${COURSE_STATUS[c.status][1]}`}>{COURSE_STATUS[c.status][0]}</span><br /><span className="mut sm">{c._count.lessons} {c._count.lessons === 1 ? "lesson" : "lessons"}, {c._count.enrolments} {c._count.enrolments === 1 ? "student" : "students"}, {c.priceMinor ? money(c.priceMinor, c.currency) : "free"}</span></span><Link className="btn" href={`/teach/courses/${c.id}`}>Open</Link></div>)}</div> : <p className="mut">Turn what you teach into a course. Students take it at their own pace.</p>}</div><div className="panel st" style={{ alignSelf: "start" }}><h2>New course</h2><CourseForm currencies={cur.map((c) => c.code)} /></div></div>;
}