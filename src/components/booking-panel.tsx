"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
type Offer = { id: string; label: string };
const DAY = 864e5;
const key = (d: Date, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const show = (d: Date, zone: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, ...o }).format(d);
export function BookingPanel({ teacherId, offers, zone, action, button, ignore, note }: { teacherId: string; offers: Offer[]; zone: string; action: (offerId: string, at: string, idempotencyKey: string) => Promise<{ error?: string }>; button: string; ignore?: string; note?: string }) {
  const [offer, setOffer] = useState(offers[0]?.id), [week, setWeek] = useState(0), [slots, setSlots] = useState<Date[] | null>(null), [day, setDay] = useState(""), [time, setTime] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [tick, setTick] = useState(0);
  const router = useRouter();
  const start = useMemo(() => Date.now() + week * 7 * DAY, [week]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(start + i * DAY)), [start]);
  useEffect(() => {
    const c = new AbortController(); setSlots(null); setTime(""); setError("");
    fetch(`/api/v1/teachers/${teacherId}/slots?offer=${offer}&from=${start}${ignore ? `&ignore=${ignore}` : ""}`, { signal: c.signal }).then(async (r) => {
      if (!r.ok) throw new Error();
      const list = ((await r.json()).slots as string[]).map((s) => new Date(s)); setSlots(list);
      const open = new Set(list.map((s) => key(s, zone)));
      setDay((d) => (open.has(d) ? d : (list[0] ? key(list[0], zone) : key(new Date(start), zone))));
    }).catch((e) => { if (e.name !== "AbortError") { setSlots([]); setError("We couldn't load free times. Please try again."); } });
    return () => c.abort();
  }, [teacherId, offer, start, zone, ignore, tick]);
  const today = slots?.filter((s) => key(s, zone) === day) ?? [];
  const pick = slots?.find((s) => s.toISOString() === time);
  return <div className="st">
    {offers.length > 1 && <label>Lesson type<select value={offer} onChange={(e) => setOffer(e.target.value)}>{offers.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>}
    <div className="row sb"><div><p className="b">{show(days[0], zone, { month: "long", year: "numeric" })}</p><p className="sm mut">Times shown for {zone.split("/").pop()!.replaceAll("_", " ")}</p></div>
      <div className="row" style={{ gap: 6 }}><button type="button" disabled={!week} onClick={() => setWeek(week - 1)} aria-label="Earlier week">←</button><button type="button" disabled={week > 11} onClick={() => setWeek(week + 1)} aria-label="Later week">→</button></div></div>
    <div className="days">{days.map((d) => { const k = key(d, zone), open = slots?.some((s) => key(s, zone) === k); return <button type="button" key={k} disabled={!open} aria-pressed={day === k} aria-label={show(d, zone, { weekday: "long", day: "numeric", month: "long" })} onClick={() => { setDay(k); setTime(""); }}>{show(d, zone, { weekday: "short" })}<b>{show(d, zone, { day: "numeric" })}</b></button>; })}</div>
    <div aria-live="polite">{slots === null ? <p className="mut">Loading free times…</p> : today.length ? <div className="times">{today.map((s) => <button type="button" key={+s} aria-pressed={time === s.toISOString()} onClick={() => { setTime(s.toISOString()); setError(""); }}>{show(s, zone, { hour: "2-digit", minute: "2-digit" })}</button>)}</div> : <p className="mut">No free times this week. Try a later one.</p>}</div>
    {error && <p className="err" role="alert">{error}</p>}
    <button type="button" className="go" disabled={!pick || busy} onClick={async () => { setBusy(true); const r = await action(offer, time, crypto.randomUUID()); if (r?.error) { setError(r.error); setBusy(false); router.refresh(); if (/taken/.test(r.error)) setTimeout(() => setTick((t) => t + 1), 1800); } }}>{busy ? "Working…" : pick ? `${button}, ${show(pick, zone, { weekday: "short" })} at ${show(pick, zone, { hour: "2-digit", minute: "2-digit" })}` : "Choose a time"}</button>
    {note && <p className="sm mut">{note}</p>}
  </div>;
}
