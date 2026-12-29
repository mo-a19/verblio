import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createHmac, randomUUID as id } from "node:crypto";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://verblio:verblio_local@127.0.0.1:5439/verblio_test";
process.env.DEV_MAILBOX = "1"; process.env.TEST_PAYMENTS = "1"; delete process.env.RESEND_API_KEY; delete process.env.STRIPE_SECRET_KEY; delete process.env.DAILY_API_KEY;
const { db } = await import("@/lib/db"), L = await import("@/modules/ledger"), P = await import("@/modules/payments"), B = await import("@/modules/bookings"), K = await import("@/modules/courses");
const M = await import("@/modules/chats"), G = await import("@/modules/progress"), C = await import("@/modules/competitions"), S = await import("@/modules/stripe"), { report } = await import("@/modules/children");
type R = "STUDENT" | "TEACHER" | "SUPER_ADMIN" | "ADMIN";
const user = (role: R = "STUDENT", more: object = {}) => db.user.create({ data: { id: id(), name: "Test Person", email: `${id()}@example.test`, emailVerified: true, role, timezone: "UTC", ...more } });
const teacher = async () => { const u = await user("TEACHER"); return db.teacherProfile.create({ data: { userId: u.id, slug: id(), status: "APPROVED", checkedAt: new Date(), minNoticeHours: 0, languages: { create: { code: "es", relation: "TEACHES" } }, rules: { create: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440, timezone: "UTC" })) }, offers: { create: { type: "REGULAR", durationMinutes: 60, priceMinor: 1800, currency: "USD" } } }, include: { offers: true } }); };
let t: Awaited<ReturnType<typeof teacher>>, a = "", boss = { id: "", role: "SUPER_ADMIN" }, slot: Date;
beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE "User", "Setting", "EmailMessage", "LedgerTransaction", "Competition" CASCADE');
  t = await teacher(); a = (await user()).id; boss = { id: (await user("SUPER_ADMIN")).id, role: "SUPER_ADMIN" }; slot = new Date(Math.ceil((Date.now() + 3 * 864e5) / 36e5) * 36e5);
});
afterAll(() => db.$disconnect());
const has = (account: string, c = "USD") => L.balance(db, account, c), wallet = (u = a) => has(L.student(u)), owed = () => has(L.teacher(t.id));
const topUp = async (amountMinor: number, more: object = {}) => { const p = await P.startPayment({ userId: a, amountMinor, currency: "USD", ...more }); await P.testPay(p.id, a, true); return p.id; };
const hold = (at = slot) => B.holdBooking(a, t.offers[0].id, at, id()), book = async (at = slot) => { const b = await hold(at); await B.confirmBooking(b.id, a); return b; };
const total = async () => (await db.ledgerEntry.aggregate({ _sum: { amountMinor: true } }))._sum.amountMinor ?? 0;

