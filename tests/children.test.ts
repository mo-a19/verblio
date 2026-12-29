import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID as id } from "node:crypto";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://verblio:verblio_local@127.0.0.1:5439/verblio_test";
process.env.DEV_MAILBOX = "1"; process.env.BETTER_AUTH_URL = "http://localhost:3000"; process.env.BETTER_AUTH_SECRET ??= "test-only-secret-test-only-secret-1"; delete process.env.RESEND_API_KEY;
const { db } = await import("@/lib/db"), { auth } = await import("@/lib/auth"), { ageOn } = await import("@/lib/age");
const L = await import("@/modules/ledger"), C = await import("@/modules/children"), B = await import("@/modules/bookings"), { sendEmail } = await import("@/modules/email"), { getSettings, saveSettings } = await import("@/modules/settings");
const born = (years: number) => `${new Date().getUTCFullYear() - years}-01-01`, parent = "parent@example.test", yes = { name: "Pat Parent", relationship: "Parent", phone: "123" };
const join = (o: object = {}) => auth.api.signUpEmail({ body: { name: "Maya", email: `maya-${id().slice(0, 8)}@child.invalid`, password: "long-enough-1", birthDate: born(10), guardianEmail: parent, ...o } as never });
const child = () => db.user.findFirstOrThrow({ where: { name: "Maya" }, include: { guardian: true } });
async function token() { let m; for (let i = 0; i < 40 && !(m = (await db.emailMessage.findFirst({ where: { body: { contains: "/parent/" } }, orderBy: { createdAt: "desc" } }))?.body.match(/\/parent\/(\S+)/)); i++) await new Promise((r) => setTimeout(r, 50)); return m![1]; }
let offer = "", teacher = "", slot: Date;
beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE "User", "Setting", "EmailMessage", "RateLimit", "LedgerTransaction" CASCADE');
  const u = await db.user.create({ data: { id: id(), name: "T", email: "t@example.test", role: "TEACHER" } });
  const t = await db.teacherProfile.create({ data: { userId: u.id, slug: id(), status: "APPROVED", checkedAt: new Date(), minNoticeHours: 0, rules: { create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440, timezone: "UTC" })) }, offers: { create: { type: "REGULAR", durationMinutes: 60, priceMinor: 100, currency: "USD" } } }, include: { offers: true } });
  offer = t.offers[0].id; teacher = t.id; slot = new Date(Math.ceil((Date.now() + 3 * 864e5) / 36e5) * 36e5);
});
afterAll(() => db.$disconnect());
describe("age", () => {
  it("counts birthdays correctly", () => { const n = new Date("2026-12-26T12:00:00Z"); expect([ageOn("2008-12-26", n), ageOn("2008-12-27", n), ageOn("2026-02-30", n), ageOn("2030-01-01", n), ageOn("", n)]).toEqual([18, 17, null, null, null]); });
});
describe("sign-up", () => {
  it("needs a date of birth, a minimum age, and a parent's email for under-18s", async () => {
    await expect(join({ birthDate: undefined })).rejects.toThrow("date of birth"); await expect(join({ birthDate: born(5) })).rejects.toThrow("at least 7"); await expect(join({ guardianEmail: undefined })).rejects.toThrow("parent");
    await expect(join({ wantsToTeach: true })).rejects.toThrow("18 or over"); await expect(join({ email: "kid@example.test" })).rejects.toThrow(); await expect(join({ birthDate: born(30) })).rejects.toThrow();
    expect(await db.user.count({ where: { name: "Maya" } })).toBe(0);
  });
  it("has no upper age limit", async () => { await join({ email: "old@example.test", birthDate: born(80), guardianEmail: undefined }); expect((await child()).guardianEmail).toBeNull(); });
  it("keeps the child out until the parent agrees", async () => {
    await join(); const u = await child(); await token(); expect(u.emailVerified).toBe(false);
    await expect(auth.api.signInEmail({ body: { email: u.email, password: "long-enough-1" } })).rejects.toThrow();
    await expect(B.holdBooking(u.id, offer, slot, id())).rejects.toThrow("parent");
  });
});
describe("consent", () => {
  it("by email switches on a teenager's account", async () => {
    await join({ birthDate: born(15) }); expect(await C.agree(await token(), yes)).toBe(false);
    const u = await child(); expect([u.emailVerified, u.guardian!.status, u.guardian!.method, u.guardian!.noticeVersion]).toEqual([true, "ACTIVE", "EMAIL_LINK", C.NOTICE_VERSION]);
    expect((await auth.api.signInEmail({ body: { email: u.email, password: "long-enough-1" } })).user.id).toBe(u.id);
    expect((await B.holdBooking(u.id, offer, slot, id())).status).toBe("HELD");
  });
  it("needs a call as well for under-13s, unless the client turns that off", async () => {
    await join(); const u = await child(); expect(await C.agree(await token(), yes)).toBe(true); expect((await child()).emailVerified).toBe(false);
    await C.recordCall(u.id, "admin"); const after = await child(); expect([after.emailVerified, after.guardian!.phone]).toEqual([true, null]);
    await db.user.delete({ where: { id: u.id } }); await db.emailMessage.deleteMany(); await saveSettings("admin", { ...(await getSettings()), callParentUnder13: "no" });
    await join(); expect(await C.agree(await token(), yes)).toBe(false);
  });
  it("can be recorded by staff when the parent replies", async () => { await join({ birthDate: born(14) }); await token(); const u = await child(); await C.recordReply(u.id, "admin", "Pat"); expect((await child()).guardian!.method).toBe("EMAIL_REPLY"); });
  it("refuses wrong, old and reused links", async () => {
    await join({ birthDate: born(15) }); const t = await token(), u = await child(); await expect(C.agree("nope", yes)).rejects.toThrow("expired");
    await db.guardian.update({ where: { userId: u.id }, data: { tokenExpires: new Date(0) } }); await expect(C.agree(t, yes)).rejects.toThrow("expired");
    await db.guardian.update({ where: { userId: u.id }, data: { tokenExpires: new Date(Date.now() + 1e6) } }); await C.agree(t, yes); await expect(C.agree(t, yes)).rejects.toThrow("expired");
  });
  it("can be taken back, which stops everything", async () => {
    await join({ birthDate: born(15) }); await C.agree(await token(), yes); const u = await child(), b = await B.holdBooking(u.id, offer, slot, id()); await db.$transaction((tx) => L.post(tx, id(), "adjust", "USD", [[L.ADJUSTMENTS, -100], [L.student(u.id), 100]])); await B.confirmBooking(b.id, u.id);
    await auth.api.signInEmail({ body: { email: u.email, password: "long-enough-1" } });
    await db.emailMessage.deleteMany(); await db.guardian.update({ where: { userId: u.id }, data: { lastSentAt: new Date(0) } }); await C.sendParentLinks(parent); const t = await token(); await C.withdraw(t);
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CANCELLED"); expect(await db.session.count({ where: { userId: u.id } })).toBe(0); await expect(B.holdBooking(u.id, offer, slot, id())).rejects.toThrow("parent");
    await C.erase(t); const gone = await db.user.findUniqueOrThrow({ where: { id: u.id } }); expect([gone.name, gone.birthDate, gone.guardianEmail]).toEqual(["Deleted student", null, null]); expect(await db.emailMessage.count({ where: { to: parent } })).toBe(0);
  });
});
describe("protection", () => {
  it("lets children book only teachers who were checked", async () => { await join({ birthDate: born(15) }); await C.agree(await token(), yes); await db.teacherProfile.update({ where: { id: teacher }, data: { checkedAt: null } }); await expect(B.holdBooking((await child()).id, offer, slot, id())).rejects.toThrow("under 18"); });
  it("sends every email to the parent", async () => { await join(); await token(); const u = await child(); await sendEmail(u.email, "Lesson booked", "x"); const m = await db.emailMessage.findFirstOrThrow({ where: { subject: "Lesson booked" } }); expect(m.to).toBe(parent); expect(await db.emailMessage.count({ where: { to: { endsWith: "child.invalid" } } })).toBe(0); });
  it("deletes unanswered requests after 14 days", async () => { await join(); await token(); expect(await C.purgePending()).toBe(0); expect(await C.purgePending(new Date(Date.now() + 15 * 864e5))).toBe(1); expect(await db.user.count({ where: { name: "Maya" } })).toBe(0); expect(await db.emailMessage.count({ where: { to: parent } })).toBe(0); });
});
