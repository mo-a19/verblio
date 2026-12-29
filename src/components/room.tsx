"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
type RoomState = { role: "student" | "teacher"; status: string; admitted: boolean; otherHere: boolean; startedAt: string | null; endsAt: string; open: boolean };
type Video = { kind: "daily"; url: string } | { kind: "test" };
export function Room({ id, other, minutes, children }: { id: string; other: string; minutes: number; children: React.ReactNode }) {
  const [s, setS] = useState<RoomState | null>(null), [video, setVideo] = useState<Video | null>(null), [error, setError] = useState(""), [clock, setClock] = useState(""), [mic, setMic] = useState(true), [cam, setCam] = useState(true), [media, setMedia] = useState<MediaStream | null>(null), [mediaError, setMediaError] = useState("");
  const el = useRef<HTMLVideoElement>(null), router = useRouter();
  const send = useCallback(async (action: string) => {
    try {
      const r = await fetch(`/api/v1/lessons/${id}/room`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }), j = await r.json();
      if (!r.ok) { setError(j.error.message); return null; }
      setError(""); setS(j.state); if (j.video) setVideo(j.video); return j;
    } catch { setError("Connection lost. Trying again…"); return null; }
  }, [id]);
  useEffect(() => { send("enter"); const i = setInterval(() => send("beat"), 8000); return () => clearInterval(i); }, [send]);
  const inside = s && (s.role === "teacher" || s.admitted), done = s?.status === "COMPLETED";
  useEffect(() => { if (inside && !video && !done) send("enter"); }, [inside, video, done, send]);
  useEffect(() => { if (done) { media?.getTracks().forEach((t) => t.stop()); router.push(`/lessons/${id}`); router.refresh(); } }, [done, id, media, router]);
  const test = video?.kind === "test";
  useEffect(() => {
    if (!test) return; let stream: MediaStream | undefined, gone = false;
    if (!navigator.mediaDevices) { setMediaError("This browser can't use a camera here."); return; }
    navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((m) => { if (gone) return m.getTracks().forEach((t) => t.stop()); stream = m; setMedia(m); }).catch(() => setMediaError("Camera or microphone is blocked or missing. You can still use this test room."));
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [test]);
  useEffect(() => { if (el.current) el.current.srcObject = media; media?.getAudioTracks().forEach((t) => (t.enabled = mic)); media?.getVideoTracks().forEach((t) => (t.enabled = cam)); }, [media, mic, cam]);
  useEffect(() => { const t = () => { if (!s?.startedAt) return setClock("Not started"); const x = Math.max(0, Math.floor((Date.now() - +new Date(s.startedAt)) / 1000)); setClock(`${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")} of ${minutes}:00`); }; t(); const i = setInterval(t, 1000); return () => clearInterval(i); }, [s?.startedAt, minutes]);
  return <><div className="stage"><div className="main">
    {!s ? <div className="waiting"><h2>{error || "Opening the room…"}</h2></div> : !inside ? <div className="waiting"><h2>You're in the waiting room</h2><p>{s.otherHere ? `${other} is here and will let you in soon.` : `We'll let ${other} know you're here.`}</p></div>
      : video?.kind === "daily" ? <iframe src={video.url} title="Lesson video" allow="camera; microphone; fullscreen; display-capture; autoplay" /> : <><video ref={el} autoPlay playsInline muted style={{ display: media && cam ? "block" : "none" }} />{!(media && cam) && <div className="waiting"><h2>{media ? "Your camera is off" : "Test room"}</h2><p>{mediaError}</p></div>}</>}
    <div className="live" role="timer">{clock}</div></div>
    <div className="board st"><p><span className={`pill ${s?.otherHere ? "good" : "wait"}`}>{other} {s?.otherHere ? "is here" : "isn't here yet"}</span></p>{test && <p className="note sm">Test mode: you see only your own camera. Real two-way video starts when a Daily account is connected.</p>}{children}</div></div>
    {error && s && <p className="err" role="alert" style={{ marginTop: 16 }}>{error}</p>}
    <div className="row ctl">{inside && test && <><button aria-pressed={mic} onClick={() => setMic(!mic)}>{mic ? "Mute" : "Unmute"}</button><button aria-pressed={cam} onClick={() => setCam(!cam)}>{cam ? "Stop camera" : "Start camera"}</button></>}
      {s?.role === "teacher" && !s.admitted && <button style={{ background: "var(--lemon)", color: "var(--ink)" }} disabled={!s.otherHere} onClick={() => send("admit")}>{s.otherHere ? `Let ${other} in` : "Waiting for your student"}</button>}
      {s?.role === "teacher" && s.status === "IN_PROGRESS" && <button onClick={() => { if (confirm("End the lesson for both of you?")) send("end"); }}>End lesson</button>}
      <button className="end" onClick={() => { media?.getTracks().forEach((t) => t.stop()); router.push(`/lessons/${id}`); }}>Leave</button></div></>;
}
