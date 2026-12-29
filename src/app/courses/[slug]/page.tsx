import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isMinor } from "@/lib/age";
import { languageName } from "@/lib/languages";
import { money } from "@/lib/money";
import { getUser } from "@/lib/session";
import { isAdmin } from "@/modules/bookings";
import { LEVEL_NAME, quizOf } from "@/modules/courses";
import { balance, student } from "@/modules/ledger";
import { paymentMode, practice } from "@/modules/stripe";
import { askParent, buyCourse } from "@/app/actions/pay";
import { Form } from "@/components/form";
import { Face, Pretend } from "@/components/ui";
type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ new?: string; done?: string }> };
const find = (slug: string) => db.course.findUnique({ where: { slug }, include: { teacher: { include: { user: true } }, lessons: { orderBy: { position: "asc" } } } });
export async function generateMetadata({ params }: P): Promise<Metadata> { const c = await find((await params).slug); return c?.status === "PUBLISHED" ? { title: c.title, description: c.summary } : { title: "Course" }; }
export default async function CoursePage({ params, searchParams }: P) {
  const [{ slug }, q, u] = [await params, await searchParams, await getUser()], c = await find(slug); if (!c) notFound();
  const e = u && (await db.enrolment.findUnique({ where: { courseId_userId: { courseId: c.id, userId: u.id } }, include: { progress: true } })), staff = Boolean(u && (isAdmin(u) || c.teacher.userId === u.id)), live = c.status === "PUBLISHED" && c.teacher.status === "APPROVED" && !c.teacher.user.suspended;
  if (!live && !e && !staff) notFound();
  const done = new Set(e?.progress.map((p) => p.lessonId)), next = c.lessons.find((l) => !done.has(l.id)), short = u?.role === "STUDENT" && !e ? c.priceMinor - (await balance(db, student(u.id), c.currency)) : 0;
  return <section className="band"><div className="in prof"><div className="st" style={{ gap: 30 }}>
    {q.done && e?.completedAt && <p className="ok">Well done! You finished the course.</p>}{q.new && e && !q.done && <p className="ok">You're in. Start with the first lesson.</p>}{!live && <p className="note">This course isn't public.</p>}
    <div className="st"><p className="mut">{languageName(c.languageCode)}, {c.level} {LEVEL_NAME[c.level].toLowerCase()}</p><h1>{c.title}</h1><p style={{ fontSize: 19 }}>{c.summary}</p>{c.description && <p style={{ whiteSpace: "pre-line" }}>{c.description}</p>}</div>
    <div className="st"><h2>{c.lessons.length} {c.lessons.length === 1 ? "lesson" : "lessons"}</h2><ol className="lines c-list">{c.lessons.map((l, i) => <li key={l.id}><span><b>{i + 1}. {e || staff ? <Link href={`/courses/${slug}/${l.id}`}>{l.title}</Link> : l.title}</b>{quizOf(l.quiz).length > 0 && <span className="mut sm"><br />With a quiz</span>}</span>{done.has(l.id) && <span className="b" style={{ color: "var(--ok)" }}>✓ Done</span>}</li>)}</ol></div></div>
    <aside className="panel st">{e ? <><h2>{e.completedAt ? "Finished" : `${done.size} of ${c.lessons.length} done`}</h2><progress className="c-bar" value={Math.min(done.size, c.lessons.length)} max={c.lessons.length || 1} aria-label="Your progress" />{next && <Link className="btn go" href={`/courses/${slug}/${next.id}`}>{done.size ? "Continue" : "Start"}</Link>}{e.certificateCode && <Link className="btn" href={`/certificates/${e.certificateCode}`}>See my certificate</Link>}</>
      : <><b className="num big">{c.priceMinor ? money(c.priceMinor, c.currency) : "Free"}</b>{!u ? <Link className="btn go" href={`/login?next=/courses/${slug}`}>Log in to join</Link> : u.role !== "STUDENT" ? <p className="note">Only student accounts can join a course.</p> : short > 0 && isMinor(u) ? <><p>You need {money(short, c.currency)} more credit.</p><Form className="" action={askParent} submit="Ask my parent" /></> : short > 0 && paymentMode() === "off" ? <p className="note">Card payments aren't switched on yet.</p> : <Form className="" action={buyCourse.bind(null, c.id)} submit={!c.priceMinor ? "Join for free" : short > 0 ? "Buy course" : "Pay with my credit"} tone="go" />}{c.priceMinor > 0 && <Pretend on={practice()} />}<p className="mut sm">Keep access after you finish. You get a certificate from us at the end.</p></>}
      <div className="av"><Face name={c.teacher.user.name} photoId={c.teacher.photoId} /><div><b>{c.teacher.user.name}</b><br /><Link href={`/teachers/${c.teacher.slug}`}>View profile</Link></div></div></aside></div></section>;
}