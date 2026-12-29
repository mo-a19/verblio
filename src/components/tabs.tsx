"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function Tabs({ items }: { items: [string, string][] }) { const p = usePathname(); return <nav className="tabs" aria-label="Section">{items.map(([h, l]) => <Link key={h} href={h} aria-current={p === h ? "page" : undefined}>{l}</Link>)}</nav>; }
