import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { LANGUAGES, languageName } from "@/lib/languages";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
import { createAction } from "@/app/actions/community";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Competitions" };
export default async function Page() {
  const u = await requireUser("ADMIN", "SUPER_ADMIN"), list = await db.competition.findMany({ include: { _count: { select: { entries: true } } }, orderBy: { startsAt: "desc" }, take: 100 });
  return <div className="dash"><div className="st"><h1>Competitions</h1>{list.length ? <div className="lines">{list.map((c) => <div key={c.id} className="row"><span><b>{c.title}</b> <span className="pill">{{ DRAFT: "Draft", OPEN: "Sign-up", RUNNING: `Round ${c.round}`, FINISHED: "Finished", CANCELLED: "Cancelled" }[c.status]}</span><br /><span className="mut sm">{languageName(c.languageCode)}, {when(c.startsAt, u.timezone)}, {c._count.entries} people</span></span><Link className="btn" href={`/admin/competitions/${c.id}`}>Manage</Link></div>)}</div> : <p className="mut">None yet.</p>}</div>
    <div className="panel st" style={{ alignSelf: "start" }}><h2>New competition</h2><Form action={createAction} submit="Open sign-up"><label>Title<input name="title" maxLength={90} required /></label><label>What it's about<textarea name="description" maxLength={2000} required /></label><div className="grid2"><label>Language<select name="languageCode">{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label><label>Places<input type="number" name="maxEntries" min={2} max={256} defaultValue={16} required /></label><label>Sign-up closes<input type="datetime-local" name="closesAt" required /></label><label>First round<input type="datetime-local" name="startsAt" required /></label></div><label>Prize (optional)<input name="prize" maxLength={160} /></label><p className="sm mut">Times are in {u.timezone.replaceAll("_", " ")}. Avoid cash prizes until a lawyer has checked contest rules.</p></Form></div></div>;
}