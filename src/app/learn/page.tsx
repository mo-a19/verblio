import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { languageName } from "@/lib/languages";
import { requireUser } from "@/lib/session";
import { at } from "@/lib/time";
import { occupying } from "@/modules/bookings";
import { roomOpen } from "@/modules/lessons";
import { LessonList } from "@/components/lesson-list";
import { Face } from "@/components/ui";
export const metadata: Metadata = { title: "My learning" };
const include = { student: true, teacher: { include: { user: true, languages: true } } } as const;
export default async function Learn() {
  const u = await requireUser("STUDENT"), now = new Date();
  const [up, done, minutes, toReview, favs] = await Promise.all([
    db.booking.findMany({ where: { studentId: u.id, endsAt: { gt: new Date(+now - 9e5) }, ...occupying(now) }, include, orderBy: { startsAt: "asc" }, take: 6 }), db.booking.count({ where: { studentId: u.id, status: "COMPLETED" } }),
    db.$queryRaw<{ m: number }[]>`SELECT COALESCE(SUM(EXTRACT(EPOCH FROM "endsAt" - "startsAt") / 60), 0)::int AS m FROM "Booking" WHERE "studentId" = ${u.id} AND status = 'COMPLETED'`,
    db.booking.findMany({ where: { studentId: u.id, status: "COMPLETED", review: null }, include, orderBy: { startsAt: "desc" }, take: 3 }), db.favourite.findMany({ where: { userId: u.id }, include: { teacher: { include: { user: true } } }, take: 4 }),
  ]);
  const next = up.find((b) => ["CONFIRMED", "IN_PROGRESS"].includes(b.status)), lang = next && languageName(next.teacher.languages.find((l) => l.relation === "TEACHES")?.code ?? "");
  return <div className="st" style={{ gap: 44 }}>
    {next ? <div className="next"><div className="st"><p>{at(next.startsAt, u.timezone).toFormat("cccc d LLLL, HH:mm")} to {at(next.endsAt, u.timezone).toFormat("HH:mm")}</p><h1>{lang} with {next.teacher.user.name.split(" ")[0]}</h1><p>{roomOpen(next) ? "Your lesson room is open." : "Your room opens ten minutes before the start."}</p><div className="row">{roomOpen(next) ? <Link className="btn go" href={`/lessons/${next.id}/room`}>Open lesson room</Link> : <Link className="btn go" href={`/lessons/${next.id}`}>Lesson details</Link>}</div></div><div style={{ padding: 0, overflow: "hidden" }}><Face name={next.teacher.user.name} art={next.teacher.art} photoId={next.teacher.photoId} /></div></div>
      : <div className="next" style={{ gridTemplateColumns: "1fr" }}><div className="st"><h1>Hello, {u.name.split(" ")[0]}</h1><p>You have no lessons booked. Pick a teacher and a time to get started.</p><div><Link className="btn go" href="/teachers">Find a teacher</Link></div></div></div>}
    <div className="stats"><div><b className="num big">{done}</b>{done === 1 ? "lesson" : "lessons"} finished</div><div><b className="num big">{Math.round(((minutes[0]?.m ?? 0) / 60) * 10) / 10}</b>hours of speaking</div><div><b className="num big">{up.length}</b>coming up</div></div>
    <div className="dash"><div className="st" style={{ gap: 36 }}><div className="st"><h2>Coming up</h2><LessonList list={up} zone={u.timezone} as="student" empty="Nothing booked yet." /></div>{toReview.length > 0 && <div className="st"><h2>Leave a review</h2><LessonList list={toReview} zone={u.timezone} as="student" empty="" /></div>}</div>
      <div className="st"><h2>Saved teachers</h2>{favs.length ? <div className="lines">{favs.map((f) => <div key={f.teacherId}><div className="av"><Face name={f.teacher.user.name} art={f.teacher.art} photoId={f.teacher.photoId} /><b>{f.teacher.user.name}</b></div><Link className="btn" href={`/teachers/${f.teacher.slug}`}>Book</Link></div>)}</div> : <p className="mut">Tap the heart on a teacher to keep them here.</p>}</div></div></div>;
}
