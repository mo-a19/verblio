import type { Metadata } from "next";
import { Reset } from "@/components/auth-forms";
export const metadata: Metadata = { title: "Choose a new password" };
export default function Page() { return <><h1>Choose a new password</h1><Reset /></>; }
