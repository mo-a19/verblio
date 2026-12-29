import type { Metadata } from "next";
import { linkAction } from "@/app/actions/parent";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "For parents" };
export default async function Page({ searchParams }: { searchParams: Promise<{ gone?: string }> }) {
  return <section className="band"><div className="narrow st" style={{ gap: 24 }}>{(await searchParams).gone && <p className="ok">The account and your child's details have been deleted.</p>}<h1>For parents</h1><p>Your parent page shows your child's lessons. You can cancel or watch a lesson, report a problem, or take back your permission. We'll email you a private link.</p><Form action={linkAction} submit="Email me a link"><label>Your email<input name="email" type="email" autoComplete="email" required /></label></Form></div></section>;
}
