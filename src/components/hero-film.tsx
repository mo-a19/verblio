"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/ui";
/** The brand film "The Hello That Changed Everything". DRAFT: silent, cut from free Mixkit clips. The words sit on top of the video, timed in seconds. */
const WORDS: [number, number, string][] = [
  [0.2, 1.9, "“So, tell me about yourself.”"], [2.2, 4.2, "“I… have… um…”"], [4.5, 5.7, "“Take your time.”"], [6, 7.4, "“I… sorry.”"], [7.6, 8.9, "There had to be a way."],
  [13.7, 16, "“Let's say it together.”"], [16.3, 17.7, "A few lessons later…"], [18, 19.9, "“I'm ready.”"],
];
const SEARCH = 8.95, END = 20.1, SEEN = "verblio-film-seen", QUERY = "how to speak English in an interview";
/** The search and the booking, drawn here so they stay sharp. It shows no real search engine. */
function Search({ t, brand }: { t: number; brand: string }) {
  const typed = QUERY.slice(0, Math.max(0, Math.round(((t - 9.2) / 1.6) * QUERY.length)));
  return <div className="f-search"><div className="f-q"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M8.500 2a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M13.500 13.500 18 18" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" /></svg><span>{typed}<i /></span></div>
    {t >= 11 && <div className="f-hit"><b><Logo name={brand} /></b><strong>Speak with confidence</strong><p>Live 1-on-1 lessons with a real tutor.</p><span className={t >= 12.3 ? "f-cta done" : t >= 12 ? "f-cta press" : "f-cta"}>{t >= 12.3 ? "✓ Lesson booked" : "Book a lesson"}</span></div>}</div>;
}
function Words({ t, tagline, brand }: { t: number; tagline: string; brand: string }) {
  if (t >= END) return <div className="f-end"><b><Logo name={brand} /></b><p>{tagline}</p><Link className="btn go" href="/register">Start your journey</Link></div>;
  if (t >= SEARCH && t < 13.45) return <Search t={t} brand={brand} />;
  const line = WORDS.find(([a, b]) => t >= a && t < b);
  return line ? <p className="f-line" key={line[0]}>{line[2]}</p> : null;
}
const shade = (t: number) => `f-words${t >= END ? " f-dark" : t >= SEARCH && t < 13.45 ? " f-plain" : ""}`;
/** Follows the video closely enough for the typing to look smooth. */
function useTime(video: React.RefObject<HTMLVideoElement | null>, on: boolean, set: (t: number) => void) {
  useEffect(() => { if (!on) return; const i = setInterval(() => { if (video.current) set(video.current.currentTime); }, 60); return () => clearInterval(i); }, [video, on, set]);
}
/** Shows the photo straight away. On a first visit the film then plays silently inside the photo frame; afterwards it only plays when asked. */
export function HeroFilm({ children, tagline, brand }: { children: React.ReactNode; tagline: string; brand: string }) {
  const [intro, setIntro] = useState(false), [ready, setReady] = useState(false), [t, setT] = useState(0), [open, setOpen] = useState(false), [wt, setWt] = useState(0), [paused, setPaused] = useState(false);
  const small = useRef<HTMLVideoElement>(null), wide = useRef<HTMLVideoElement>(null), box = useRef<HTMLDialogElement>(null);
  useTime(small, intro, setT); useTime(wide, open, setWt);
  useEffect(() => {
    const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || net?.saveData || /2g|3g/.test(net?.effectiveType ?? "")) return;
    try { if (localStorage.getItem(SEEN)) return; } catch { return; }
    let timer: ReturnType<typeof setTimeout>;
    const go = () => { timer = setTimeout(() => setIntro(true), 1200); };
    if (document.readyState === "complete") go(); else addEventListener("load", go, { once: true });
    return () => { clearTimeout(timer); removeEventListener("load", go); };
  }, []);
  const stop = () => { setIntro(false); setReady(false); setT(0); };
  const started = () => { setReady(true); try { localStorage.setItem(SEEN, "1"); } catch {} };
  const watch = () => { stop(); setWt(0); setPaused(false); setOpen(true); box.current?.showModal(); };
  const toggle = () => { const v = wide.current; if (!v) return; if (v.ended) v.currentTime = 0; if (v.paused) void v.play(); else v.pause(); };
  return <div className="h-photo">
    <div className="h-frame">{children}
      {intro && <video ref={small} className={ready ? "on" : ""} src="/film/hello-crop.mp4" autoPlay muted playsInline preload="auto" aria-hidden="true" tabIndex={-1} onPlaying={started} onEnded={() => setTimeout(stop, 5000)} onError={stop} />}
      {intro && ready && <div className={shade(t)}><Words t={t} tagline={tagline} brand={brand} /></div>}</div>
    {intro && ready ? <button type="button" className="f-btn" onClick={stop}>Skip</button> : <button type="button" className="f-btn" onClick={watch}><svg width="13" height="14" viewBox="0 0 13 14" aria-hidden="true"><path d="M1 1v12l11-6Z" fill="currentColor" /></svg>Watch our story</button>}
    <dialog ref={box} className="f-box" aria-label="Our story: The Hello That Changed Everything" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }}>
      {open && <><div className="f-wide"><video ref={wide} src="/film/hello-wide.mp4" autoPlay muted playsInline onPlay={() => setPaused(false)} onPause={() => setPaused(true)} />
        <div className={shade(wt)}><Words t={wt} tagline={tagline} brand={brand} /></div></div>
        <div className="f-bar"><button type="button" onClick={toggle}>{paused ? "Play" : "Pause"}</button><button type="button" onClick={() => box.current?.close()}>Close</button></div></>}
    </dialog></div>;
}
