import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isMinor } from "@/lib/age";
import { requireUser } from "@/lib/session";
import { readChat } from "@/modules/chats";
import { reportChatAction, sendAction } from "@/app/actions/community";
import { Bubbles } from "@/components/bubbles";
import { ChatBox } from "@/components/chat";
import { Form } from "@/components/form";
import { Face } from "@/components/ui";
export const metadata: Metadata = { title: "Chat" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser("STUDENT", "TEACHER"), { id } = await params, c = await readChat(u, id); if (!c) notFound(); const name = u.role === "TEACHER" ? c.student.name : c.teacher.user.name;
  return <section className="band"><div className="in st" style={{ maxWidth: 760 }}><p><Link href="/messages">All messages</Link></p><div className="av"><Face name={name} photoId={u.role === "TEACHER" ? null : c.teacher.photoId} /><h1>{u.role === "TEACHER" ? name : <Link href={`/teachers/${c.teacher.slug}`}>{name}</Link>}</h1></div>{isMinor(c.student) && <p className="note sm">A parent can read this chat. Contact details and links aren't allowed.</p>}
    <Bubbles list={c.messages} mine={(m) => m.senderId === u.id} zone={u.timezone} /><ChatBox action={sendAction.bind(null, id)} last={c.messages[0]?.id ?? ""} />
    <details><summary className="mut" style={{ cursor: "pointer", padding: "10px 0" }}>Report this chat</summary><Form action={reportChatAction.bind(null, id)} submit="Send report" tone=""><label>What's wrong?<textarea name="reason" minLength={10} maxLength={3000} required /></label><p className="sm mut">Our team can read this chat only after someone reports it.</p></Form></details></div></section>;
}