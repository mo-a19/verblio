import { Suspense } from "react";
export default function AuthLayout({ children }: { children: React.ReactNode }) { return <section className="band"><div className="narrow st" style={{ gap: 24 }}><Suspense>{children}</Suspense></div></section>; }
