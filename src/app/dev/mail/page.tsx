import { notFound } from "next/navigation";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
/** Test mailbox. Shown only in local test mode, because it reveals every email. */
export default async function Mail() {
  if (process.env.DEV_MAILBOX !== "1" || new URL(process.env.BETTER_AUTH_URL ?? "https://x").hostname !== "localhost") notFound();
  const mail = await db.emailMessage.findMany({ orderBy: { createdAt: "desc" }, take: 40 });
  return <section className="band"><div className="in st"><h1>Test mailbox</h1><p className="note">Local testing only. None of these emails were really sent.</p><div className="lines">{mail.map((m) => <div key={m.id} style={{ display: "block" }}><p><b>{m.subject}</b> <span className="mut">to {m.to}</span></p>{m.body.split("\n").map((l, i) => <p key={i} style={{ overflowWrap: "anywhere" }}>{/^https?:/.test(l) ? <a href={l}>{l}</a> : l}</p>)}</div>)}</div>{!mail.length && <p>No emails yet.</p>}</div></section>;
}
