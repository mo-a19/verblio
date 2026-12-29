import type { Metadata } from "next";
import Link from "next/link";
import { Login, TestMail } from "@/components/auth-forms";
import { emailMode } from "@/modules/email";
export const metadata: Metadata = { title: "Log in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ reset?: string; next?: string }> }) {
  const q = await searchParams, next = q.next ? `?next=${encodeURIComponent(q.next)}` : "";
  return <><h1>Welcome back</h1>{q.reset && <p className="ok">Your password is changed. Please log in.</p>}<Login />{emailMode() === "test" && <TestMail />}<p><Link href="/forgot-password">Forgot your password?</Link></p><p>New here? <Link href={`/register${next}`}>Create a student account</Link> or <Link href="/register/teacher">apply to teach</Link>.</p></>;
}
