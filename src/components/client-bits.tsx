"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
/** Remembers a visitor's timezone, so times are right before they log in. */
export function RememberZone({ known }: { known: string }) {
  const router = useRouter();
  useEffect(() => { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; if (z && z !== known) { document.cookie = `tz=${encodeURIComponent(z)}; path=/; max-age=31536000; samesite=lax`; router.refresh(); } }, [known, router]);
  return null;
}
export function Countdown({ until }: { until: string }) {
  const [left, setLeft] = useState<number | null>(null), router = useRouter();
  useEffect(() => { const t = () => setLeft(Math.max(0, Math.ceil((+new Date(until) - Date.now()) / 1000))); t(); const i = setInterval(t, 1000); return () => clearInterval(i); }, [until]);
  useEffect(() => { if (left === 0) router.refresh(); }, [left, router]);
  return <b style={{ color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>{left === null ? "…" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</b>;
}
/** Sends the filter form as soon as a filter changes. */
export function AutoSubmit({ children, className }: { children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const go = (form: HTMLFormElement) => { const q = new URLSearchParams([...new FormData(form)].filter(([, v]) => v !== "") as [string, string][]); router.push(`/teachers?${q}`, { scroll: false }); };
  return <form className={className} action="/teachers" onChange={(e) => { if ((e.target as unknown as HTMLInputElement).type !== "search") go(e.currentTarget); }} onSubmit={(e) => { e.preventDefault(); go(e.currentTarget); }}>{children}</form>;
}
export function ZonePicker({ value, name = "timezone" }: { value: string; name?: string }) {
  const [zones, setZones] = useState([value]);
  useEffect(() => setZones([...new Set([value, ...Intl.supportedValuesOf("timeZone")])]), [value]);
  return <select name={name} defaultValue={value}>{zones.map((z) => <option key={z}>{z}</option>)}</select>;
}

export const PrintButton = () => <button className="blue" onClick={() => window.print()}>Print or save as PDF</button>;
