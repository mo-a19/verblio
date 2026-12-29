import type { Metadata } from "next";
import Link from "next/link";
import { byToken } from "@/modules/children";
import { watchLesson } from "@/modules/lessons";
export const metadata: Metadata = { title: "Watch lesson", robots: { index: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params, g = await byToken(token), v = g?.status === "ACTIVE" ? await watchLesson(id, g.userId) : null;
  return <section className="band room"><div className="in st"><h1 className="skip">Watch lesson</h1><div className="main">{v?.kind === "daily" ? <iframe src={v.url} title="Lesson video" allow="camera; microphone; fullscreen; autoplay" /> : <div className="waiting"><h2>{v ? "Test room" : "The lesson isn't running"}</h2><p>{v ? "Real video starts when a Daily account is connected. You would see the lesson here." : "You can watch once the teacher has let your child in."}</p></div>}</div><div><Link className="btn" href={g ? `/parent/${token}` : "/parent"}>Back to parent page</Link></div></div></section>;
}
