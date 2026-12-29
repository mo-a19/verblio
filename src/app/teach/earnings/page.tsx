import type { Metadata } from "next";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requireTeacher } from "@/lib/session";
import { at } from "@/lib/time";
import { payable } from "@/modules/payments";
import { getSettings } from "@/modules/settings";
import { practice } from "@/modules/stripe";
import { Pretend } from "@/components/ui";
export const metadata: Metadata = { title: "Earnings" };
export default async function Earnings() {
  const { user, teacher: t } = await requireTeacher(), z = user.timezone;
  const [s, all, ready, list, payouts] = await Promise.all([getSettings(), db.earning.groupBy({ by: ["currency"], where: { teacherId: t.id, payoutId: null }, _sum: { netMinor: true } }), db.earning.groupBy({ by: ["currency"], where: { teacherId: t.id, ...payable() }, _sum: { netMinor: true } }), db.earning.findMany({ where: { teacherId: t.id }, include: { booking: { include: { student: true } }, enrolment: { include: { course: true } } }, orderBy: { createdAt: "desc" }, take: 100 }), db.payout.findMany({ where: { teacherId: t.id }, orderBy: { createdAt: "desc" }, take: 50 })]);
  const sums = (r: typeof all) => (r.length ? r.map((x) => money(x._sum.netMinor ?? 0, x.currency)).join(" + ") : "–");
  return <div className="st" style={{ gap: 36 }}><h1>Earnings</h1><Pretend on={practice()} /><div className="stats"><div><b className="num big">{sums(ready)}</b>ready to be paid out</div><div><b className="num big">{sums(all)}</b>earned and not paid out yet</div></div>
    <p className="mut">Money is ready {s.payoutWaitHours} hours after a lesson. We send it to you and record each payout here.</p>
    <div className="dash"><div className="st"><h2>Lessons and courses</h2>{list.length ? <div className="lines">{list.map((e) => <div key={e.id}><span><b>{e.booking ? e.booking.student.name : e.enrolment!.course.title}</b><br /><span className="mut sm">{at(e.createdAt, z).toFormat("d LLL yyyy")}, {money(e.grossMinor, e.currency)} minus {money(e.commissionMinor, e.currency)} commission</span></span><span style={{ textAlign: "right" }}><b>{money(e.netMinor, e.currency)}</b><br /><span className="mut sm">{e.payoutId ? "Paid" : e.availableAt <= new Date() ? "Ready" : `Ready ${at(e.availableAt, z).toFormat("d LLL")}`}</span></span></div>)}</div> : <p className="mut">Your earnings appear here after your first paid lesson.</p>}</div>
      <div className="st"><h2>Payouts</h2>{payouts.length ? <div className="lines">{payouts.map((p) => <div key={p.id}><span><b>{at(p.createdAt, z).toFormat("d LLL yyyy")}</b><br /><span className="mut sm">{p.method}, {p.reference}</span></span><b>{money(p.amountMinor, p.currency)}</b></div>)}</div> : <p className="mut">No payouts yet.</p>}</div></div></div>;
}