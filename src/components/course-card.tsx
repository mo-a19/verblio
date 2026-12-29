import Link from "next/link";
import { languageName } from "@/lib/languages";
import { money } from "@/lib/money";
import type { Course } from "@/generated/prisma/client";
export type CourseCardData = Course & { teacher: { user: { name: string } }; _count: { lessons: number } };
export const CourseCard = ({ c }: { c: CourseCardData }) => <Link className="c-card" href={`/courses/${c.slug}`}><span className="c-top" data-l={c.level[0]}><b>{languageName(c.languageCode)}</b><i>{c.level}</i></span><span className="c-body"><b className="c-title">{c.title}</b><span className="mut">{c.teacher.user.name}</span><span className="row sb"><b>{c.priceMinor ? money(c.priceMinor, c.currency) : "Free"}</b><span className="mut sm">{c._count.lessons} {c._count.lessons === 1 ? "lesson" : "lessons"}</span></span></span></Link>;