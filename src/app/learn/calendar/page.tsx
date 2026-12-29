import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
import { blockAction, unblockAction } from "@/app/actions/student";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Busy times" };
export default async function Page() {
  const u = await requireUser("STUDENT"), list = await db.studentBlock.findMany({ where: { userId: u.id, endsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" } });
  return <div className="dash"><div className="st"><h1>When you're busy</h1><p>We won't offer you lessons at these times.</p>{list.length ? <div className="lines">{list.map((b) => <div key={b.id}><span>{when(b.startsAt, u.timezone)} to {when(b.endsAt, u.timezone)}</span><form action={unblockAction.bind(null, b.id)}><button>Remove</button></form></div>)}</div> : <p className="mut">You haven't blocked any time.</p>}</div><div className="panel st"><h2>Block time</h2><Form action={blockAction} submit="Block this time"><label>From<input type="datetime-local" name="from" required /></label><label>To<input type="datetime-local" name="to" required /></label></Form></div></div>;
}
