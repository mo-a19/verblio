import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { at } from "@/lib/time";
import { listChats } from "@/modules/chats";
import { Face } from "@/components/ui";
export const metadata: Metadata = { title: "Messages" };
export default async function Page() {
  const u = await requireUser("STUDENT", "TEACHER"), list = await listChats(u);
  return <section className="band"><div className="in st" style={{ maxWidth: 760 }}><h1>Messages</h1>{list.length ? <div className="lines">{list.map((c) => { const n = u.role === "TEACHER" ? c.student.name : c.teacher.user.name, m = c.messages[0]; return <Link key={c.id} className="m-row" href={`/messages/${c.id}`}><span className="av"><Face name={n} photoId={u.role === "TEACHER" ? null : c.teacher.photoId} /><span><b>{n}</b>{c._count.messages > 0 && <> <span className="pill good">{c._count.messages} new</span></>}<br /><span className="mut">{m ? m.body.slice(0, 80) : "No messages yet"}</span></span></span>{m && <span className="mut sm" style={{ whiteSpace: "nowrap" }}>{at(m.createdAt, u.timezone).toFormat("d LLL")}</span>}</Link>; })}</div> : <p className="mut">{u.role === "TEACHER" ? "Chats with your students appear here." : "Open a teacher's profile to write to them."}</p>}</div></section>;
}