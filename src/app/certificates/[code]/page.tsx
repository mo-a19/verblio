import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isMinor } from "@/lib/age";
import { languageName } from "@/lib/languages";
import { getUser } from "@/lib/session";
import { at } from "@/lib/time";
import { isAdmin } from "@/modules/bookings";
import { getSettings } from "@/modules/settings";
import { Logo } from "@/components/ui";
import { PrintButton } from "@/components/client-bits";
export const metadata: Metadata = { title: "Certificate", robots: { index: false } };
/** Anyone with the link can check an adult's certificate. A child's certificate opens only for the child and our team. */
export default async function Certificate({ params }: { params: Promise<{ code: string }> }) {
  const [e, s, u] = [await db.enrolment.findUnique({ where: { certificateCode: (await params).code }, include: { user: true, course: { include: { teacher: { include: { user: true } } } } } }), await getSettings(), await getUser()];
  if (!e?.completedAt || ((isMinor(e.user) || e.user.guardianEmail) && !(u && (u.id === e.userId || isAdmin(u))))) notFound();
  return <section className="band"><div className="c-cert"><div className="logo"><Logo name={s.brandName} /></div><p>This certifies that</p><h1>{e.user.name}</h1><p>completed the course</p><h2>{e.course.title}</h2><p>{languageName(e.course.languageCode)}, level {e.course.level}, taught by {e.course.teacher.user.name}</p><p className="mut">{at(e.completedAt, "UTC").toFormat("d LLLL yyyy")}</p><p className="sm mut">Issued by {s.brandName}. This is a certificate of completion, not an official language qualification.<br />Code {e.certificateCode}</p></div><div className="row noprint" style={{ justifyContent: "center", marginTop: 24 }}><PrintButton /></div></section>;
}