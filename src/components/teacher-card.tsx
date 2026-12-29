import Link from "next/link";
import { money } from "@/lib/money";
import { languageName } from "@/lib/languages";
import { at } from "@/lib/time";
import { toggleFavourite } from "@/app/actions/student";
import { Face, Stars } from "./ui";
import type { TeacherCardData } from "@/modules/teachers";
export function Heart({ id, on, name }: { id: string; on: boolean; name: string }) {
  return <form action={toggleFavourite.bind(null, id)}><button className="heart" aria-pressed={on} aria-label={`Save ${name}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S3 14.5 3 8.500A4.700 4.700 0 0 1 12 6.700a4.700 4.700 0 0 1 9 1.800C21 14.500 12 20 12 20z" /></svg></button></form>;
}
const teaches = (t: TeacherCardData) => t.languages.filter((l) => l.relation === "TEACHES").map((l) => languageName(l.code)).join(", ");
const free = (d: Date | null, zone: string) => (d ? `Free ${at(d, zone).toFormat("ccc d LLL, HH:mm")}` : "No free times in the next two weeks");
export function TeacherTile({ t, zone, fav }: { t: TeacherCardData; zone: string; fav: boolean }) {
  return <article className="tc"><div className="pic"><Face name={t.user.name} art={t.art} photoId={t.photoId} /><Heart id={t.id} on={fav} name={t.user.name} /></div>
    <div className="row sb"><h3>{t.user.name}</h3>{t.hourlyMinor != null && <span className="num">{money(t.hourlyMinor, t.hourlyCurrency!)}<span className="mut sm">/hour</span></span>}</div>
    <p className="sm">{teaches(t)}, from {t.country} &nbsp;<Stars avg={t.ratingAvg} count={t.ratingCount} /></p><p>{t.headline}</p>
    <Link className="btn" href={`/teachers/${t.slug}`}>{t.next ? `See times from ${at(t.next, zone).toFormat("ccc HH:mm")}` : "View profile"}</Link></article>;
}
export function TeacherRow({ t, zone, fav }: { t: TeacherCardData; zone: string; fav: boolean }) {
  const trial = t.offers.find((o) => o.type === "TRIAL");
  return <article className="res"><div className="pic"><Face name={t.user.name} art={t.art} photoId={t.photoId} /><Heart id={t.id} on={fav} name={t.user.name} /></div>
    <div className="st" style={{ gap: 9 }}><h3 style={{ fontSize: 24 }}><Link href={`/teachers/${t.slug}`} style={{ color: "inherit", textDecoration: "none" }}>{t.user.name}</Link></h3><p className="sm">{teaches(t)}, from {t.country}</p><p><Stars avg={t.ratingAvg} count={t.ratingCount} /> <span className="mut">{t.lessonsCompleted} lessons</span></p><p className="bio">{t.headline}</p><div className="tags">{t.specialties.map((s) => <span key={s}>{s}</span>)}</div></div>
    <div className="st buy" style={{ gap: 9 }}><div className="row sb">{t.hourlyMinor != null && <span className="num">{money(t.hourlyMinor, t.hourlyCurrency!)}<span className="mut sm">/hour</span></span>}{trial && <span className="sm mut">Trial {money(trial.priceMinor, trial.currency)}</span>}</div>
      <p className="sm b" style={{ color: t.next ? "var(--ok)" : "var(--grey)" }}>{free(t.next, zone)}</p><Link className="btn go" href={`/teachers/${t.slug}`}>{trial ? "Book a trial" : "See free times"}</Link>
      <label className="ck"><input type="checkbox" name="ids" value={t.id} form="compare" />Compare</label></div></article>;
}
