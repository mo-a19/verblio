import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { languageName } from "@/lib/languages";
import { money } from "@/lib/money";
export const metadata: Metadata = { title: "Compare teachers" };
export default async function Compare({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  const ids = [(await searchParams).ids ?? []].flat();
  const list = await db.teacherProfile.findMany({ where: { id: { in: ids.slice(0, 3) }, status: "APPROVED" }, include: { user: true, languages: true, offers: { where: { active: true, type: "TRIAL" } }, credentials: { where: { checked: true } } } });
  const rows: [string, (t: (typeof list)[number]) => React.ReactNode][] = [["Teaches", (t) => t.languages.filter((l) => l.relation === "TEACHES").map((l) => languageName(l.code)).join(", ")], ["Per hour", (t) => (t.hourlyMinor != null ? money(t.hourlyMinor, t.hourlyCurrency!) : "Not offered")], ["Trial", (t) => (t.offers[0] ? money(t.offers[0].priceMinor, t.offers[0].currency) : "Not offered")], ["Rating", (t) => (t.ratingCount ? `★ ${t.ratingAvg.toFixed(1)} (${t.ratingCount})` : "New")], ["Experience", (t) => `${t.yearsExperience} years`], ["Lessons", (t) => t.lessonsCompleted], ["Good at", (t) => t.specialties.join(", ")], ["Qualifications", (t) => t.credentials.map((c) => c.title).join(", ") || "None checked yet"], ["", (t) => <Link className="btn go" href={`/teachers/${t.slug}`}>View</Link>]];
  return <section className="band"><div className="in st"><h1>Compare teachers</h1>{ids.length > 3 && <p className="note">You ticked more than three, so we're showing the first three.</p>}
    {list.length < 2 ? <div className="st"><p>Tick two or three teachers in the list first.</p><div><Link className="btn blue" href="/teachers">Back to teachers</Link></div></div> : <div className="scroll"><table><thead><tr><th scope="col"><span className="skip">Detail</span></th>{list.map((t) => <th scope="col" key={t.id}><h3>{t.user.name}</h3></th>)}</tr></thead><tbody>{rows.map(([h, f]) => <tr key={h}><th scope="row">{h}</th>{list.map((t) => <td key={t.id}>{f(t)}</td>)}</tr>)}</tbody></table></div>}</div></section>;
}
