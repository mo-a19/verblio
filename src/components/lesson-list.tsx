import Link from "next/link";
import { when } from "@/lib/time";
import { Face, Status } from "./ui";
import type { Booking, TeacherProfile, User } from "@/generated/prisma/client";
export type Row = Booking & { student: User; teacher: TeacherProfile & { user: User } };
export function LessonList({ list, zone, as, empty }: { list: Row[]; zone: string; as: "student" | "teacher"; empty: string }) {
  if (!list.length) return <p className="mut">{empty}</p>;
  return <div className="lines">{list.map((b) => { const n = as === "student" ? b.teacher.user.name : b.student.name; return <div key={b.id} className="row"><div className="av"><Face name={n} art={as === "student" ? b.teacher.art : null} photoId={as === "student" ? b.teacher.photoId : null} /><div><b>{n}</b>{b.type === "TRIAL" && " (trial)"}<br /><span className="mut">{when(b.startsAt, zone)}</span></div></div><div className="row"><Status s={b.status} /><Link className="btn" href={b.status === "HELD" ? `/book/${b.id}` : `/lessons/${b.id}`}>{b.status === "HELD" ? "Finish booking" : "Details"}</Link></div></div>; })}</div>;
}
