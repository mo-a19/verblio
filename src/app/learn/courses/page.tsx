import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
export const metadata: Metadata = { title: "My courses" };
export default async function Page() {
  const u = await requireUser("STUDENT"), list = await db.enrolment.findMany({ where: { userId: u.id }, include: { course: { include: { teacher: { include: { user: true } }, _count: { select: { lessons: true } } } }, _count: { select: { progress: true } } }, orderBy: { createdAt: "desc" } });
  return <div className="st"><div className="row sb"><h1>My courses</h1><Link className="btn" href="/courses">Browse courses</Link></div>{list.length ? <div className="lines">{list.map((e) => <div key={e.id} className="row"><span style={{ flex: "1 1 260px" }}><b>{e.course.title}</b><br /><span className="mut sm">{e.course.teacher.user.name}</span></span><progress className="c-bar" style={{ flex: "1 1 160px" }} value={Math.min(e._count.progress, e.course._count.lessons)} max={e.course._count.lessons || 1} aria-label="Progress" /><span className="mut sm">{e.completedAt ? "Finished" : `${e._count.progress} of ${e.course._count.lessons}`}</span>{e.certificateCode && <Link className="btn" href={`/certificates/${e.certificateCode}`}>Certificate</Link>}<Link className="btn blue" href={`/courses/${e.course.slug}`}>Open</Link></div>)}</div> : <p className="mut">You haven't joined a course yet.</p>}</div>;
}