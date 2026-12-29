import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
export const metadata: Metadata = { title: "Messages" };
export default async function Page() { const u = await requireUser("ADMIN", "SUPER_ADMIN"), list = await db.contactMessage.findMany({ orderBy: { createdAt: "desc" }, take: 100 }); return <div className="st"><h1>Contact messages</h1><div className="lines">{list.map((m) => <div key={m.id} style={{ display: "block" }}><p><b>{m.name}</b> <span className="mut">{m.email}, {when(m.createdAt, u.timezone)}</span></p><p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{m.message}</p></div>)}</div>{!list.length && <p className="mut">No messages yet.</p>}</div>; }
