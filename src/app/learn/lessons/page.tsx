import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { occupying } from "@/modules/bookings";
import { LessonList } from "@/components/lesson-list";
export const metadata: Metadata = { title: "My lessons" };
export default async function Page() {
  const u = await requireUser("STUDENT"), now = new Date(), include = { student: true, teacher: { include: { user: true } } } as const, soon = { endsAt: { gt: new Date(+now - 9e5) }, ...occupying(now) };
  const [up, past] = await Promise.all([db.booking.findMany({ where: { studentId: u.id, ...soon }, include, orderBy: { startsAt: "asc" }, take: 100 }), db.booking.findMany({ where: { studentId: u.id, NOT: soon, status: { notIn: ["EXPIRED", "HELD"] } }, include, orderBy: { startsAt: "desc" }, take: 100 })]);
  return <div className="st" style={{ gap: 40 }}><div className="st"><h1>Coming up</h1><LessonList list={up} zone={u.timezone} as="student" empty="Nothing booked yet." /></div><div className="st"><h2>Past and cancelled</h2><LessonList list={past} zone={u.timezone} as="student" empty="Finished lessons will appear here." /></div></div>;
}
