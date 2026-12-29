import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireTeacher } from "@/lib/session";
import { occupying } from "@/modules/bookings";
import { LessonList } from "@/components/lesson-list";
export const metadata: Metadata = { title: "Lessons" };
export default async function Page() {
  const { user, teacher } = await requireTeacher(), now = new Date(), include = { student: true, teacher: { include: { user: true } } } as const, soon = { endsAt: { gt: new Date(+now - 9e5) }, ...occupying(now) };
  const [up, past] = await Promise.all([db.booking.findMany({ where: { teacherId: teacher.id, ...soon, status: { not: "HELD" } }, include, orderBy: { startsAt: "asc" }, take: 100 }), db.booking.findMany({ where: { teacherId: teacher.id, NOT: soon, status: { notIn: ["EXPIRED", "HELD"] } }, include, orderBy: { startsAt: "desc" }, take: 100 })]);
  return <div className="st" style={{ gap: 40 }}><div className="st"><h1>Coming up</h1><LessonList list={up} zone={user.timezone} as="teacher" empty="Nothing booked yet." /></div><div className="st"><h2>Past and cancelled</h2><LessonList list={past} zone={user.timezone} as="teacher" empty="Finished lessons will appear here." /></div></div>;
}
