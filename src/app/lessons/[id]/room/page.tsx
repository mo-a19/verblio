import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { roomOpen } from "@/modules/lessons";
import { Room } from "@/components/room";
import { Report } from "@/components/report";
export const metadata: Metadata = { title: "Lesson room" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), { id } = await params;
  const b = await db.booking.findFirst({ where: { id, OR: [{ studentId: u.id }, { teacher: { userId: u.id } }] }, include: { student: true, teacher: { include: { user: true } } } });
  if (!b) notFound(); if (!roomOpen(b)) redirect(`/lessons/${id}`);
  return <section className="band room"><div className="in"><h1 className="skip">Lesson room</h1><Room id={id} other={(u.id === b.studentId ? b.teacher.user.name : b.student.name).split(" ")[0]} minutes={(+b.endsAt - +b.startsAt) / 60_000}><p>Lessons aren't recorded. If your connection drops, open this page again to rejoin.</p><Report id={id} /></Room></div></section>;
}
