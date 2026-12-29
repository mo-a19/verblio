import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { isMinor } from "@/lib/age";
import { Report } from "@/components/report";
import { at, city, when } from "@/lib/time";
import { isAdmin, isLate } from "@/modules/bookings";
import { roomOpen } from "@/modules/lessons";
import { cancelAction, reviewAction } from "@/app/actions/student";
import { answerAction } from "@/app/actions/teacher";
import { evaluateAction, openChatAction } from "@/app/actions/community";
import { Notes } from "@/components/notes";
import { SKILLS } from "@/modules/progress";
import { practice } from "@/modules/stripe";
import { Form } from "@/components/form";
import { Face, Pretend, STATUS, Status } from "@/components/ui";
export const metadata: Metadata = { title: "Lesson" };
export default async function Lesson({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string; moved?: string }> }) {
  const u = await requireUser(), { id } = await params, q = await searchParams;
  const b = await db.booking.findFirst({ where: { id, ...(isAdmin(u) ? {} : { OR: [{ studentId: u.id }, { teacher: { userId: u.id } }] }) }, include: { student: true, teacher: { include: { user: true } }, events: { orderBy: { createdAt: "asc" } }, review: true, evaluation: true } });
  if (!b) notFound();
  const student = u.id === b.studentId, teacher = u.id === b.teacher.userId, z = u.timezone, future = b.startsAt > new Date(), late = isLate(b), minutes = (+b.endsAt - +b.startsAt) / 60_000;
  const canCancel = future && ["CONFIRMED", "PENDING_APPROVAL"].includes(b.status);
  return <section className="band"><div className="in prof"><div className="st" style={{ gap: 28 }}>
    {q.new && ["CONFIRMED", "PENDING_APPROVAL"].includes(b.status) && <p className="ok">{b.status === "PENDING_APPROVAL" ? "Request sent. We'll email you when the teacher answers." : "You're booked. We've emailed you both, and we'll remind you before the lesson."}</p>}{q.moved && b.status === "CONFIRMED" && <p className="ok">The lesson has moved. You've both been emailed.</p>}
    <div className="st"><div><Status s={b.status} /></div><h1>{at(b.startsAt, z).toFormat("cccc d LLLL, HH:mm")}</h1><p>{minutes} minutes, {b.type === "TRIAL" ? "trial lesson" : "regular lesson"}, shown in {city(z)} time</p></div>
    <div className="row">{roomOpen(b) && !isAdmin(u) && <Link className="btn go" href={`/lessons/${id}/room`}>Open lesson room</Link>}{b.status === "CONFIRMED" && future && !isAdmin(u) && !(student && late) && <Link className="btn" href={`/lessons/${id}/reschedule`}>Move lesson</Link>}{["CONFIRMED"].includes(b.status) && future && <a className="btn" href={`/api/v1/lessons/${id}/calendar`}>Add to calendar</a>}</div>
    {b.status === "CONFIRMED" && !roomOpen(b) && future && <p className="mut">The lesson room opens ten minutes before the start.</p>}
    {b.status === "PENDING_APPROVAL" && teacher && <div className="row"><Form className="" action={answerAction.bind(null, id, true)} submit="Accept" tone="go" /><Form className="" action={answerAction.bind(null, id, false)} submit="Decline" tone="" /></div>}
    {b.status === "COMPLETED" && student && !b.review && <div className="st"><h2>How was your lesson?</h2><Form action={reviewAction.bind(null, id)} submit="Post review"><label>Rating<select name="rating" defaultValue="" required><option value="" disabled>Choose a rating</option>{[[5, "5, excellent"], [4, "4, good"], [3, "3, okay"], [2, "2, poor"], [1, "1, bad"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label><label>What should other students know?<textarea name="body" minLength={10} maxLength={1500} required /></label></Form></div>}
    {b.review && <div className="st"><h2>{student ? "Your review" : "Student review"}</h2><p className="b">{"★".repeat(b.review.rating)}</p><p>{b.review.body}</p></div>}
    {b.evaluation && !teacher && <div className="st"><h2>Notes from {b.teacher.user.name.split(" ")[0]}</h2><Notes e={b.evaluation} /></div>}
    {b.status === "COMPLETED" && teacher && <div className="st"><h2>{b.evaluation ? "Your notes" : "How did your student do?"}</h2><Form action={evaluateAction.bind(null, id)} submit={b.evaluation ? "Update notes" : "Send notes"}><div className="grid2">{SKILLS.map((k) => <label key={k}>{k[0].toUpperCase() + k.slice(1)}<select name={k} defaultValue={b.evaluation?.[k] ?? ""} required><option value="" disabled>Choose</option>{["1, just starting", "2, basic", "3, getting there", "4, good", "5, excellent"].map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select></label>)}</div><label>What went well?<textarea name="strengths" defaultValue={b.evaluation?.strengths} minLength={5} maxLength={2000} required /></label><label>What to practise next<textarea name="nextSteps" defaultValue={b.evaluation?.nextSteps} minLength={5} maxLength={2000} required /></label></Form></div>}
    {canCancel && <details><summary className="b" style={{ cursor: "pointer", padding: "10px 0" }}>Cancel this lesson</summary><div className="st" style={{ paddingTop: 10 }}>{student && late && b.status === "CONFIRMED" && <p className="note">It's less than {b.cancelHours} hours before the lesson, so the teacher is still paid and your credit isn't returned.</p>}<Form action={cancelAction.bind(null, id)} submit="Cancel lesson" tone=""><label>Reason{isAdmin(u) ? "" : " (optional)"}<input name="reason" maxLength={300} required={isAdmin(u)} /></label></Form></div></details>}
    {(student || teacher) && <Report id={id} />}<div className="st"><h2>History</h2><div className="lines">{b.events.map((e) => <div key={e.id}><span>{STATUS[e.toStatus][0]}{e.reason && <span className="mut"><br />{e.reason}</span>}</span><span className="mut sm">{when(e.createdAt, z)}</span></div>)}</div></div></div>
    <aside className="panel st">{(isAdmin(u) || student) && <div className="av"><Face name={b.teacher.user.name} art={b.teacher.art} photoId={b.teacher.photoId} /><div><h3>{b.teacher.user.name}</h3><Link href={`/teachers/${b.teacher.slug}`}>View profile</Link></div></div>}{(isAdmin(u) || teacher) && <div className="av"><Face name={b.student.name} /><div><h3>{b.student.name}</h3><span className="mut">Student, {b.student.timezone.replaceAll("_", " ")}</span>{isMinor(b.student) && <p><span className="pill wait">Under 18</span></p>}</div></div>}{teacher && isMinor(b.student) && <p className="note sm">A parent gets every email and may watch this lesson. Keep all contact on this site.</p>}<div className="lines"><div><span>Price</span><b>{money(b.priceMinor, b.currency)}</b></div>{+b.startsAt - b.cancelHours * 36e5 > Date.now() && <div><span>Free to cancel until</span><b>{when(new Date(+b.startsAt - b.cancelHours * 36e5), z)}</b></div>}</div>{(student || teacher) && <Form className="" action={openChatAction.bind(null, student ? b.teacherId : b.studentId)} submit={`Message ${(student ? b.teacher.user.name : b.student.name).split(" ")[0]}`} tone="" />}<Pretend on={practice()} /></aside>
  </div></section>;
}
