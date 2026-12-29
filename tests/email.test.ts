import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID as id } from "node:crypto";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://verblio:verblio_local@127.0.0.1:5439/verblio_test";
process.env.BETTER_AUTH_SECRET = "only-for-tests-only-for-tests-only"; process.env.BETTER_AUTH_URL = "http://localhost:3000";
delete process.env.DEV_MAILBOX;
const { db } = await import("@/lib/db"), { auth } = await import("@/lib/auth");
const { enrol, LIVE } = await import("@/modules/courses"), { SAMPLES, hideSamples, showSamples } = await import("@/modules/samples");
const account = { name: "Ana", email: "ana@example.com", password: "a-long-password", birthDate: "1990-01-01", timezone: "UTC" };
const post = async (path: string, body: object) => { const r = await auth.handler(new Request(`http://localhost:3000/api/auth${path}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json().catch(() => null) }; };
const signUp = (more = {}) => post("/sign-up/email", { ...account, ...more }), logIn = () => post("/sign-in/email", { email: account.email, password: account.password });
/** Stands in for Resend and keeps what it was given. */
const resend = (status: number, body: object) => { const sent: { to: string; text: string }[] = []; vi.stubGlobal("fetch", async (_: string, o: RequestInit) => { sent.push(JSON.parse(String(o.body))); return Response.json(body, { status }); }); return sent; };
const on = () => { vi.stubEnv("RESEND_API_KEY", "re_test"); vi.stubEnv("EMAIL_FROM", "Verblio <hello@verblio.test>"); };
beforeEach(async () => { vi.spyOn(console, "error").mockImplementation(() => {}); await db.$executeRawUnsafe('TRUNCATE "User", "Setting", "EmailMessage", "LedgerTransaction", "RateLimit" CASCADE'); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
afterAll(() => db.$disconnect());
describe("sign-up email", () => {
  it("refuses sign-up when nothing can be sent, instead of making an account nobody can open", async () => {
    const r = await signUp(); expect(r.status).toBe(503); expect(r.body.code).toBe("EMAIL_NOT_SENT"); expect(await db.user.count()).toBe(0);
  });
  it("sends a link that confirms the account, and then login works", async () => {
    on(); const sent = resend(200, { id: "1" });
    expect((await signUp()).status).toBe(200); expect(sent[0].to).toBe(account.email);
    expect((await logIn()).body.code).toBe("EMAIL_NOT_VERIFIED"); expect(sent).toHaveLength(2);
    const link = sent[1].text.match(/https?:\S+/)![0]; expect((await auth.handler(new Request(link))).status).toBe(302);
    expect((await logIn()).status).toBe(200);
  });
  it("says so when Resend refuses, keeps the reason, and recovers once it is fixed", async () => {
    on(); resend(403, { message: "The domain is not verified." });
    expect((await signUp()).body.code).toBe("EMAIL_NOT_SENT"); expect((await logIn()).body.code).toBe("EMAIL_NOT_SENT");
    expect((await db.emailMessage.findFirstOrThrow()).error).toBe("Resend 403: The domain is not verified.");
    resend(200, { id: "1" }); expect((await logIn()).body.code).toBe("EMAIL_NOT_VERIFIED");
  });
  it("doesn't tell a stranger with a wrong password anything", async () => {
    on(); resend(403, {}); await signUp();
    expect((await post("/sign-in/email", { email: account.email, password: "wrong-password" })).status).toBe(401);
  });
  it("reports a failed email to a parent too", async () => {
    on(); resend(500, {});
    expect((await signUp({ email: "ana-12345@child.invalid", birthDate: `${new Date().getUTCFullYear() - 10}-01-01`, guardianEmail: "parent@example.com" })).body.code).toBe("EMAIL_NOT_SENT");
  });
});
describe("sample courses", () => {
  const people = async () => { const make = (role: "STUDENT" | "SUPER_ADMIN") => db.user.create({ data: { id: id(), name: "P", email: `${id()}@example.test`, role } }); return [await make("SUPER_ADMIN"), await make("STUDENT")]; };
  it("can be added twice without doubles, hidden and shown again", async () => {
    const [boss] = await people(); await showSamples(boss.id); await showSamples(boss.id);
    expect(await db.course.count({ where: LIVE })).toBe(SAMPLES.length);
    await hideSamples(boss.id); expect(await db.course.count({ where: LIVE })).toBe(0);
    await showSamples(boss.id); expect(await db.course.count({ where: LIVE })).toBe(SAMPLES.length);
  });
  it("can be joined for free, but never bought with real money", async () => {
    const [boss, s] = await people(); await showSamples(boss.id); vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_x"); vi.stubEnv("PAYMENTS_LIVE", "1");
    await enrol(s.id, (await db.course.findFirstOrThrow({ where: { priceMinor: 0 } })).id);
    await expect(enrol(s.id, (await db.course.findFirstOrThrow({ where: { priceMinor: { gt: 0 } } })).id)).rejects.toThrow("on sale");
  });
});
