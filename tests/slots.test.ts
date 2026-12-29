import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { findSlots, type SlotInput } from "@/modules/slots";
import { money, split, toMinor } from "@/lib/money";
const d = (s: string) => new Date(s);
const base = (x: Partial<SlotInput>): SlotInput => ({ rules: [], open: [], blocked: [], busy: [], durationMinutes: 60, bufferMinutes: 0, from: d("2027-01-01T00:00Z"), to: d("2027-12-31T00:00Z"), now: d("2027-01-01T00:00Z"), minNoticeHours: 0, maxAdvanceDays: 400, ...x });
describe("weekly hours across clock changes", () => {
  for (const [zone, offsets] of [["Europe/London", 2], ["America/New_York", 2], ["Australia/Sydney", 2], ["Asia/Karachi", 1]] as const) it(`${zone} keeps 09:00 local all year`, () => {
    const s = findSlots(base({ rules: [{ weekday: 1, startMinute: 540, endMinute: 600, timezone: zone }] }));
    expect(s.length).toBeGreaterThan(50);
    const local = s.map((x) => DateTime.fromJSDate(x, { zone }));
    expect(new Set(local.map((x) => x.toFormat("c HH:mm")))).toEqual(new Set(["1 09:00"]));
    expect(new Set(local.map((x) => x.offset)).size).toBe(offsets);
  });
  it("offers no lesson inside the hour that doesn't exist, and keeps real length", () => {
    const s = findSlots(base({ rules: [{ weekday: 7, startMinute: 0, endMinute: 240, timezone: "Europe/London" }], from: d("2027-03-27T12:00Z"), to: d("2027-03-28T12:00Z") }));
    expect(s.map((x) => x.toISOString().slice(11, 16))).toEqual(["00:00", "00:30", "01:00", "01:30", "02:00"]);
  });
  it("accepts a single lesson that crosses midnight", () => {
    const start = d("2027-01-04T23:30Z"), rules = [1, 2].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440, timezone: "UTC" }));
    expect(findSlots(base({ rules, from: start, to: new Date(+start + 1) }))).toEqual([start]);
  });
  it("handles hours that end at midnight", () => {
    const s = findSlots(base({ rules: [{ weekday: 1, startMinute: 1380, endMinute: 1440, timezone: "UTC" }], from: d("2027-01-04T00:00Z"), to: d("2027-01-06T00:00Z") }));
    expect(s.map((x) => x.toISOString())).toEqual(["2027-01-04T23:00:00.000Z"]);
  });
});
describe("what makes a time unavailable", () => {
  const day = { rules: [{ weekday: 1, startMinute: 540, endMinute: 780, timezone: "UTC" }], from: d("2027-01-04T00:00Z"), to: d("2027-01-05T00:00Z") };
  const hours = (x: Partial<SlotInput>) => findSlots(base({ ...day, ...x })).map((s) => s.toISOString().slice(11, 16));
  const lesson = { startsAt: d("2027-01-04T10:00Z"), endsAt: d("2027-01-04T11:00Z") };
  it("existing lessons", () => expect(hours({ busy: [lesson] })).toEqual(["09:00", "11:00", "11:30", "12:00"]));
  it("the break after a new lesson", () => expect(hours({ busy: [lesson], bufferMinutes: 15 })).toEqual(["11:00", "11:30", "12:00"]));
  it("blocked dates", () => expect(hours({ blocked: [lesson] })).toEqual(["09:00", "11:00", "11:30", "12:00"]));
  it("the student's own calendar", () => expect(hours({ studentBusy: [lesson] })).toEqual(["09:00", "11:00", "11:30", "12:00"]));
  it("minimum notice", () => expect(hours({ now: d("2027-01-04T00:00Z"), minNoticeHours: 11 })).toEqual(["11:00", "11:30", "12:00"]));
  it("the furthest bookable date", () => expect(hours({ maxAdvanceDays: 2 })).toEqual([]));
  it("extra open dates are added without duplicates", () => expect(hours({ open: [{ startsAt: d("2027-01-04T12:00Z"), endsAt: d("2027-01-04T14:00Z") }] }).slice(-2)).toEqual(["12:30", "13:00"]));
});
describe("money", () => {
  it("never loses a cent when splitting", () => { for (let p = 0; p < 5000; p += 7) for (const c of [0, 1250, 2000, 3333]) { const s = split(p, c); expect(s.commission + s.teacher).toBe(p); } });
  it("respects currencies without cents", () => { expect(toMinor(18, "JPY")).toBe(18); expect(toMinor(18.5, "USD")).toBe(1850); expect(money(1850, "USD")).toBe("$18.50"); expect(money(1800, "JPY")).toBe("¥1,800"); });
});
