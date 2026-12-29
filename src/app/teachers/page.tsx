import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { LANGUAGES, SPECIALTIES, languageName } from "@/lib/languages";
import { money, toMinor } from "@/lib/money";
import { getUser, viewerZone } from "@/lib/session";
import { PAGE, searchTeachers } from "@/modules/teachers";
import { TeacherRow } from "@/components/teacher-card";
import { AutoSubmit } from "@/components/client-bits";
export const metadata: Metadata = { title: "Find a teacher" };
const Pick = ({ name, label, value, any, options }: { name: string; label: string; value?: string; any: string; options: (readonly [string, string])[] }) => <label>{label}<select name={name} defaultValue={value ?? ""} key={value}><option value="">{any}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
export default async function Teachers({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams, p = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, (Array.isArray(v) ? v[0] : v)?.slice(0, 80)])) as Record<string, string | undefined>;
  const [u, zone, main, countries] = await Promise.all([getUser(), viewerZone(), db.currency.findFirst({ where: { isMain: true } }), db.teacherProfile.findMany({ where: { status: "APPROVED", country: { not: "" } }, distinct: ["country"], select: { country: true }, orderBy: { country: "asc" } })]);
  const cur = main?.code ?? "USD", n = (v?: string) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
  const max = n(p.max), langs = LANGUAGES.map((l) => [l.code, l.name] as const);
  const r = await searchTeachers({ q: p.q, lang: p.lang, native: p.native, country: p.country, max: max && toMinor(max, cur), rating: n(p.rating), years: n(p.years), specialty: p.specialty, type: p.type, time: p.time, qualified: p.qualified === "1", sort: p.sort, page: Math.floor(n(p.page) ?? 1) }, zone, cur);
  const fav = new Set(u ? (await db.favourite.findMany({ where: { userId: u.id } })).map((f) => f.teacherId) : []);
  const pages = Math.ceil(r.total / PAGE), link = (page: number) => `/teachers?${new URLSearchParams(Object.entries({ ...p, page: String(page) }).filter((e): e is [string, string] => Boolean(e[1])))}`;
  const more = [p.country, p.native, p.years, p.rating, p.type, p.qualified].filter(Boolean).length;
  return <section className="band"><div className="in st" style={{ gap: 22 }}><h1>{p.lang ? `${languageName(p.lang)} teachers` : "Find your teacher"}</h1>
    <AutoSubmit className="st"><div className="filters">
      <Pick name="lang" label="Language" value={p.lang} any="All languages" options={langs} />
      <Pick name="max" label="Price per hour" value={p.max} any="Any price" options={[10, 15, 20, 30, 50].map((x) => [String(x), `Up to ${money(toMinor(x, cur), cur)}`])} />
      <Pick name="time" label="Time of day" value={p.time} any="Any time" options={[["morning", "Mornings"], ["afternoon", "Afternoons"], ["evening", "Evenings"], ["weekend", "Weekends"]]} />
      <Pick name="sort" label="Sort by" value={p.sort} any="Highest rated" options={[["price", "Lowest price"], ["popular", "Most lessons"], ["soonest", "Free soonest"]]} /></div>
      <details open={more > 0}><summary className="b" style={{ cursor: "pointer", padding: "10px 0" }}>More filters{more ? ` (${more})` : ""}</summary><div className="filters" style={{ paddingTop: 8 }}>
        <Pick name="specialty" label="Specialty" value={p.specialty} any="Any specialty" options={SPECIALTIES.map((s) => [s, s])} />
        <Pick name="country" label="Country" value={p.country} any="Any country" options={countries.filter((c) => c.country).map((c) => [c.country, c.country])} />
        <Pick name="native" label="Native language" value={p.native} any="Any" options={langs} />
        <Pick name="years" label="Experience" value={p.years} any="Any" options={[["3", "3 years or more"], ["5", "5 years or more"], ["10", "10 years or more"]]} />
        <Pick name="rating" label="Rating" value={p.rating} any="Any" options={[["4", "4.0 or higher"], ["4.5", "4.5 or higher"], ["4.8", "4.8 or higher"]]} />
        <Pick name="type" label="Lesson type" value={p.type} any="Any" options={[["trial", "Offers a trial"]]} />
        <Pick name="qualified" label="Qualifications" value={p.qualified} any="Any" options={[["1", "Checked by us"]]} />
        <label>Name or keyword<input name="q" type="search" defaultValue={p.q} placeholder="Press Enter to search" /></label></div></details></AutoSubmit>
    <div><p className="mut" role="status" style={{ paddingBottom: 12 }}>{r.total} {r.total === 1 ? "teacher" : "teachers"}</p>
      {r.list.map((t) => <TeacherRow key={t.id} t={t} zone={zone} fav={fav.has(t.id)} />)}
      {!r.list.length && <div className="st" style={{ padding: "44px 0", justifyItems: "start" }}><h2>No match yet</h2><p>We don't have a teacher for that combination. Try another price, time or specialty.</p><Link className="btn blue" href="/teachers">Clear filters</Link></div>}</div>
    {r.list.length > 1 && <form id="compare" action="/teachers/compare" className="row"><button>Compare the teachers I ticked</button><span className="mut sm">Choose two or three</span></form>}
    {pages > 1 && <nav className="row" aria-label="Pages">{r.page > 1 && <Link className="btn" href={link(r.page - 1)}>Previous</Link>}<span>Page {r.page} of {pages}</span>{r.page < pages && <Link className="btn" href={link(r.page + 1)}>Next</Link>}</nav>}
  </div></section>;
}
