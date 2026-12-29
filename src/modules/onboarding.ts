import { db } from "@/lib/db";
/** What a teacher still has to add before the profile can be reviewed. */
export async function missing(teacherId: string) {
  const t = await db.teacherProfile.findUniqueOrThrow({ where: { id: teacherId }, include: { languages: true, rules: true, exceptions: true, offers: { where: { active: true, type: "REGULAR" } } } });
  return [[t.headline.length >= 10, "a headline"], [t.bio.length >= 50, "an introduction of at least 50 characters"], [t.country, "your country"], [t.languages.some((l) => l.relation === "TEACHES"), "a language you teach"], [t.offers.length, "a price for regular lessons"], [t.rules.length || t.exceptions.some((e) => e.kind === "OPEN"), "your weekly hours"]].filter(([ok]) => !ok).map(([, l]) => l as string);
}
