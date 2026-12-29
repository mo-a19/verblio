import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/session";
import { when } from "@/lib/time";
import { openChatAction } from "@/app/actions/community";
import { Form } from "@/components/form";
import { Face } from "@/components/ui";
export const metadata: Metadata = { title: "Students" };
export default async function Page() {
  const { user, teacher } = await requireTeacher(), rows = await db.booking.groupBy({ by: ["studentId"], where: { teacherId: teacher.id, status: { in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"] } }, _count: true, _max: { startsAt: true } });
  const people = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.studentId) } } })).map((p) => [p.id, p]));
  return <div className="st"><h1>Your students</h1>{rows.length ? <div className="lines">{rows.sort((a, b) => +b._max.startsAt! - +a._max.startsAt!).map((r) => { const p = people.get(r.studentId)!; return <div key={p.id}><div className="av"><Face name={p.name} /><div><b>{p.name}</b><br /><span className="mut">{r._count} {r._count === 1 ? "lesson" : "lessons"}, {p.timezone.replaceAll("_", " ")}</span></div></div><div className="row"><span className="mut sm">Latest: {when(r._max.startsAt!, user.timezone)}</span><Form className="" action={openChatAction.bind(null, p.id)} submit="Message" tone="" /></div></div>; })}</div> : <p className="mut">Students appear here after their first booking.</p>}</div>;
}
