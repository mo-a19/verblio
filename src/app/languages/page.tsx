import type { Metadata } from "next";
import Link from "next/link";
import { LANGUAGES } from "@/lib/languages";
export const metadata: Metadata = { title: "Languages" };
export default function Languages() {
  return <section className="band"><div className="in st" style={{ gap: 26 }}><h1>What do you want to speak?</h1><div className="langs">{LANGUAGES.map((l) => <Link key={l.code} className="lang" href={`/teachers?lang=${l.code}`} style={{ background: l.color, ["--c" as string]: l.color }}><b>{l.name}</b><i aria-hidden="true">{l.letter}</i></Link>)}</div></div></section>;
}
