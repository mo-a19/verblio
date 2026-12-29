import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { languageName } from "@/lib/languages";
import { getUser, viewerZone } from "@/lib/session";
import { at } from "@/lib/time";
import { leaderboard } from "@/modules/progress";
export const metadata: Metadata = { title: "Competitions", description: "Friendly live speaking competitions for language learners." };
export default async function Page() {
  const [u, zone, board, list] = await Promise.all([getUser(), viewerZone(), leaderboard(), db.competition.findMany({ where: { status: { in: ["OPEN", "RUNNING", "FINISHED"] } }, include: { _count: { select: { entries: true } } }, orderBy: { startsAt: "desc" }, take: 40 })]);
  const live = list.filter((c) => c.status !== "FINISHED").reverse(), old = list.filter((c) => c.status === "FINISHED");
  const Row = ({ c }: { c: (typeof list)[number] }) => <Link className="x-row" href={`/competitions/${c.id}`}><span><b className="c-title">{c.title}</b><br /><span className="mut">{languageName(c.languageCode)}, {c.status === "OPEN" ? `starts ${at(c.startsAt, zone).toFormat("d LLLL")}` : c.status === "RUNNING" ? `round ${c.round}` : `finished, ${at(c.startsAt, zone).toFormat("LLLL yyyy")}`}</span></span><span className={`pill ${c.status === "OPEN" && c.closesAt > new Date() ? "good" : ""}`}>{c.status === "OPEN" ? (c.closesAt > new Date() ? `${c._count.entries} of ${c.maxEntries} places taken` : "Sign-up closed") : c.status === "RUNNING" ? "Running now" : "Results"}</span></Link>;
  return <section className="band"><div className="in dash"><div className="st" style={{ gap: 30 }}><div className="st" style={{ gap: 6 }}><h1>Competitions</h1><p className="mut">Short live speaking rounds in small groups. Free to enter, for adults.</p></div>{live.length ? <div className="st">{live.map((c) => <Row key={c.id} c={c} />)}</div> : <p className="mut">Nothing is planned right now. Check back soon.</p>}{old.length > 0 && <div className="st"><h2>Past competitions</h2>{old.map((c) => <Row key={c.id} c={c} />)}</div>}</div>
    <div className="panel st" id="board" style={{ alignSelf: "start" }}><h2>This month's leaderboard</h2><p className="mut sm">Most hours in lessons. Only people who chose to appear, after 3 lessons.</p>{board.length ? <ol className="lines c-list">{board.map((b, i) => <li key={b.id}><span><b>{i + 1}</b> &nbsp;{b.name}{b.id === u?.id && " (you)"}</span><b>{b.hours} h</b></li>)}</ol> : <p>Nobody yet this month.</p>}{u?.role === "STUDENT" && !u.guardianEmail && !u.onBoard && <Link href="/learn/progress">Put me on it</Link>}</div></div></section>;
}