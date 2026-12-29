import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Manrope } from "next/font/google";
import { getSettings } from "@/modules/settings";
import { getUser, viewerZone } from "@/lib/session";
import { unread } from "@/modules/chats";
import { Logo } from "@/components/ui";
import { LogOut } from "@/components/auth-forms";
import { RememberZone } from "@/components/client-bits";
const head = Manrope({ subsets: ["latin"], variable: "--font-head" });
const body = Inter({ subsets: ["latin"], variable: "--font-body" });
export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return { title: { default: `${s.brandName}: ${s.tagline}`, template: `%s | ${s.brandName}` }, description: "Build practical language skills with expert guidance. Private video lessons with qualified instructors from around the world.", metadataBase: new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000") };
}
export default async function Layout({ children }: { children: React.ReactNode }) {
  const [s, u, zone] = await Promise.all([getSettings(), getUser(), viewerZone()]);
  const fresh = u && ["STUDENT", "TEACHER"].includes(u.role) ? await unread(u) : 0;
  const nav = !u ? [["/teachers", "Teachers"], ["/courses", "Courses"], ["/competitions", "Competitions"], ["/login", "Log in"]]
    : u.role === "STUDENT" ? [["/teachers", "Teachers"], ["/courses", "Courses"], ["/learn", "Learning"], ["/messages", "Messages"], ["/account", "Account"]]
    : u.role === "TEACHER" ? [["/teach", "Dashboard"], ["/teach/availability", "Hours"], ["/messages", "Messages"], ["/account", "Account"]]
    : [["/admin", "Overview"], ["/admin/teachers", "Teachers"], ["/admin/bookings", "Bookings"], ["/account", "Account"]];
  return <html lang="en" className={`${head.variable} ${body.variable}`}><body>
    <a className="skip" href="#main">Skip to content</a>
    <header className="top"><div className="in"><Link className="logo" href="/" aria-label={`${s.brandName} home`}><Logo name={s.brandName} /></Link><nav aria-label="Main">{nav.map(([h, l]) => <Link key={h} href={h}>{l}{h === "/messages" && fresh > 0 && <span className="m-dot" aria-label={`${fresh} unread`}>{fresh}</span>}</Link>)}</nav>{u ? <LogOut /> : <Link className="btn go" href="/register">Join free</Link>}</div></header>
    <main id="main">{children}</main>
    <footer className="band foot"><div className="in cols">
      <div className="st"><div className="logo"><Logo name={s.brandName} /></div><h2>{s.tagline}</h2><p>Every lesson moves you closer to a world of opportunities.</p><div><Link className="btn" href="/teachers">Find a teacher</Link></div></div>
      <div><h3>Learn</h3><Link href="/languages">Languages</Link><Link href="/courses">Courses</Link><Link href="/competitions">Competitions</Link><Link href="/pricing">Pricing</Link><Link href="/how-it-works">How it works</Link><Link href="/parent">For parents</Link></div>
      <div><h3>Teach</h3><Link href="/register/teacher">Apply to teach</Link><Link href="/faq">Questions</Link></div>
      <div><h3>{s.brandName}</h3><Link href="/about">About</Link><Link href="/contact">Contact</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link></div>
    </div></footer>
    {!u && <RememberZone known={zone} />}
  </body></html>;
}
