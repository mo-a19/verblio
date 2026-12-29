import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { at } from "@/lib/time";
import { badges, SKILLS } from "@/modules/progress";
import { boardAction } from "@/app/actions/community";
import { Form } from "@/components/form";
import { Notes, Skills } from "@/components/notes";
import type { Evaluation } from "@/generated/prisma/client";
export const metadata: Metadata = { title: "Progress" };
const avg = (l: Evaluation[]) => Object.fromEntries(SKILLS.map((k) => [k, l.reduce((n, e) => n + e[k], 0) / l.length])) as Record<(typeof SKILLS)[number], number>;
export default async function Progress() {
  const u = await requireUser("STUDENT"), [list, b] = await Promise.all([db.evaluation.findMany({ where: { studentId: u.id }, include: { teacher: { include: { user: true } }, booking: true }, orderBy: { booking: { startsAt: "desc" } }, take: 60 }), badges(u.id)]);
  return <div className="st" style={{ gap: 40 }}><h1>Your progress</h1><div className="dash"><div className="st"><h2>Skills</h2>{list.length ? <><Skills now={avg(list.slice(0, 3))} first={list.length > 3 ? avg(list.slice(-3)) : undefined} /><p className="mut sm">{list.length > 3 ? "The average of your last three lessons, compared with your first three." : "The average of your latest lessons, out of 5."}</p></> : <p className="mut">Your teacher rates your skills after a lesson. You'll see them here.</p>}</div>
    <div className="st"><h2>Badges</h2><ul className="p-badges">{b.list.map(([n, t, on]) => <li key={n} className={on ? "on" : ""}><b>{n}</b><span>{t}</span><span className="skip">{on ? "Earned" : "Not earned yet"}</span></li>)}</ul></div></div>
    <div className="st"><h2>Teacher notes</h2>{list.map((e, i) => <details key={e.id} className="panel" open={i === 0}><summary style={{ cursor: "pointer" }}><b>{at(e.booking.startsAt, u.timezone).toFormat("d LLLL yyyy")}</b> with {e.teacher.user.name}</summary><div style={{ paddingTop: 18 }}><Notes e={e} /></div></details>)}{!list.length && <p className="mut">No notes yet.</p>}</div>
    {!u.guardianEmail && <div className="panel row sb"><div><h3>Monthly leaderboard</h3><p className="mut">{u.onBoard ? "You're on it, shown by first name and initial." : "Join in, shown by first name and initial only."} <Link href="/competitions#board">See it</Link></p></div><Form className="" action={boardAction.bind(null, !u.onBoard)} submit={u.onBoard ? "Take me off" : "Join"} tone={u.onBoard ? "" : "blue"} /></div>}</div>;
}