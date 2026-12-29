import type { Metadata } from "next";
import Link from "next/link";
import { TestMail } from "@/components/auth-forms";
import { emailMode } from "@/modules/email";
export const metadata: Metadata = { title: "Check your email" };
export default async function Page({ searchParams }: { searchParams: Promise<{ username?: string }> }) { const name = (await searchParams).username; if (name && /^[a-z]+-\d{5}$/.test(name)) return <><h1>Ask your parent to check their email</h1><p>We've asked them if you can join. You can log in as soon as they say yes.</p><div className="panel st"><p>Your username is</p><p className="num big">{name}</p><p className="mut">Write it down. You need it to log in.</p></div>{emailMode() === "test" && <TestMail />}</>; return <><h1>Check your email</h1><p>We've sent you a link to confirm your address. Open it to finish.</p><p className="mut">Nothing there? Look in your spam folder, or <Link href="/login">log in</Link> to get a new link.</p>{emailMode() === "test" && <TestMail />}</>; }
