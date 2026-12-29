import type { Metadata } from "next";
import { db } from "@/lib/db";
import { LANGUAGES } from "@/lib/languages";
import { LEVEL_NAME, LEVELS, LIVE } from "@/modules/courses";
import { CourseCard } from "@/components/course-card";
import { Empty } from "@/components/ui";
export const metadata: Metadata = { title: "Courses", description: "Language courses you can take at your own pace." };
export default async function Courses({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams, lang = LANGUAGES.find((l) => l.code === q.lang)?.code, level = LEVELS.find((l) => l === q.level);
  const [list, taught] = await Promise.all([db.course.findMany({ where: { ...LIVE, languageCode: lang, level }, include: { teacher: { include: { user: { select: { name: true } } } }, _count: { select: { lessons: true } } }, orderBy: { publishedAt: "desc" }, take: 60 }), db.course.groupBy({ by: ["languageCode"], where: LIVE })]);
  return <section className="band"><div className="in st" style={{ gap: 26 }}><div className="st" style={{ gap: 6 }}><h1>Courses</h1><p className="mut">Learn at your own pace, with quizzes and a certificate.</p></div>
    <form className="row" style={{ alignItems: "end" }}><label>Language<select name="lang" defaultValue={lang ?? ""}><option value="">All languages</option>{LANGUAGES.filter((l) => l.code === lang || taught.some((t) => t.languageCode === l.code)).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label><label>Level<select name="level" defaultValue={level ?? ""}><option value="">All levels</option>{LEVELS.map((l) => <option key={l} value={l}>{l}, {LEVEL_NAME[l]}</option>)}</select></label><button className="blue">Show</button></form>
    {list.length ? <div className="cards">{list.map((c) => <CourseCard key={c.id} c={c} />)}</div> : <Empty title="No courses here yet"><p className="mut">Try another language or level.</p></Empty>}</div></section>;
}