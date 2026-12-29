import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
import { STATUS, Status } from "@/components/ui";
import type { BookingStatus } from "@/generated/prisma/client";
export const metadata: Metadata = { title: "Bookings" };
export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const u = await requireUser("ADMIN", "SUPER_ADMIN"), q = (await searchParams).status, status = q && q in STATUS ? (q as BookingStatus) : undefined;
  const list = await db.booking.findMany({ where: { status }, include: { student: true, teacher: { include: { user: true } } }, orderBy: { startsAt: "desc" }, take: 200 });
  return <div className="st"><div className="row sb"><h1>Bookings</h1><a className="btn" href="/api/v1/admin/bookings">Download CSV</a></div><form className="row"><label>Status<select name="status" defaultValue={status ?? ""}><option value="">All</option>{Object.entries(STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}</select></label><button style={{ alignSelf: "end" }}>Show</button></form>{list.length ? <div className="scroll"><table style={{ minWidth: 700 }}><thead><tr><th>When</th><th>Student</th><th>Teacher</th><th>Price</th><th>Status</th><th /></tr></thead><tbody>{list.map((b) => <tr key={b.id}><td>{when(b.startsAt, u.timezone)}</td><td>{b.student.name}</td><td>{b.teacher.user.name}</td><td>{money(b.priceMinor, b.currency)}</td><td><Status s={b.status} /></td><td><Link href={`/lessons/${b.id}`}>Open</Link></td></tr>)}</tbody></table></div> : <p className="mut">No bookings here.</p>}</div>;
}
