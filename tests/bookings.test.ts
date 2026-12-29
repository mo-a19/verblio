import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID as id } from "node:crypto";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://verblio:verblio_local@127.0.0.1:5439/verblio_test";
process.env.DEV_MAILBOX = "1"; delete process.env.RESEND_API_KEY;
const { db } = await import("@/lib/db");
const B = await import("@/modules/bookings");
const L = await import("@/modules/ledger");
const { saveCurrencies, saveSettings, getSettings } = await import("@/modules/settings");
let teacherId = "", teacherUser = "", trial = "", regular = "", students: string[] = [], slot: Date;
const user = (role = "STUDENT") => db.user.create({ data: { id: id(), name: "Test person", email: `${id()}@example.test`, emailVerified: true, role: role as "STUDENT", timezone: "UTC" } });
beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE "User", "Setting", "EmailMessage", "LedgerTransaction" CASCADE');
  const u = await user("TEACHER"); teacherUser = u.id;
  const t = await db.teacherProfile.create({ data: { userId: u.id, slug: id(), status: "APPROVED", minNoticeHours: 0, rules: { create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440, timezone: "UTC" })) },
    offers: { create: [{ type: "TRIAL", durationMinutes: 30, priceMinor: 600, currency: "USD" }, { type: "REGULAR", durationMinutes: 60, priceMinor: 1800, currency: "USD" }] } }, include: { offers: true } });
  teacherId = t.id; trial = t.offers.find((o) => o.type === "TRIAL")!.id; regular = t.offers.find((o) => o.type === "REGULAR")!.id;
  students = (await Promise.all([1, 2, 3].map(() => user()))).map((s) => s.id);
  for (const s of students) await db.$transaction((tx) => L.post(tx, id(), "adjust", "USD", [[L.ADJUSTMENTS, -1e6], [L.student(s), 1e6]])); // Enough credit to book.
  slot = new Date(Math.ceil((Date.now() + 3 * 864e5) / 36e5) * 36e5);
});
afterAll(() => db.$disconnect());
const later = (h: number) => new Date(+slot + h * 36e5);
const book = async (s: string, offer = regular, at = slot) => { const b = await B.holdBooking(s, offer, at, id()); await B.confirmBooking(b.id, s); return b; };
describe("double booking", () => {
  it("lets exactly one of 50 people have the same slot", async () => {
    const people = (await Promise.all(Array.from({ length: 50 }, () => user()))).map((u) => u.id);
    const r = await Promise.allSettled(people.map((p) => B.holdBooking(p, regular, slot, id())));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of r) if (x.status === "rejected") expect(x.reason.message).toContain("just taken");
  });
  it("is refused by the database even if the code is skipped", async () => {
    const data = (studentId: string) => ({ studentId, teacherId, offerId: regular, type: "REGULAR" as const, startsAt: slot, endsAt: later(1), blockedUntil: later(1), status: "CONFIRMED" as const, priceMinor: 1, currency: "USD", commissionBps: 0, cancelHours: 24, idempotencyKey: id() });
    await db.booking.create({ data: data(students[0]) });
    await expect(db.booking.create({ data: data(students[1]) })).rejects.toThrow();
  });
  it("stops one student from being in two lessons at once", async () => {
    await book(students[0]);
    const u = await user("TEACHER"), t = await db.teacherProfile.create({ data: { userId: u.id, slug: id(), status: "APPROVED", minNoticeHours: 0, rules: { create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440, timezone: "UTC" })) }, offers: { create: { type: "REGULAR", durationMinutes: 60, priceMinor: 1, currency: "USD" } } }, include: { offers: true } });
    await expect(B.holdBooking(students[0], t.offers[0].id, slot, id())).rejects.toThrow("just taken");
  });
  it("keeps the teacher's break free", async () => {
    await db.teacherProfile.update({ where: { id: teacherId }, data: { bufferMinutes: 30 } });
    await book(students[0]);
    await expect(B.holdBooking(students[1], regular, later(1), id())).rejects.toThrow();
    await B.holdBooking(students[1], regular, later(1.5), id());
  });
});
describe("holds", () => {
  it("free the slot when they run out, and can no longer be confirmed", async () => {
    const b = await B.holdBooking(students[0], regular, slot, id());
    await expect(B.holdBooking(students[1], regular, slot, id())).rejects.toThrow();
    await db.booking.update({ where: { id: b.id }, data: { holdExpiresAt: new Date(Date.now() - 1) } });
    await B.holdBooking(students[1], regular, slot, id());
    await expect(B.confirmBooking(b.id, students[0])).rejects.toThrow("hold ran out");
  });
  it("aren't duplicated by a repeated click", async () => {
    const key = id(), a = await B.holdBooking(students[0], regular, slot, key), b = await B.holdBooking(students[0], regular, slot, key);
    expect(b.id).toBe(a.id);
  });
  it("copy the price and rules, so later changes don't alter them", async () => {
    const b = await B.holdBooking(students[0], regular, slot, id());
    await saveSettings(teacherUser, { ...(await getSettings()), commissionPercent: 50, cancelHours: 48 });
    const same = await db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect([same.commissionBps, same.cancelHours, same.priceMinor]).toEqual([2000, 24, 1800]);
  });
});
describe("rules", () => {
  it("allow one trial per teacher", async () => { await book(students[0], trial); await expect(B.holdBooking(students[0], trial, later(5), id())).rejects.toThrow("already booked a trial"); });
  it("hide other people's lessons", async () => {
    const b = await book(students[0]), other = { id: students[1], role: "STUDENT" };
    await expect(B.cancelBooking(b.id, other, "")).rejects.toThrow("couldn't find");
    await expect(B.rescheduleBooking(b.id, other, later(3))).rejects.toThrow("couldn't find");
    await expect(B.confirmBooking(b.id, students[1])).rejects.toThrow("couldn't find");
    await expect(B.answerRequest(b.id, other, true)).rejects.toThrow("couldn't find");
    await expect(B.reviewLesson(b.id, students[1], 5, "x")).rejects.toThrow("couldn't find");
  });
  it("wait for teachers who approve by hand", async () => {
    await db.teacherProfile.update({ where: { id: teacherId }, data: { autoAccept: false } });
    const b = await book(students[0]);
    await expect(B.answerRequest(b.id, { id: students[0], role: "STUDENT" }, true)).rejects.toThrow("couldn't find");
    await B.answerRequest(b.id, { id: teacherUser, role: "TEACHER" }, true);
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CONFIRMED");
  });
  it("free the time when a lesson is cancelled, and record who did it", async () => {
    const b = await book(students[0]); await B.cancelBooking(b.id, { id: students[0], role: "STUDENT" }, "ill"); await book(students[1]);
    const e = await db.bookingEvent.findMany({ where: { bookingId: b.id }, orderBy: { createdAt: "asc" } });
    expect(e.map((x) => x.toStatus)).toEqual(["HELD", "CONFIRMED", "CANCELLED"]); expect(e[2].reason).toBe("By student: ill");
  });
  it("move a lesson in one step, or not at all", async () => {
    const me = { id: students[0], role: "STUDENT" }, b = await book(students[0]); await book(students[1], regular, later(4));
    await expect(B.rescheduleBooking(b.id, me, later(4))).rejects.toThrow();
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CONFIRMED");
    const n = await B.rescheduleBooking(b.id, me, later(0.5));
    expect(+n.startsAt).toBe(+later(0.5));
  });
  it("don't let students move a lesson at the last minute", async () => {
    const soon = new Date(Math.ceil((Date.now() + 5 * 36e5) / 36e5) * 36e5), b = await book(students[0], regular, soon);
    await expect(B.rescheduleBooking(b.id, { id: students[0], role: "STUDENT" }, later(9))).rejects.toThrow("24 hours");
  });
});
describe("jobs and settings", () => {
  it("send each reminder once, and mark who missed a lesson", async () => {
    const b = await book(students[0]), soon = new Date(+slot - 20 * 36e5);
    expect((await B.runJobs(soon)).reminders).toBe(1); expect((await B.runJobs(soon)).reminders).toBe(0);
    await db.lessonSession.create({ data: { bookingId: b.id, provider: "test", roomName: "x", attendance: { create: { userId: students[0] } } } });
    await B.runJobs(later(2));
    const e = await db.bookingEvent.findFirstOrThrow({ where: { bookingId: b.id, toStatus: "NO_SHOW" } });
    expect(e.reason).toBe("The teacher didn't attend");
  });
  it("keep exactly one main currency and never touch old bookings", async () => {
    const b = await book(students[0]);
    await saveCurrencies(teacherUser, "EUR", ["EUR", "JPY"]);
    expect((await db.currency.findMany({ where: { isMain: true } })).map((c) => c.code)).toEqual(["EUR"]);
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).currency).toBe("USD");
    await saveCurrencies(teacherUser, "USD", ["USD"]);
  });
  it("never lets the audit log be edited", async () => {
    await saveSettings(teacherUser, await getSettings());
    await expect(db.auditLog.deleteMany()).rejects.toThrow();
  });
});
