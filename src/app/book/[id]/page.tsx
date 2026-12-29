import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
import { payBooking, askParent } from "@/app/actions/pay";
import { isMinor } from "@/lib/age";
import { balance, student } from "@/modules/ledger";
import { smallest } from "@/modules/payments";
import { paymentMode, practice } from "@/modules/stripe";
import { Form } from "@/components/form";
import { Countdown } from "@/components/client-bits";
import { Face, Pretend } from "@/components/ui";
export const metadata: Metadata = { title: "Confirm your lesson" };
export default async function Book({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser("STUDENT"), { id } = await params, b = await db.booking.findFirst({ where: { id, studentId: u.id }, include: { teacher: { include: { user: true } } } });
  if (!b) notFound(); if (!["HELD", "EXPIRED"].includes(b.status)) redirect(`/lessons/${id}`);
  if (b.status === "EXPIRED" || b.holdExpiresAt! <= new Date()) return <section className="band"><div className="narrow st"><h1>Your hold ran out</h1><p>We've released the time so others can book it. It may still be free.</p><div><Link className="btn blue" href={`/teachers/${b.teacher.slug}`}>Choose a time again</Link></div></div></section>;
  const has = await balance(db, student(u.id), b.currency), short = b.priceMinor - has, young = isMinor(u), card = Math.max(short, smallest(b.currency)), off = paymentMode() === "off";
  return <section className="band"><div className="in prof"><div className="st" style={{ gap: 24 }}><div className="st" style={{ gap: 10 }}><h1>Confirm your lesson</h1><p className="mut">Your time is held for <Countdown until={b.holdExpiresAt!.toISOString()} /></p></div><Pretend on={practice()} /><p>{+b.startsAt - b.cancelHours * 36e5 > Date.now() ? `Free to cancel until ${when(new Date(+b.startsAt - b.cancelHours * 36e5), u.timezone)}.` : b.priceMinor ? "This lesson starts soon, so if you cancel you won't get your money back." : "This lesson starts soon. Please book only if you can come."}</p>{short > 0 && young ? <><p className="note">You need {money(short, b.currency)} more credit. Your parent can add it.</p><Form action={askParent} submit="Ask my parent" /></> : short > 0 && off ? <p className="note">Card payments aren't switched on yet. Please contact us.</p> : <Form action={payBooking.bind(null, id)} submit={short > 0 ? `Pay ${money(card, b.currency)}` : b.teacher.autoAccept ? "Confirm lesson" : "Send request"} tone="go" extra={<Link className="btn text" href={`/teachers/${b.teacher.slug}`}>Back</Link>} />}</div>
    <aside className="panel st"><div className="av"><Face name={b.teacher.user.name} art={b.teacher.art} photoId={b.teacher.photoId} /><h3>{b.teacher.user.name}</h3></div><div className="lines"><div><span>{b.type === "TRIAL" ? "Trial" : "Lesson"}</span><b>{(+b.endsAt - +b.startsAt) / 60_000} minutes</b></div><div><span>When</span><b>{when(b.startsAt, u.timezone)}</b></div><div><b>Price</b><span className="num">{money(b.priceMinor, b.currency)}</span></div>{has > 0 && b.priceMinor > 0 && <div><span>From your credit</span><b>−{money(Math.min(has, b.priceMinor), b.currency)}</b></div>}</div></aside></div></section>;
}
