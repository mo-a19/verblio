import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
/** Sends each person to their own dashboard after login. */
export default async function Home() { const u = await requireUser(); redirect(u.role === "STUDENT" ? "/learn" : u.role === "TEACHER" ? "/teach" : "/admin"); }
