import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "./auth";
import { db } from "./db";
import { validZone } from "./time";
import { isMinor } from "./age";
import type { Role } from "@/generated/prisma/client";
/** Role and suspension are read from the database on every request, so a change applies at once. */
export const getUser = cache(async () => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const u = await db.user.findUnique({ where: { id: s.user.id }, include: { teacher: true, guardian: true } });
  if (!u || u.suspended || (isMinor(u) && u.guardian?.status !== "ACTIVE")) return null;
  return u;
});
export async function requireUser(...roles: Role[]) {
  const u = await getUser();
  if (!u) redirect(`/login?next=${encodeURIComponent((await headers()).get("x-path") ?? "/")}`);
  if (roles.length && !roles.includes(u.role)) notFound();
  return u;
}
export async function requireTeacher() {
  const u = await requireUser("TEACHER");
  return { user: u, teacher: u.teacher ?? notFound() };
}
export async function viewerZone() {
  const u = await getUser();
  if (u) return u.timezone;
  const c = decodeURIComponent((await cookies()).get("tz")?.value ?? "");
  return validZone(c) ? c : "UTC";
}
