import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
import { Face } from "@/components/ui";
export const metadata: Metadata = { title: "Teachers" };
export default async function Page() {
  const u = await requireUser("ADMIN", "SUPER_ADMIN"), list = await db.teacherProfile.findMany({ include: { user: true }, orderBy: [{ submittedAt: "asc" }, { createdAt: "desc" }], take: 400 }), order = ["SUBMITTED", "APPROVED", "SUSPENDED", "REJECTED", "DRAFT"], tone: Record<string, string> = { SUBMITTED: "wait", APPROVED: "good", SUSPENDED: "bad", REJECTED: "bad", DRAFT: "" }, name: Record<string, string> = { SUBMITTED: "Waiting for review", APPROVED: "Live", SUSPENDED: "Paused", REJECTED: "Needs changes", DRAFT: "Not sent yet" };
  return <div className="st"><h1>Teachers</h1><div className="lines">{list.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map((t) => <div key={t.id} className="row"><div className="av"><Face name={t.user.name} art={t.art} photoId={t.photoId} /><div><b>{t.user.name}</b><br /><span className="mut sm">{t.submittedAt ? `Sent ${when(t.submittedAt, u.timezone)}` : t.user.email}</span></div></div><div className="row"><span className={`pill ${tone[t.status]}`}>{name[t.status]}</span><Link className="btn" href={`/admin/teachers/${t.id}`}>Open</Link></div></div>)}</div></div>;
}
