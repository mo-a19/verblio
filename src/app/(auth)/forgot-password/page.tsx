import type { Metadata } from "next";
import { Forgot } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Reset your password" };
export default function Page() { return <><h1>Reset your password</h1><Forgot /></>; }
