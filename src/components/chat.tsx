"use client";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { State } from "@/lib/action";
/** Sends a message, empties the box when it worked, and looks for new messages every few seconds while the page is open. */
export function ChatBox({ action, last }: { action: (s: State, d: FormData) => Promise<State>; last: string }) {
  const [state, send, busy] = useActionState(action, {}), form = useRef<HTMLFormElement>(null), router = useRouter();
  useEffect(() => { if (state.ok) form.current?.reset(); }, [state]);
  useEffect(() => { const i = setInterval(() => { if (!document.hidden) router.refresh(); }, 6000); return () => clearInterval(i); }, [router]);
  useEffect(() => { const box = document.getElementById("chat"); if (box) box.scrollTop = box.scrollHeight; }, [last]);
  return <form ref={form} className="m-send" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); startTransition(() => send(d)); }}>
    <textarea name="body" rows={2} maxLength={2000} required aria-label="Your message" placeholder="Write a message" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) e.currentTarget.form?.requestSubmit(); } }} /><button className="blue" disabled={busy}>{busy ? "Sending…" : "Send"}</button>{state.error && <p className="err" role="alert">{state.error}</p>}</form>;
}