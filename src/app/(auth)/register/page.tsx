import type { Metadata } from "next";
import Link from "next/link";
import { Register } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Create an account" };
export default function Page() { return <><h1>Start speaking</h1><p>Create a free student account. You only pay when you book.</p><Register /><p>Already have an account? <Link href="/login">Log in</Link>. Want to teach? <Link href="/register/teacher">Apply here</Link>.</p></>; }
