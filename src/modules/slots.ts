import { DateTime } from "luxon";
export type Range = { startsAt: Date; endsAt: Date };
export type SlotInput = {
  rules: { weekday: number; startMinute: number; endMinute: number; timezone: string }[];
  open: Range[];
  blocked: Range[];
  /** Existing lessons, already including the teacher's break. */
  busy: Range[];
  /** The student's own lessons and blocked times. */
  studentBusy?: Range[];
  durationMinutes: number; bufferMinutes: number; from: Date; to: Date; now: Date; minNoticeHours: number; maxAdvanceDays: number;
};
const MIN = 60_000, STEP = 30 * MIN;
const minuteOfDay = (day: DateTime, m: number) => (m >= 1440 ? day.plus({ days: 1 }).startOf("day") : day.set({ hour: Math.floor(m / 60), minute: m % 60 }));
/**
 * Works out the start times a student may book. Weekly hours are local wall-clock times, converted date by date,
 * so "Monday 09:00 in London" stays 09:00 when the clocks change. Everything after that is compared in UTC.
 */
export function findSlots(i: SlotInput): Date[] {
  const from = Math.max(+i.from, +i.now + i.minNoticeHours * 60 * MIN), to = Math.min(+i.to, +i.now + i.maxAdvanceDays * 1440 * MIN);
  if (from >= to) return [];
  const windows: [number, number][] = i.open.map((o) => [+o.startsAt, +o.endsAt]);
  for (const r of i.rules) {
    let day = DateTime.fromMillis(from, { zone: r.timezone }).startOf("day").minus({ days: 1 });
    // Looks one lesson past the end, so a lesson that crosses midnight sees the next day's hours too.
    for (; day.toMillis() <= to + i.durationMinutes * MIN; day = day.plus({ days: 1 })) {
      if (day.weekday === r.weekday) windows.push([minuteOfDay(day, r.startMinute).toMillis(), minuteOfDay(day, r.endMinute).toMillis()]);
    }
  }
  windows.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of windows) {
    const last = merged.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e); else merged.push([s, e]);
  }
  const hits = (list: Range[], s: number, e: number) => list.some((r) => +r.startsAt < e && +r.endsAt > s);
  const length = i.durationMinutes * MIN, out: Date[] = [];
  for (const [ws, we] of merged) for (let s = ws; s + length <= we; s += STEP) {
    const e = s + length;
    if (s < from || s >= to || hits(i.blocked, s, e) || hits(i.busy, s, e + i.bufferMinutes * MIN) || hits(i.studentBusy ?? [], s, e)) continue;
    out.push(new Date(s));
  }
  return out;
}
