import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { when } from "@/lib/time";
export const metadata: Metadata = { title: "Audit log" };
export default async function Page() { const u = await requireUser("SUPER_ADMIN"), list = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 }), who = new Map((await db.user.findMany({ where: { id: { in: list.flatMap((l) => l.actorId ?? []) } } })).map((p) => [p.id, p.name])); return <div className="st"><h1>Audit log</h1><p className="mut">Entries can't be edited or deleted.</p><div className="lines">{list.map((l) => <div key={l.id} style={{ display: "block" }}><p><b>{l.action}</b> <span className="mut">by {who.get(l.actorId ?? "") ?? "system"}, {when(l.createdAt, u.timezone)}</span></p>{(l.before || l.after) && <details><summary style={{ cursor: "pointer" }}>What changed</summary><pre style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{JSON.stringify({ before: l.before, after: l.after }, null, 1)}</pre></details>}</div>)}</div></div>; }
