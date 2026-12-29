import { db } from "@/lib/db";
import { at } from "@/lib/time";
import { findSlots } from "./slots";
import { occupying } from "./bookings";
import { SAMPLE_EMAIL } from "./samples";
import type { Prisma } from "@/generated/prisma/client";
export type Filters = { q?: string; lang?: string; native?: string; country?: string; max?: number; rating?: number; years?: number; specialty?: string; type?: string; time?: string; qualified?: boolean; sort?: string; page?: number };
const inTime = (d: Date, zone: string, time: string) => {
  const t = at(d, zone);
  return time === "morning" ? t.hour < 12 : time === "afternoon" ? t.hour >= 12 && t.hour < 17 : time === "evening" ? t.hour >= 17 : time === "weekend" ? t.weekday > 5 : true;
};
export const PAGE = 12;
export async function searchTeachers(f: Filters, zone: string, main: string) {
  const now = new Date(), ahead = new Date(+now + 14 * 864e5), and: Prisma.TeacherProfileWhereInput[] = [];
  if (f.lang) and.push({ languages: { some: { code: f.lang, relation: "TEACHES" } } });
  if (f.native) and.push({ languages: { some: { code: f.native, relation: "NATIVE" } } });
  if (f.country) and.push({ country: f.country });
  if (f.max) and.push({ hourlyMinor: { lte: f.max }, hourlyCurrency: main });
  if (f.rating) and.push({ ratingAvg: { gte: f.rating } });
  if (f.years) and.push({ yearsExperience: { gte: f.years } });
  if (f.specialty) and.push({ specialties: { has: f.specialty } });
  if (f.qualified) and.push({ credentials: { some: { checked: true } } });
  if (f.type === "trial") and.push({ offers: { some: { active: true, type: "TRIAL" } } });
  if (f.q) and.push({ OR: [{ user: { name: { contains: f.q, mode: "insensitive" } } }, { headline: { contains: f.q, mode: "insensitive" } }] });
  const orderBy: Prisma.TeacherProfileOrderByWithRelationInput[] = f.sort === "price" ? [{ hourlyMinor: { sort: "asc", nulls: "last" } }] : f.sort === "popular" ? [{ lessonsCompleted: "desc" }] : [{ ratingAvg: "desc" }, { ratingCount: "desc" }];
  const where: Prisma.TeacherProfileWhereInput = { status: "APPROVED", user: { suspended: false, email: { not: SAMPLE_EMAIL } }, AND: and };
  const include = {
    user: { select: { name: true, timezone: true } }, languages: true, offers: { where: { active: true }, orderBy: { priceMinor: "asc" } }, rules: true,
    exceptions: { where: { endsAt: { gt: now } } }, bookings: { where: { startsAt: { gte: new Date(+now - 864e5), lt: ahead }, ...occupying(now) }, select: { startsAt: true, blockedUntil: true } },
  } satisfies Prisma.TeacherProfileInclude;
  const page = Math.max(1, f.page ?? 1), byTime = Boolean(f.time) || f.sort === "soonest";
  // Free times depend on each teacher's calendar, so filtering by time looks at up to 300 matching teachers.
  const [count, rows] = await Promise.all([db.teacherProfile.count({ where }), db.teacherProfile.findMany({ where, include, orderBy: [...orderBy, { id: "asc" }], skip: byTime ? 0 : (page - 1) * PAGE, take: byTime ? 300 : PAGE })]);
  let list = rows.map((t) => {
    const minutes = Math.min(...t.offers.map((o) => o.durationMinutes));
    const slots = Number.isFinite(minutes) ? findSlots({ rules: t.rules, open: t.exceptions.filter((e) => e.kind === "OPEN"), blocked: t.exceptions.filter((e) => e.kind === "BLOCKED"), busy: t.bookings.map((b) => ({ startsAt: b.startsAt, endsAt: b.blockedUntil })), durationMinutes: minutes, bufferMinutes: t.bufferMinutes, from: now, to: ahead, now, minNoticeHours: t.minNoticeHours, maxAdvanceDays: t.maxAdvanceDays }) : [];
    return { ...t, next: slots.find((s) => !f.time || inTime(s, zone, f.time)) ?? null };
  });
  if (!byTime) return { total: count, page, list };
  if (f.time) list = list.filter((t) => t.next);
  if (f.sort === "soonest") list.sort((a, b) => (a.next ? +a.next : Infinity) - (b.next ? +b.next : Infinity));
  return { total: list.length, page, list: list.slice((page - 1) * PAGE, page * PAGE) };
}
export type TeacherCardData = Awaited<ReturnType<typeof searchTeachers>>["list"][number];
/** Turns a YouTube or Vimeo link into an embed address. Any other site is refused. */
export function videoEmbed(url?: string | null) {
  if (!url) return null;
  try {
    const u = new URL(url), h = u.hostname.replace(/^www\.|^m\./, "");
    const yt = h === "youtu.be" ? u.pathname.slice(1) : h === "youtube.com" ? (u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1]) : null;
    if (yt && /^[\w-]{11}$/.test(yt)) return `https://www.youtube-nocookie.com/embed/${yt}`;
    const v = h === "vimeo.com" ? u.pathname.match(/^\/(\d+)(?:\/(\w+))?$/) : null;
    return v ? `https://player.vimeo.com/video/${v[1]}${v[2] ? `?h=${v[2]}` : ""}` : null;
  } catch { return null; }
}
