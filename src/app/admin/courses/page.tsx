import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { languageName } from "@/lib/languages";
import { money } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { samplesAction } from "@/app/actions/admin";
import { decideCourseAction } from "@/app/actions/courses";
import { COURSE_STATUS } from "@/components/course-form";
import { Form } from "@/components/form";
import { SAMPLE_EMAIL } from "@/modules/samples";
export const metadata: Metadata = { title: "Courses" };
export default async function Page() {
  const me = await requireUser("ADMIN", "SUPER_ADMIN"), samples = await db.teacherProfile.findFirst({ where: { user: { email: SAMPLE_EMAIL }, status: "APPROVED" } }), order = ["SUBMITTED", "PUBLISHED", "REJECTED", "DRAFT"], list = (await db.course.findMany({ include: { teacher: { include: { user: true } }, _count: { select: { lessons: true, enrolments: true } } }, orderBy: { updatedAt: "desc" }, take: 200 })).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return <div className="st"><h1>Courses</h1>{me.role === "SUPER_ADMIN" && <div className="panel st"><h2>Sample courses</h2><p className="mut">Six ready-made courses, so you can see how the site looks when it's full. Hide them before you open to customers.</p><Form action={samplesAction.bind(null, !samples)} submit={samples ? "Hide sample courses" : "Add sample courses"} tone={samples ? "" : "blue"} /></div>}{list.length ? <div className="lines">{list.map((c) => <div key={c.id} style={{ display: "grid", gap: 10, justifyContent: "stretch" }}><div className="row sb"><span><b>{c.title}</b> <span className={`pill ${COURSE_STATUS[c.status][1]}`}>{COURSE_STATUS[c.status][0]}</span><br /><span className="mut sm">{c.teacher.user.name}, {languageName(c.languageCode)} {c.level}, {c._count.lessons} lessons, {c._count.enrolments} students, {c.priceMinor ? money(c.priceMinor, c.currency) : "free"}</span></span><Link className="btn" href={`/courses/${c.slug}`}>Read it</Link></div>{["SUBMITTED", "PUBLISHED"].includes(c.status) && <details open={c.status === "SUBMITTED"}><summary style={{ cursor: "pointer" }}>{c.status === "SUBMITTED" ? "Decide" : "Take it down"}</summary><Form action={decideCourseAction.bind(null, c.id)} submit="Save decision" tone=""><div className="grid2"><label>Decision<select name="decision">{c.status === "SUBMITTED" && <option value="yes">Publish</option>}<option value="no">Send back</option></select></label><label>Note to the teacher<input name="note" maxLength={1000} required={c.status === "PUBLISHED"} /></label></div></Form></details>}</div>)}</div> : <p className="mut">No courses yet.</p>}</div>;
}