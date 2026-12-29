import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { languageName } from "@/lib/languages";
import { money } from "@/lib/money";
import { isMinor } from "@/lib/age";
import { getUser, viewerZone } from "@/lib/session";
import { getSettings } from "@/modules/settings";
import { videoEmbed } from "@/modules/teachers";
import { holdAction, toggleFavourite } from "@/app/actions/student";
import { openChatAction } from "@/app/actions/community";
import { LIVE } from "@/modules/courses";
import { CourseCard } from "@/components/course-card";
import { Form } from "@/components/form";
import { BookingPanel } from "@/components/booking-panel";
import { Face, Stars } from "@/components/ui";
type P = { params: Promise<{ slug: string }> };
const find = (slug: string) => db.teacherProfile.findFirst({ where: { slug, status: "APPROVED", user: { suspended: false } }, include: { user: { select: { name: true, id: true } }, languages: true, offers: { where: { active: true }, orderBy: [{ type: "asc" }, { durationMinutes: "asc" }] }, credentials: { where: { checked: true } }, reviews: { where: { hidden: false }, orderBy: { createdAt: "desc" }, take: 10, include: { student: { select: { name: true, birthDate: true } } } } } });
export async function generateMetadata({ params }: P): Promise<Metadata> { const t = await find((await params).slug); return t ? { title: `${t.user.name}, ${t.languages.filter((l) => l.relation === "TEACHES").map((l) => languageName(l.code)).join(" and ")} teacher`, description: t.headline } : {}; }
export default async function Profile({ params }: P) {
  const t = await find((await params).slug); if (!t) notFound();
  const [u, zone, s] = await Promise.all([getUser(), viewerZone(), getSettings()]);
  const saved = u ? Boolean(await db.favourite.findUnique({ where: { userId_teacherId: { userId: u.id, teacherId: t.id } } })) : false;
  const courses = await db.course.findMany({ where: { ...LIVE, teacherId: t.id }, include: { teacher: { include: { user: { select: { name: true } } } }, _count: { select: { lessons: true } } }, orderBy: { publishedAt: "desc" }, take: 4 });
  const by = (r: string) => t.languages.filter((l) => l.relation === r).map((l) => languageName(l.code)), video = videoEmbed(t.videoUrl);
  return <section className="band"><div className="in prof"><div className="st" style={{ gap: 30 }}>
    <div className="vid">{video ? <iframe src={video} title={`${t.user.name}'s introduction`} allow="fullscreen" loading="lazy" /> : <Face name={t.user.name} art={t.art} photoId={t.photoId} />}</div>
    <div className="st"><div className="row sb"><h1>{t.user.name}</h1><div className="row"><form action={toggleFavourite.bind(null, t.id)}><button aria-pressed={saved}>{saved ? "Saved" : "Save"}</button></form>{u?.role === "STUDENT" && <Form className="" action={openChatAction.bind(null, t.id)} submit="Message" tone="" />}</div></div><p style={{ fontSize: 19 }}>{t.headline}</p><p>From {t.country}. <Stars avg={t.ratingAvg} count={t.ratingCount} /></p><div className="stats"><div><b className="num">{t.lessonsCompleted}</b>lessons taught</div><div><b className="num">{t.yearsExperience} years</b>teaching</div></div>{t.checkedAt && <p><span className="pill good">Interviewed and background checked</span></p>}</div>
    <div className="st"><h2>About me</h2><p style={{ whiteSpace: "pre-line" }}>{t.bio}</p><div className="tags">{by("TEACHES").map((l) => <span key={l}>Teaches {l}</span>)}{by("NATIVE").map((l) => <span key={l}>Native {l} speaker</span>)}{by("SPEAKS").map((l) => <span key={l}>Speaks {l}</span>)}{t.specialties.map((x) => <span key={x}>{x}</span>)}</div></div>
    {t.methodology && <div className="st"><h2>What a lesson is like</h2><p style={{ whiteSpace: "pre-line" }}>{t.methodology}</p></div>}
    {t.credentials.length > 0 && <div className="st"><h2>Checked qualifications</h2><div className="lines">{t.credentials.map((c) => <div key={c.id}><span><b>{c.title}</b><br /><span className="mut sm">{c.issuer}, {c.year}</span></span><span className="b" style={{ color: "var(--ok)" }}>✓ Checked</span></div>)}</div></div>}
    {courses.length > 0 && <div className="st"><h2>Courses</h2><div className="grid2">{courses.map((c) => <CourseCard key={c.id} c={c} />)}</div></div>}
    <div className="st"><h2>Reviews</h2>{t.reviews.map((r) => <div key={r.id}><p className="b"><span aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}</span> {isMinor(r.student) ? "Young student" : r.student.name.split(" ")[0]}</p><p>{r.body}</p></div>)}{!t.reviews.length && <p className="mut">No reviews yet. Only students who finish a lesson can write one.</p>}</div></div>
    <aside className="panel st"><h2>Book a lesson</h2>{u && u.role !== "STUDENT" ? <p className="note">Only student accounts can book lessons.</p> : t.offers.length ? <BookingPanel teacherId={t.id} zone={zone} button="Continue" action={holdAction.bind(null, t.slug)} offers={t.offers.map((o) => ({ id: o.id, label: `${o.durationMinutes}-minute ${o.type === "TRIAL" ? "trial" : "lesson"}, ${money(o.priceMinor, o.currency)}` }))} note={`Free to cancel up to ${s.cancelHours} hours before.${t.autoAccept ? "" : " This teacher confirms each request personally."}`} /> : <p>This teacher isn't taking bookings right now.</p>}</aside>
  </div></section>;
}
