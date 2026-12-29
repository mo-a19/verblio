import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { closeChatReport } from "@/app/actions/community";
import { Bubbles } from "@/components/bubbles";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Reported chat" };
/** Private chats stay private: this page opens only while a report is open, and every visit is logged. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireUser("ADMIN", "SUPER_ADMIN"), c = await db.conversation.findFirst({ where: { id: (await params).id, reportedAt: { not: null } }, include: { student: true, teacher: { include: { user: true } }, messages: { orderBy: { createdAt: "desc" }, take: 500 } } }); if (!c) notFound();
  await db.auditLog.create({ data: { actorId: a.id, action: "chat.read_reported", targetType: "Conversation", targetId: c.id } });
  return <div className="st" style={{ maxWidth: 760 }}><h1>{c.student.name} and {c.teacher.user.name}</h1><p className="note">Reported by the {c.reportedBy}: {c.reportReason}</p><p><Link href={`/admin/teachers/${c.teacherId}`}>Open the teacher</Link></p><Bubbles list={c.messages} mine={(m) => m.senderId === c.teacher.userId} zone={a.timezone} names={(m) => (m.senderId === c.studentId ? c.student.name : c.teacher.user.name)} /><Form action={closeChatReport.bind(null, c.id)} submit="Close report"><label>What did you do about it?<textarea name="outcome" minLength={5} maxLength={3000} required /></label></Form></div>;
}