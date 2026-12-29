import Link from "next/link";
import { db } from "@/lib/db";
import { LANGUAGES, languageName } from "@/lib/languages";
import { money } from "@/lib/money";
import { viewerZone } from "@/lib/session";
import { Face, Stars } from "@/components/ui";
import { getSettings } from "@/modules/settings";
import { CourseCard } from "@/components/course-card";
import { LIVE } from "@/modules/courses";
import { searchTeachers, type TeacherCardData } from "@/modules/teachers";
const taughtBy = (t: TeacherCardData) => t.languages.filter((l) => l.relation === "TEACHES").map((l) => languageName(l.code)).join(", ");
// Stock photos (Unsplash). Replace them with photos of real students before launch.
const stock = (id: string, size: string) => `https://images.unsplash.com/photo-${id}?${size}&q=80&auto=format`;
const HERO = stock("1758612214848-04e700d192ce", "w=1400&h=1200&fit=crop&crop=focalpoint&fp-x=.65&fp-y=.45&fp-z=1.1");
// Only the invented sample teachers get a stock face, and their cards say "Sample". Real teachers show their own photo or initials.
const SAMPLE_FACES: Record<string, string> = {
  "luci-a-moreno-1": "1758600433733-4d6c3302f139", "kenji-sato-2": "1752993148606-8f29644e8de6", "amina-haddad-3": "1654729504239-8c2abeb26d96",
  "claude-mercier-4": "1758598497528-d8d9b3f22894", "diego-ramos-5": "1603559822934-c01e9aa89708", "seo-yeon-park-6": "1758691737605-69a0e78bd193",
};
const isSample = (t: TeacherCardData) => t.bio.includes("sample profile");
const Arrow = () => <span aria-hidden="true">→</span>;
export default async function Home() {
  const [s, zone, main] = await Promise.all([getSettings(), viewerZone(), db.currency.findFirst({ where: { isMain: true } })]);
  const cur = main?.code ?? "USD";
  const [courses, { list }, taught] = await Promise.all([
    db.course.findMany({ where: LIVE, include: { teacher: { include: { user: { select: { name: true } } } }, _count: { select: { lessons: true } } }, orderBy: { publishedAt: "desc" }, take: 3 }),
    searchTeachers({}, zone, cur), db.teacherLanguage.groupBy({ by: ["code"], where: { relation: "TEACHES", teacher: { status: "APPROVED" } }, _count: true }),
  ]);
  const count = (code: string) => taught.find((t) => t.code === code)?._count ?? 0;
  const langs = LANGUAGES.filter((l) => count(l.code)).sort((a, b) => count(b.code) - count(a.code));
  // Each badge states something the site really enforces. Do not add seals or ratings we have not earned.
  const badges = [
    ["M24 15a5 5 0 1 0 0 10 5 5 0 0 0 0-10M15 35c1-5 4.500-7 9-7s8 2 9 7", "Interviewed teachers", "Every one, before approval"],
    ["m16 24 6 6 11-12", "Background checked", "Before they can teach"],
    ["M24 33c-6-4-9-7-9-11a4.700 4.700 0 0 1 9-2 4.700 4.700 0 0 1 9 2c0 4-3 7-9 11Z", "Parent approved", "For students under 18"],
    ["M24 14a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19M24 18v6l4 3", "Free cancellation", `Up to ${s.cancelHours} hours before`],
  ];
  return <div className="home">
    <section className="h-top">
      <div className="h-words"><h1>Speak a new language.</h1><p>Live 1-on-1 lessons with real teachers.</p>
        <form action="/teachers" className="h-ask"><select name="lang" defaultValue="" aria-label="Language you want to learn"><option value="">Select language</option>{langs.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
          <button className="blue">Find a teacher <Arrow /></button></form></div>
      <div className="h-photo"><div className="h-frame"><img src={HERO} alt="A student in headphones taking a lesson on a laptop" fetchPriority="high" /></div></div></section>
    <section className="h-trust" aria-label="Why you can trust us"><ul className="h-in">{badges.map(([icon, title, text]) => <li key={title}><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 41 9v13c0 11-7 18.500-17 23C14 40.500 7 33 7 22V9Z" /><path d={icon} /></svg><div><b>{title}</b><span>{text}</span></div></li>)}</ul></section>
    {langs.length > 0 && <section className="h-sec"><div className="h-in"><div className="h-head"><div><h2>Popular languages</h2><p>Choose a language to see who teaches it.</p></div><Link href="/languages">View all <Arrow /></Link></div>
      <ul className="h-langs">{langs.slice(0, 5).map((l) => <li key={l.code}><Link href={`/teachers?lang=${l.code}`}><b>{l.name}</b><span>{count(l.code)} {count(l.code) === 1 ? "teacher" : "teachers"}</span><i><Arrow /></i></Link></li>)}</ul></div></section>}
    {list.length > 0 && <section className="h-sec h-white"><div className="h-in"><div className="h-head"><div><h2>Meet our instructors</h2><p>Every teacher is interviewed and background checked before they can teach.</p></div><Link href="/teachers">View all <Arrow /></Link></div>
      <ul className="h-people">{list.slice(0, 4).map((t) => {
        const face = !t.photoId && isSample(t) && SAMPLE_FACES[t.slug], price = t.offers.find((o) => o.type === "REGULAR" && o.currency === cur);
        return <li key={t.id}><Link href={`/teachers/${t.slug}`}><div className="h-face">{face ? <img src={stock(face, "w=600&h=520&fit=crop&crop=faces")} alt="" loading="lazy" /> : <Face name={t.user.name} photoId={t.photoId} />}{isSample(t) && <span className="pill">Sample</span>}</div>
          <div className="h-who"><h3>{t.user.name}</h3><p>{taughtBy(t)}</p><p><Stars avg={t.ratingAvg} count={t.ratingCount} /></p>{price && <p className="h-price"><b>{money(price.priceMinor, cur)}</b> / {price.durationMinutes} min</p>}</div></Link></li>;
      })}</ul></div></section>}
    {courses.length > 0 && <section className="h-sec"><div className="h-in"><div className="h-head"><div><h2>Learn at your own pace</h2><p>Short courses with quizzes and a certificate.</p></div><Link href="/courses">View all <Arrow /></Link></div><div className="cards">{courses.map((c) => <CourseCard key={c.id} c={c} />)}</div></div></section>}
    <section className={`h-sec${courses.length ? " h-white" : ""}`}><div className="h-in">
      <div className="h-how"><div className="h-head"><div><h2>How {s.brandName} works</h2><p>Three steps to your first lesson.</p></div><Link className="btn" href="/register">Start learning <Arrow /></Link></div>
        <ol><li><h3>Discover</h3><p>Find a teacher by language, price and free time.</p></li><li><h3>Book</h3><p>Pick a time, shown in your own time zone.</p></li><li><h3>Learn</h3><p>Meet on live video in your browser.</p></li></ol></div>
      <div className="h-pair">
        <div><h2>Teach the language you know best</h2><p>You choose the price and the hours.</p><Link className="btn go" href="/register/teacher">Apply to teach <Arrow /></Link></div>
        <div><h2>Learning for under-18s</h2><p>A parent agrees before the account opens, and can watch or cancel any lesson.</p><Link className="btn" href="/parent">Info for parents <Arrow /></Link></div></div></div></section>
  </div>;
}
