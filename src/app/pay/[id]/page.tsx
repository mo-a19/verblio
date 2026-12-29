import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { checkPayment } from "@/modules/payments";
import { testPayAction } from "@/app/actions/pay";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Payment" };
export default async function Pay({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser("STUDENT"), { id } = await params, find = () => db.payment.findFirst({ where: { id, userId: u.id } });
  if (!(await find())) notFound();
  await checkPayment(id).catch((e) => console.error(e));
  const p = (await find())!, amount = money(p.amountMinor, p.currency);
  const [b, c] = await Promise.all([p.bookingId ? db.booking.findFirst({ where: { id: p.bookingId, studentId: u.id } }) : null, p.courseId ? db.course.findUnique({ where: { id: p.courseId }, include: { enrolments: { where: { userId: u.id } } } }) : null]);
  const back = b ? `/book/${b.id}` : c ? `/courses/${c.slug}` : "/learn/wallet";
  if (p.status === "PAID") {
    const booked = b && ["CONFIRMED", "PENDING_APPROVAL", "IN_PROGRESS"].includes(b.status), joined = c && c.enrolments.length > 0;
    return <section className="band"><div className="narrow st" style={{ gap: 22 }}><h1>{booked ? "You're booked" : joined ? "You're in" : `${amount} added`}</h1><p>{booked ? (b.status === "PENDING_APPROVAL" ? "Your teacher will answer soon." : "We've emailed you the details.") : joined ? "You can start the first lesson now." : b || c ? "It couldn't be finished, so the money is in your credit. You can use it for anything on the site." : "Your credit is ready to use."}</p>{p.provider === "test" && <p className="note sm">Test payment. No card was charged.</p>}<div><Link className="btn go" href={booked ? `/lessons/${b.id}` : joined ? `/courses/${c.slug}` : "/learn/wallet"}>{booked ? "See my lesson" : joined ? "Open the course" : "See my credit"}</Link></div></div></section>;
  }
  if (p.provider === "test") return <section className="band"><div className="narrow st" style={{ gap: 22 }}><h1>Test payment: {amount}</h1><p className="note">This is a practice payment. Nobody asks for a card and no money moves.</p>{p.status === "FAILED" && <p className="err">The payment failed. You can try again.</p>}<div className="row"><Form className="" action={testPayAction.bind(null, id, true)} submit="Pay (test)" tone="go" /><Form className="" action={testPayAction.bind(null, id, false)} submit="Make it fail" tone="" /><Link className="btn text" href={back}>Back</Link></div></div></section>;
  return <section className="band"><div className="narrow st" style={{ gap: 22 }}><h1>{p.status === "FAILED" ? "The payment didn't go through" : "We're waiting for your payment"}</h1><p>{p.status === "FAILED" ? "Nothing was charged." : "This can take a moment. If you closed the payment page, nothing was charged."}</p><div className="row">{p.status === "PENDING" && <a className="btn go" href={`/pay/${id}`}>Check again</a>}<Link className="btn" href={back}>Back</Link></div></div></section>;
}