import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
import { enterMatch, MARKS } from "@/modules/competitions";
import { scoreAction } from "@/app/actions/community";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Competition room" };
export default async function Page({ params }: { params: Promise<{ id: string; match: string }> }) {
  const u = await requireUser("STUDENT", "TEACHER"), { id, match } = await params, x = await enterMatch(u.id, match); if (!x || x.m.competitionId !== id) notFound(); const { m, video } = x, started = m.startsAt <= new Date();
  return <section className="band room"><div className="in st"><h1 className="skip">{m.competition.title}, group {m.number}</h1><div className={x.judge ? "stage" : ""}><div className="main">{video?.kind === "daily" ? <iframe src={video.url} title="Group video" allow="camera; microphone; fullscreen; autoplay" /> : <div className="waiting"><h2>{video ? "Test room" : m.finishedAt ? "This group is finished" : "The room isn't open"}</h2><p>{video ? "Real video starts when a Daily account is connected. You would meet your group here." : m.finishedAt ? "See the scores on the competition page." : `It opens ten minutes before ${when(m.startsAt, u.timezone)}.`}</p></div>}</div>
    {x.judge && <div className="board st"><h2>Scores</h2>{m.finishedAt || !started ? <p>{m.finishedAt ? "You've scored this group." : "You can score once the group has started."}</p> : <Form action={scoreAction.bind(null, id, match)} submit="Finish group" confirm="Save these scores? You can't change them later.">{m.seats.map((s) => <fieldset key={s.entryId} className="c-q"><legend className="b">{s.entry.user.name}</legend><div className="x-marks">{MARKS.map((k) => <label key={k}>{k[0].toUpperCase() + k.slice(1)}<input type="number" name={`${s.entryId}:${k}`} min={0} max={5} defaultValue={3} required /></label>)}</div></fieldset>)}<p className="sm mut">0 to 5 each. Give zeros to anyone who didn't come.</p></Form>}</div>}</div><div><Link className="btn" href={`/competitions/${id}`}>Back to the competition</Link></div></div></section>;
}