import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
import { rescheduleAction } from "@/app/actions/student";
import { BookingPanel } from "@/components/booking-panel";
export const metadata: Metadata = { title: "Move lesson" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(), { id } = await params, b = await db.booking.findFirst({ where: { id, status: "CONFIRMED", OR: [{ studentId: u.id }, { teacher: { userId: u.id } }] } });
  if (!b) notFound();
  return <section className="band"><div className="narrow st" style={{ gap: 24 }}><h1>Move your lesson</h1><p>It's now on {when(b.startsAt, u.timezone)}. You keep this time until you choose a new one.</p><div className="panel"><BookingPanel teacherId={b.teacherId} zone={u.timezone} ignore={b.id} offers={[{ id: b.offerId, label: "" }]} button="Move" action={rescheduleAction.bind(null, id)} /></div><Link href={`/lessons/${id}`}>Keep the current time</Link></div></section>;
}
