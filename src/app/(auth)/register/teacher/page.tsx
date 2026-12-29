import type { Metadata } from "next";
import Link from "next/link";
import { Register } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Apply to teach" };
export default function Page() { return <><h1>Teach the language you love</h1><p>Create your account, then add your profile, prices and weekly hours. We review each application before it goes live.</p><Register teacher /><p>Already have an account? <Link href="/login">Log in</Link>.</p></>; }
