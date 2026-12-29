import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { hideReview } from "@/app/actions/admin";
export const metadata: Metadata = { title: "Reviews" };
export default async function Page() { await requireUser("ADMIN", "SUPER_ADMIN"); const list = await db.review.findMany({ include: { student: true, teacher: { include: { user: true } } }, orderBy: { createdAt: "desc" }, take: 100 }); return <div className="st"><h1>Reviews</h1><div className="lines">{list.map((r) => <div key={r.id}><span><b>{"★".repeat(r.rating)}</b> {r.student.name} about {r.teacher.user.name}{r.hidden && <> <span className="pill bad">Hidden</span></>}<br />{r.body}</span><form action={hideReview.bind(null, r.id, !r.hidden)}><button>{r.hidden ? "Show" : "Hide"}</button></form></div>)}</div>{!list.length && <p className="mut">No reviews yet.</p>}</div>; }
