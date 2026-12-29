import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { toggleFavourite } from "@/app/actions/student";
import { Empty, Face, Stars } from "@/components/ui";
export const metadata: Metadata = { title: "Saved teachers" };
export default async function Page() {
  const u = await requireUser("STUDENT"), list = await db.favourite.findMany({ where: { userId: u.id, teacher: { status: "APPROVED" } }, include: { teacher: { include: { user: true } } }, orderBy: { createdAt: "desc" } });
  return <div className="st"><h1>Saved teachers</h1>{list.length ? <div className="lines">{list.map(({ teacher: t }) => <div key={t.id} className="row"><div className="av"><Face name={t.user.name} art={t.art} photoId={t.photoId} /><div><b>{t.user.name}</b><br /><Stars avg={t.ratingAvg} count={t.ratingCount} /></div></div><div className="row"><form action={toggleFavourite.bind(null, t.id)}><button>Remove</button></form><Link className="btn go" href={`/teachers/${t.slug}`}>Book</Link></div></div>)}</div> : <Empty title="No saved teachers yet"><Link className="btn blue" href="/teachers">Find a teacher</Link></Empty>}</div>;
}
