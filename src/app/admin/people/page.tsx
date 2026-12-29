import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { isChildEmail, usernameOf } from "@/lib/age";
import { setAdmin, suspendUser } from "@/app/actions/admin";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "People" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireUser("ADMIN", "SUPER_ADMIN"), q = ((await searchParams).q ?? "").slice(0, 80), has = { contains: q, mode: "insensitive" as const }, list = await db.user.findMany({ where: q ? { OR: [{ name: has }, { email: has }] } : {}, orderBy: { createdAt: "desc" }, take: 100 }), role = { STUDENT: "Student", TEACHER: "Teacher", ADMIN: "Admin", SUPER_ADMIN: "Super admin" };
  return <div className="st"><h1>People</h1><form className="row"><label style={{ flex: "1 1 260px" }}>Name or email<input type="search" name="q" defaultValue={q} /></label><button style={{ alignSelf: "end" }}>Search</button></form><div className="lines">{list.map((p) => <div key={p.id} className="row"><span><b>{p.name}</b> <span className="pill">{role[p.role]}</span>{p.suspended && <span className="pill bad">Suspended</span>}<br /><span className="mut sm">{isChildEmail(p.email) ? `Username ${usernameOf(p.email)}, joined under 18` : p.email}{p.emailVerified ? "" : ", not active yet"}</span></span><div className="row">{me.role === "SUPER_ADMIN" && ["STUDENT", "ADMIN"].includes(p.role) && !p.guardianEmail && <Form className="" action={setAdmin.bind(null, p.id, p.role === "STUDENT")} submit={p.role === "STUDENT" ? "Make admin" : "Remove admin"} tone="" confirm={p.role === "STUDENT" ? `Give ${p.name} admin access?` : `Remove ${p.name}'s admin access?`} />}{p.id !== me.id && <Form className="" action={suspendUser.bind(null, p.id, !p.suspended)} submit={p.suspended ? "Restore" : "Suspend"} tone="" confirm={p.suspended ? undefined : `Suspend ${p.name}? They will be logged out.`} />}</div></div>)}</div>{!list.length && <p className="mut">Nobody matches that.</p>}</div>;
}