describe("ledger", () => {
  it("refuses entries that don't add up, and can't be edited", async () => {
    await expect(db.$transaction((tx) => L.post(tx, "x", "bad", "USD", [["a", 5], ["b", -4]]))).rejects.toThrow();
    await topUp(500); await expect(db.ledgerEntry.updateMany({ data: { amountMinor: 1 } })).rejects.toThrow(); await expect(db.ledgerTransaction.deleteMany()).rejects.toThrow(); expect(await total()).toBe(0);
  });
  it("stays balanced through many mixed steps", async () => {
    for (const c of ["USD", "EUR", "JPY"]) await P.adjustCredit(boss, a, 9000, c, "for the test", id());
    for (let i = 0; i < 4; i++) { const b = await book(new Date(+slot + i * 2 * 36e5)); if (i % 2) await B.cancelBooking(b.id, { id: a, role: "STUDENT" }, ""); else await B.finishLesson(b.id, null); }
    expect(await total()).toBe(0); expect([await wallet(), await has(L.student(a), "EUR"), await has(L.student(a), "JPY"), await owed(), await has(L.COMMISSION)]).toEqual([9000 - 3600, 9000, 9000, 2880, 720]);
  });
});
describe("payments", () => {
  it("become credit once, however often they are reported", async () => {
    const p = await P.startPayment({ userId: a, amountMinor: 2500, currency: "USD" });
    await Promise.all([1, 2, 3].map(() => P.completePayment(p.id))); expect(await wallet()).toBe(2500); expect(await db.emailMessage.count({ where: { subject: "Payment received" } })).toBe(1);
  });
  it("finish the booking they were made for", async () => { const b = await hold(); await topUp(1800, { bookingId: b.id }); expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CONFIRMED"); expect([await wallet(), await has(L.held(b.id))]).toEqual([0, 1800]); });
  it("stay as credit when the hold has already run out", async () => { const b = await hold(); await db.booking.update({ where: { id: b.id }, data: { holdExpiresAt: new Date(0) } }); await topUp(1800, { bookingId: b.id }); expect(await wallet()).toBe(1800); });
  it("give no credit when they fail, for children, or for someone else", async () => {
    const p = await P.startPayment({ userId: a, amountMinor: 2500, currency: "USD" }); await expect(P.testPay(p.id, boss.id, true)).rejects.toThrow(); await P.testPay(p.id, a, false); expect(await wallet()).toBe(0);
    const kid = await user("STUDENT", { birthDate: `${new Date().getUTCFullYear() - 10}-01-01` }); await expect(P.startPayment({ userId: kid.id, amountMinor: 2500, currency: "USD" })).rejects.toThrow("parent"); await P.startPayment({ userId: kid.id, amountMinor: 2500, currency: "USD", byParent: true });
    await expect(P.startPayment({ userId: a, amountMinor: -5, currency: "USD" })).rejects.toThrow(); await expect(P.startPayment({ userId: a, amountMinor: 500, currency: "EUR" })).rejects.toThrow("currency");
  });
  it("from Stripe are checked against our own amount", async () => {
    const p = await db.payment.create({ data: { userId: a, amountMinor: 2000, currency: "USD", provider: "stripe", providerRef: "cs_1" } }), s = { id: "cs_1", payment_status: "paid", amount_total: 2000, currency: "usd", payment_intent: "pi_1" };
    await expect(P.settleSession({ ...s, amount_total: 1 })).rejects.toThrow("wrong amount"); await P.settleSession({ ...s, payment_status: "unpaid" }); expect(await wallet()).toBe(0);
    await P.settleSession(s); await P.settleSession(s); expect(await wallet()).toBe(2000); expect((await db.payment.findUniqueOrThrow({ where: { id: p.id } })).providerPay).toBe("pi_1");
  });
  it("only believe messages signed by Stripe", () => {
    const now = Date.now(), ts = Math.floor(now / 1000), sign = (x: string, at = ts) => `t=${at},v1=${createHmac("sha256", "whsec").update(`${at}.${x}`).digest("hex")}`;
    expect([S.verified("{}", sign("{}"), "whsec", now), S.verified("{ }", sign("{}"), "whsec", now), S.verified("{}", sign("{}", ts - 900), "whsec", now), S.verified("{}", null, "whsec", now), S.verified("{}", sign("{}"), "", now)]).toEqual([true, false, false, false, false]);
  });
  it("ignore a live key until it is switched on deliberately", () => { process.env.STRIPE_SECRET_KEY = "sk_live_x"; expect(S.paymentMode()).toBe("off"); process.env.PAYMENTS_LIVE = "1"; expect([S.paymentMode(), S.pretend()]).toEqual(["stripe", false]); delete process.env.STRIPE_SECRET_KEY; delete process.env.PAYMENTS_LIVE; });
});
describe("lesson money", () => {
  it("needs enough credit", async () => { const b = await hold(); await expect(B.confirmBooking(b.id, a)).rejects.toThrow("$18 more credit"); expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("HELD"); });
  it("can't spend the same credit twice at once", async () => {
    await topUp(1800); const x = await hold(), y = await hold(new Date(+slot + 5 * 36e5)); const r = await Promise.allSettled([B.confirmBooking(x.id, a), B.confirmBooking(y.id, a)]);
    expect(r.filter((q) => q.status === "fulfilled")).toHaveLength(1); expect(await wallet()).toBe(0);
  });
  it("goes back when the student cancels in time or the teacher cancels late", async () => {
    await topUp(1800); let b = await book(); await B.cancelBooking(b.id, { id: a, role: "STUDENT" }, ""); expect(await wallet()).toBe(1800);
    b = await book(new Date(Math.ceil((Date.now() + 5 * 36e5) / 36e5) * 36e5)); await B.cancelBooking(b.id, { id: t.userId, role: "TEACHER" }, "ill"); expect([await wallet(), await owed()]).toEqual([1800, 0]);
  });
  it("pays the teacher when the student cancels late or stays away", async () => {
    await topUp(3600); const b = await book(new Date(Math.ceil((Date.now() + 5 * 36e5) / 36e5) * 36e5)); await B.cancelBooking(b.id, { id: a, role: "STUDENT" }, ""); expect([await wallet(), await owed()]).toEqual([1800, 1440]);
    const c = await book(); await db.lessonSession.create({ data: { bookingId: c.id, provider: "test", roomName: "x", attendance: { create: { userId: t.userId } } } }); await B.runJobs(new Date(+slot + 2 * 36e5)); expect([await wallet(), await owed()]).toEqual([0, 2880]);
  });
  it("goes back when the teacher or nobody came, or never answered", async () => {
    await topUp(1800); await book(); await B.runJobs(new Date(+slot + 2 * 36e5)); expect([await wallet(), await owed()]).toEqual([1800, 0]);
    await db.teacherProfile.update({ where: { id: t.id }, data: { autoAccept: false } }); const b = await book(new Date(+slot + 9 * 36e5)); expect(await wallet()).toBe(0); await db.booking.update({ where: { id: b.id }, data: { approvalExpiresAt: new Date(0) } }); await B.runJobs(); expect(await wallet()).toBe(1800);
  });
  it("follows a lesson that is moved", async () => { await topUp(1800); const b = await book(), n = await B.rescheduleBooking(b.id, { id: a, role: "STUDENT" }, new Date(+slot + 6 * 36e5)); expect([await has(L.held(b.id)), await has(L.held(n.id))]).toEqual([0, 1800]); await B.finishLesson(n.id, null); expect(await owed()).toBe(1440); });
});
describe("refunds and payouts", () => {
  it("send back only unused credit, within the limits", async () => {
    const p = await topUp(20000), staff = { id: boss.id, role: "ADMIN" }; await expect(P.refundPayment(staff, p, 15000, "asked")).rejects.toThrow("super admin"); await expect(P.refundPayment({ id: a, role: "STUDENT" }, p, 100, "asked")).rejects.toThrow("admin");
    await book(); await expect(P.refundPayment(boss, p, 20000, "asked")).rejects.toThrow("unused"); await P.refundPayment(boss, p, 18200, "asked"); await expect(P.refundPayment(boss, p, 1801, "asked")).rejects.toThrow("left"); expect([await wallet(), await total()]).toEqual([0, 0]);
    await db.payment.update({ where: { id: p }, data: { paidAt: new Date(Date.now() - 20 * 864e5) } }); await expect(P.refundPayment(boss, p, 1, "asked")).rejects.toThrow("14 days");
  });
  it("wait 48 hours, stop for an open report, and pay each lesson once", async () => {
    await topUp(1800); const b = await book(); await B.finishLesson(b.id, null); const pay = () => P.recordPayout(boss, t.id, "USD", 1440, "Bank transfer", "REF-1"); await expect(pay()).rejects.toThrow("changed");
    await db.earning.updateMany({ data: { availableAt: new Date(0) } }); await report(b.id, "student", "Something went wrong here"); await expect(pay()).rejects.toThrow("changed"); await db.safetyReport.updateMany({ data: { closedAt: new Date() } });
    const r = await Promise.allSettled([pay(), pay()]); expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1); expect([await owed(), await total()]).toEqual([0, 0]); await expect(P.recordPayout({ id: a, role: "ADMIN" }, t.id, "USD", 1, "x", "y")).rejects.toThrow("super admin");
  });
  it("never let credit go below zero by hand", async () => { const k = id(); await P.adjustCredit(boss, a, 500, "USD", "sorry", k); await P.adjustCredit(boss, a, 500, "USD", "sorry", k); expect(await wallet()).toBe(500); await expect(P.adjustCredit(boss, a, -501, "USD", "oops", id())).rejects.toThrow("below zero"); });
});
describe("courses", () => {
  const info = { title: "Spanish basics", summary: "Your first steps in Spanish", description: "", languageCode: "es", level: "A1", category: "Beginners", priceMinor: 1000, currency: "USD" }, quiz = [{ q: "Hola means?", options: ["Bye", "Hello"], answer: 1 }];
  const ready = async (more = {}) => { const c = await K.saveCourse(t.id, null, { ...info, ...more }), l = [await K.saveLesson(t.id, c.id, null, { title: "Greetings", body: "Hola", videoUrl: "", quiz }), await K.saveLesson(t.id, c.id, null, { title: "Numbers", body: "Uno", videoUrl: "", quiz: [] })]; await K.submitCourse(t.id, c.id); return { c, l }; };
  it("go live only after review, and can't be changed while live", async () => {
    const { c } = await ready(); await topUp(5000); await expect(K.enrol(a, c.id)).rejects.toThrow("available"); await K.decideCourse(boss.id, c.id, true, ""); await expect(K.saveCourse(t.id, c.id, info)).rejects.toThrow("offline"); await expect(K.saveLesson(t.id, c.id, null, { title: "Sneaky", body: "x", videoUrl: "", quiz: [] })).rejects.toThrow("offline");
    await expect(K.takeOffline((await teacher()).id, c.id)).rejects.toThrow();
  });
  it("are paid once, checked by quiz, and end with a certificate", async () => {
    const { c, l } = await ready(); await K.decideCourse(boss.id, c.id, true, ""); await expect(K.enrol(a, c.id)).rejects.toThrow("credit"); await expect(K.completeLesson(a, l[0], [1])).rejects.toThrow("Join");
    await topUp(2000); await Promise.all([K.enrol(a, c.id), K.enrol(a, c.id)]); expect([await wallet(), await owed(), await has(L.COMMISSION)]).toEqual([1000, 800, 200]);
    expect((await K.completeLesson(a, l[0], [0])).passed).toBe(false); expect(await K.completeLesson(a, l[0], [1])).toEqual({ passed: true, score: 100, finished: false }); expect((await K.completeLesson(a, l[1], [])).finished).toBe(true);
    const e = await db.enrolment.findFirstOrThrow(); expect(e.certificateCode).toBeTruthy(); expect(e.completedAt).toBeTruthy();
  });
  it("can be free", async () => { const { c } = await ready({ priceMinor: 0 }); await K.decideCourse(boss.id, c.id, true, ""); await K.enrol(a, c.id); expect(await db.earning.count()).toBe(0); });
});
describe("messages", () => {
  it("are private, and teachers can't write first", async () => {
    await expect(M.openChat({ id: t.userId, role: "TEACHER" }, a)).rejects.toThrow("booked"); const c = await M.openChat({ id: a, role: "STUDENT" }, t.id), other = await user(); await M.sendMessage({ id: a, role: "STUDENT" }, c.id, "Hello"); await M.sendMessage({ id: a, role: "STUDENT" }, c.id, "Again");
    expect(await M.readChat({ id: other.id, role: "STUDENT" }, c.id)).toBeNull(); await expect(M.sendMessage({ id: other.id, role: "STUDENT" }, c.id, "hi")).rejects.toThrow("find"); expect(await M.readChat({ id: boss.id, role: "SUPER_ADMIN" }, c.id)).toBeNull();
    expect(await db.emailMessage.count({ where: { subject: { startsWith: "New message" } } })).toBe(1); expect(await M.unread({ id: t.userId, role: "TEACHER" })).toBe(2); await M.readChat({ id: t.userId, role: "TEACHER" }, c.id); expect(await M.unread({ id: t.userId, role: "TEACHER" })).toBe(0);
  });
  it("need a lesson first for children, and block contact details", async () => {
    const kid = await user("STUDENT", { birthDate: `${new Date().getUTCFullYear() - 10}-01-01`, guardianEmail: "p@example.test", guardian: { create: { status: "ACTIVE", agreedAt: new Date(), method: "x", noticeVersion: "x" } } }), me = { id: kid.id, role: "STUDENT" }; await expect(M.openChat(me, t.id)).rejects.toThrow("after you book");
    await P.adjustCredit(boss, kid.id, 1800, "USD", "for the test", id()); const b = await B.holdBooking(kid.id, t.offers[0].id, slot, id()); await B.confirmBooking(b.id, kid.id); const c = await M.openChat(me, t.id); await M.sendMessage(me, c.id, "See you at 10:30 on 12 May");
    for (const bad of ["mail me a@b.co", "call 0300 123 4567", "www.chat.example", "https://x.y", "find me on chat.me"]) await expect(M.sendMessage({ id: t.userId, role: "TEACHER" }, c.id, bad)).rejects.toThrow("safe");
  });
});
describe("evaluations and streaks", () => {
  it("come only from the lesson's own teacher, after the lesson", async () => {
    const v = { speaking: 4, listening: 3, vocabulary: 3, grammar: 2, pronunciation: 4, strengths: "Great rhythm", nextSteps: "Past tense" }; await topUp(1800); const b = await book(); await expect(G.evaluate(t.userId, b.id, v)).rejects.toThrow("completed"); await B.finishLesson(b.id, null);
    await expect(G.evaluate((await teacher()).userId, b.id, v)).rejects.toThrow("find"); await expect(G.evaluate(t.userId, b.id, { ...v, grammar: 9 })).rejects.toThrow(); await G.evaluate(t.userId, b.id, v); await G.evaluate(t.userId, b.id, { ...v, grammar: 3 }); expect((await db.evaluation.findMany()).map((e) => e.grammar)).toEqual([3]);
  });
  it("count weeks in a row", () => { const d = (s: string) => new Date(`${s}T12:00:00Z`); expect([G.bestStreak([]), G.bestStreak([d("2026-12-28"), d("2027-01-04"), d("2027-01-05"), d("2027-01-11"), d("2027-02-01")])]).toEqual([0, 3]); });
});
describe("competitions", () => {
  const make = (more = {}) => C.createCompetition(boss.id, { title: "Spanish speaking cup", description: "Speak for two minutes", languageCode: "es", prize: "", maxEntries: 32, closesAt: new Date(Date.now() + 36e5), startsAt: new Date(Date.now() + 36e5), ...more });
  const close = (cid: string) => db.competition.update({ where: { id: cid }, data: { closesAt: new Date(0), startsAt: new Date(0) } }), start = () => db.match.updateMany({ where: { finishedAt: null }, data: { startsAt: new Date(Date.now() - 6e4) } }), soon = () => new Date(Date.now() + 2 * 36e5);
  it("never leave anyone alone in a group", () => { for (let n = 2; n <= 64; n++) { const g = C.groupsOf(Array.from({ length: n }, (_, i) => i)); expect(Math.min(...g.map((x) => x.length))).toBeGreaterThan(1); expect(Math.max(...g.map((x) => x.length))).toBeLessThan(5); } });
  it("take adults only, once, up to the limit", async () => {
    const c = await make({ maxEntries: 2 }), kid = await user("STUDENT", { birthDate: `${new Date().getUTCFullYear() - 15}-01-01` }); await expect(C.joinCompetition(kid.id, c.id)).rejects.toThrow("adults"); await expect(C.joinCompetition(t.userId, c.id)).rejects.toThrow("student");
    await C.joinCompetition(a, c.id); await C.joinCompetition(a, c.id); const r = await Promise.allSettled((await Promise.all([1, 2, 3].map(() => user()))).map((u) => C.joinCompetition(u.id, c.id))); expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1); expect(await db.competitionEntry.count()).toBe(2);
  });
  it("run from first round to winner", async () => {
    const c = await make(); for (let i = 0; i < 6; i++) await C.joinCompetition((await user()).id, c.id); await expect(C.drawRound(boss.id, c.id, soon(), [t.id])).rejects.toThrow("still open"); await close(c.id);
    const j2 = await teacher(); await C.drawRound(boss.id, c.id, soon(), [t.id, j2.id]); expect(await db.match.count({ where: { round: 1 } })).toBe(2); await expect(C.drawRound(boss.id, c.id, soon(), [t.id])).rejects.toThrow("need their scores");
    const score = async (round: number) => { await start(); for (const m of await db.match.findMany({ where: { round }, include: { judge: true, seats: true } })) { const v = Object.fromEntries(m.seats.map((s, i) => [s.entryId, { fluency: 5 - i, accuracy: 3, vocabulary: 3, content: 3 }])); await expect(C.scoreMatch(a, m.id, v)).rejects.toThrow("judge"); const flat = Object.fromEntries(m.seats.map((s) => [s.entryId, { fluency: 3, accuracy: 3, vocabulary: 3, content: 3 }])); if (m.seats.length > (round === 1 ? 2 : 1)) await expect(C.scoreMatch(m.judge.userId, m.id, flat)).rejects.toThrow("tie"); await C.scoreMatch(m.judge.userId, m.id, v); } };
    await score(1); await db.availabilityException.deleteMany(); await C.drawRound(boss.id, c.id, soon(), [t.id]); expect(await db.matchSeat.count({ where: { match: { round: 2 } } })).toBe(4); await score(2);
    expect((await db.competition.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("FINISHED"); expect(await db.competitionEntry.count({ where: { place: 1 } })).toBe(1); await expect(C.drawRound(boss.id, c.id, soon(), [t.id])).rejects.toThrow("over");
  });
});
