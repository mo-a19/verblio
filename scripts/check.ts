/** Checks a running LOCAL copy with mock data: every page loads for the right people and is refused for everyone else.
 *  Run "npm run seed", start the app, then: npm run check */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
try { process.loadEnvFile(".env"); } catch {}
const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
if (new URL(base).hostname !== "localhost") { console.error("Local use only."); process.exit(1); }
const { db } = await import("../src/lib/db");
const password = process.env.DEMO_PASSWORD ?? readFileSync(".data/demo-login.txt", "utf8").match(/Password for all: (\S+)/)![1];
let bad = 0, good = 0;
const check = (name: string, ok: boolean, info: unknown = "") => { if (ok) good++; else { bad++; console.log(`FAIL ${name}`, info); } };
await db.$executeRawUnsafe('DELETE FROM "RateLimit"');
async function login(email: string) {
  const r = await fetch(`${base}/api/auth/sign-in/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ email, password }) });
  return r.ok ? r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") : "";
}
const get = (path: string, cookie = "") => fetch(base + path, { headers: { cookie }, redirect: "manual" });
const who: Record<string, string> = { guest: "" };
for (const [k, e] of [["child", "maya"], ["student", "student"], ["other", "student2"], ["teacher", "teacher"], ["teacher2", "teacher2"], ["applicant", "applicant"], ["admin", "admin"]]) { who[k] = await login(k === "child" ? "maya-10482@child.invalid" : `${e}@verblio.test`); check(`login ${k}`, !!who[k]); }
const t = await db.teacherProfile.findFirstOrThrow({ where: { user: { email: "teacher@verblio.test" } }, include: { offers: true } }), waiting = await db.teacherProfile.findFirstOrThrow({ where: { status: "SUBMITTED" } }), me = await db.user.findUniqueOrThrow({ where: { email: "student@verblio.test" } });
const b = await db.booking.findFirstOrThrow({ where: { studentId: me.id, teacherId: t.id, status: "CONFIRMED" } });
const course = await db.course.findFirstOrThrow({ where: { status: "PUBLISHED", enrolments: { some: { userId: me.id } } }, include: { lessons: { orderBy: { position: "asc" } } } }), hidden = await db.course.findFirstOrThrow({ where: { status: "SUBMITTED" } }), taught = await db.course.findFirstOrThrow({ where: { teacherId: t.id } });
const chat = await db.conversation.findFirstOrThrow({ where: { studentId: me.id } }), cup = await db.competition.findFirstOrThrow({ where: { status: "OPEN" } }), over = await db.competition.findFirstOrThrow({ where: { status: "FINISHED" }, include: { matches: true } }), cert = await db.enrolment.findFirstOrThrow({ where: { certificateCode: { not: null } } }), judged = over.matches.find((m) => m.judgeId === t.id)!;
const otherPlayed = Boolean(await db.matchSeat.findFirst({ where: { matchId: judged.id, entry: { user: { email: "student2@verblio.test" } } } }));
const pages: Record<string, string[]> = {
  all: ["/", "/teachers", "/teachers?lang=es&time=evening&sort=soonest", "/teachers?max=20&sort=price&qualified=1&type=trial&years=5&rating=4&q=a&native=es&country=Spain&specialty=Conversation", "/teachers?page=9999&max=-1&rating=x", `/teachers/${t.slug}`, `/teachers/compare?ids=${t.id}&ids=${waiting.id}`, "/languages", "/how-it-works", "/pricing", "/about", "/faq", "/terms", "/privacy", "/contact", "/login", "/register", "/register/teacher", "/verify-email", "/forgot-password", "/reset-password", "/parent", "/courses", "/courses?lang=es&level=A1", "/courses?lang=zz", `/courses/${course.slug}`, "/competitions", `/competitions/${cup.id}`, `/competitions/${over.id}`, `/certificates/${cert.certificateCode}`, "/parent/wrong-link", `/parent/wrong-link/watch/${b.id}`],
  student: ["/learn", "/learn/lessons", "/learn/favourites", "/learn/courses", "/learn/progress", "/learn/wallet", "/learn/calendar"], teacher: ["/teach", "/teach?week=-1", "/teach/lessons", "/teach/students", "/teach/courses", "/teach/earnings", "/teach/availability", "/teach/profile"],
  admin: ["/admin", "/admin/teachers", `/admin/teachers/${waiting.id}`, "/admin/bookings", "/admin/bookings?status=CONFIRMED", "/admin/people", "/admin/courses", "/admin/payments", "/admin/competitions", `/admin/competitions/${over.id}`, "/admin/safety", "/admin/reviews", "/admin/messages", "/admin/settings", "/admin/audit"], shared: ["/account"], lesson: [`/lessons/${b.id}`, `/lessons/${b.id}/reschedule`],
};
const jobs: Promise<void>[] = [], expect = (p: string, k: string, ok: boolean) => jobs.push(get(p, who[k]).then(async (r) => { const body = await r.text(), refused = r.status === 404 || (r.status >= 300 && r.status < 400) || /NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK;404|NEXT_REDIRECT/.test(body); check(`${k} ${ok ? "opens" : "is refused"} ${p}`, ok ? r.status === 200 && !refused : refused, r.status); }));
for (const p of pages.all) for (const k of ["guest", "student", "teacher", "admin"]) expect(p, k, true);
for (const k of Object.keys(who)) {
  for (const p of pages.student) expect(p, k, ["student", "other", "child"].includes(k)); for (const p of pages.teacher) expect(p, k, ["teacher", "teacher2", "applicant"].includes(k)); for (const p of pages.admin) expect(p, k, k === "admin"); for (const p of pages.shared) expect(p, k, k !== "guest");
  expect(pages.lesson[0], k, ["student", "teacher", "admin"].includes(k)); expect(pages.lesson[1], k, ["student", "teacher"].includes(k));
}
for (const k of Object.keys(who)) {
  expect("/messages", k, !["guest", "admin"].includes(k)); expect(`/messages/${chat.id}`, k, ["student", "teacher"].includes(k)); expect(`/admin/chats/${chat.id}`, k, false); expect(`/teach/courses/${taught.id}`, k, k === "teacher");
  expect(`/courses/${course.slug}/${course.lessons[1].id}`, k, ["student", "teacher", "admin"].includes(k)); expect(`/courses/${hidden.slug}`, k, k === "admin"); expect(`/competitions/${over.id}/room/${judged.id}`, k, k === "teacher" || (k === "other" && otherPlayed));
}
expect(`/teachers/${waiting.slug}`, "guest", false); expect("/nothing-here", "guest", false);
await Promise.all(jobs);
const room = (k: string, action: string, headers: Record<string, string> = { Origin: base }) => fetch(`${base}/api/v1/lessons/${b.id}/room`, { method: "POST", headers: { cookie: who[k], "Content-Type": "application/json", ...headers }, body: JSON.stringify({ action }) });
check("other student can't enter the room", (await room("other", "enter")).status === 409); check("guest can't enter the room", (await room("guest", "enter")).status === 401); check("another website can't use the room", (await room("student", "enter", { Origin: "https://evil.example" })).status === 403);
await db.booking.update({ where: { id: b.id }, data: { startsAt: new Date(Date.now() + 3 * 6e4), endsAt: new Date(Date.now() + 63 * 6e4), blockedUntil: new Date(Date.now() + 63 * 6e4), status: "CONFIRMED" } }); await db.lessonSession.deleteMany({ where: { bookingId: b.id } });
const s = await (await room("student", "enter")).json(); check("student waits outside, with no video pass", s.state?.admitted === false && s.video === null, s);
check("student can't let themselves in", (await room("student", "admit")).status === 409); await room("teacher", "enter"); check("teacher lets the student in", (await (await room("teacher", "admit")).json()).state?.status === "IN_PROGRESS");
check("student then gets in", (await (await room("student", "enter")).json()).video !== null); check("student can't end the lesson", (await room("student", "end")).status === 409);
check("calendar file is private", (await get(`/api/v1/lessons/${b.id}/calendar`, who.other)).status === 404); check("calendar file works", (await (await get(`/api/v1/lessons/${b.id}/calendar`, who.student)).text()).includes("BEGIN:VEVENT"));
check("CSV is for admins only", (await get("/api/v1/admin/bookings", who.teacher)).status === 404 && (await get("/api/v1/admin/bookings", who.admin)).status === 200);
check("ledger CSV is for admins only", (await get("/api/v1/admin/ledger", who.student)).status === 404 && (await get("/api/v1/admin/ledger", who.admin)).status === 200);
check("unsigned payment messages are refused", (await fetch(`${base}/api/webhooks/stripe`, { method: "POST", body: JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "x", payment_status: "paid" } } }) })).status === 400);
const pay = await db.payment.create({ data: { userId: me.id, amountMinor: 500, currency: "USD", provider: "test" } }), strange = await get(`/pay/${pay.id}`, who.other); check("payment pages are private", (await get(`/pay/${pay.id}`, who.student)).status === 200 && (strange.status === 404 || /FALLBACK;404/.test(await strange.text()))); await db.payment.delete({ where: { id: pay.id } });
const quizPage = await (await get(`/courses/${course.slug}/${course.lessons[0].id}`, who.student)).text(); check("quiz answers never reach the browser", quizPage.includes("Buenas noches") && !/"answer|\\"answer|\(right\)/.test(quizPage));
const mine = await get("/api/v1/account/export", who.student); check("people can download only their own data", (await get("/api/v1/account/export")).status === 401 && (await mine.json()).account.email === "student@verblio.test");
// A private parent link and a reported chat, each put back as it was.
const g = await db.guardian.findFirstOrThrow({ where: { agreedAt: { not: null }, withdrawnAt: null } }), key = "check-" + randomUUID();
await db.guardian.update({ where: { userId: g.userId }, data: { tokenHash: createHash("sha256").update(key).digest("hex"), tokenExpires: new Date(Date.now() + 6e4) } });
const parent = await get(`/parent/${key}`), seen = await parent.text(); check("the parent page shows credit and lessons", parent.status === 200 && seen.includes("Credit: ") && seen.includes("Add credit"));
await db.guardian.update({ where: { userId: g.userId }, data: { tokenHash: g.tokenHash, tokenExpires: g.tokenExpires } });
await db.conversation.update({ where: { id: chat.id }, data: { reportedAt: new Date(), reportedBy: "student", reportReason: "Automatic check" } });
const opened = await get(`/admin/chats/${chat.id}`, who.admin); check("admins can read a reported chat", opened.status === 200 && (await opened.text()).includes("Automatic check"));
await db.conversation.update({ where: { id: chat.id }, data: { reportedAt: null, reportedBy: null, reportReason: null } });
check("jobs need the secret", (await fetch(`${base}/api/jobs`, { method: "POST" })).status === 401); check("jobs run with the secret", (await fetch(`${base}/api/jobs`, { method: "POST", headers: { Authorization: `Bearer ${process.env.JOBS_SECRET}` } })).status === 200);
const sl = await (await get(`/api/v1/teachers/${t.id}/slots?offer=${t.offers[0].id}&from=${Date.now()}`)).json(); check("free times load", sl.slots?.length > 5, sl);
const up = await fetch(`${base}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ name: "Bad Actor", email: `x${Date.now()}@verblio.test`, password, birthDate: "1990-01-01", role: "SUPER_ADMIN" }) });
const plain = await fetch(`${base}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ name: "Bad Actor", email: `y${Date.now()}@verblio.test`, password, birthDate: "1990-01-01" }) });
check("normal sign-up works", plain.status === 200, plain.status); check("sign-up with a role is refused", up.status === 400, up.status); check("nobody can sign up as an admin", !(await db.user.findFirst({ where: { name: "Bad Actor", role: { not: "STUDENT" } } })), up.status);
await fetch(`${base}/api/auth/update-user`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, cookie: who.other }, body: JSON.stringify({ role: "ADMIN" }) }); check("nobody can make themselves an admin", (await db.user.findUniqueOrThrow({ where: { email: "student2@verblio.test" } })).role === "STUDENT");
await db.user.deleteMany({ where: { name: "Bad Actor" } });
for (const body of [{ birthDate: "1990-01-01" }, { guardianEmail: "me@verblio.test" }]) await fetch(`${base}/api/auth/update-user`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, cookie: who.child }, body: JSON.stringify(body) });
const kid = await db.user.findUniqueOrThrow({ where: { email: "maya-10482@child.invalid" } }); check("a child can't change their age or parent", kid.birthDate !== "1990-01-01" && kid.guardianEmail === "parent@verblio.test");
check("a child waiting for a call can't log in", !(await login("leo-20931@child.invalid")));
await db.guardian.update({ where: { userId: kid.id }, data: { status: "WITHDRAWN" } }); check("a child is out at once when permission ends", (await get("/learn", who.child)).status !== 200 || /NEXT_REDIRECT/.test(await (await get("/learn", who.child)).text())); await db.guardian.update({ where: { userId: kid.id }, data: { status: "ACTIVE" } });
const codes: number[] = []; for (let i = 0; i < 12; i++) codes.push((await fetch(`${base}/api/auth/sign-in/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ email: "student@verblio.test", password: "wrong-password" }) })).status); check("password guessing is slowed down", codes.includes(429), codes);
await db.$executeRawUnsafe('DELETE FROM "RateLimit"');
console.log(`${good} passed, ${bad} failed`); await db.$disconnect(); process.exit(bad ? 1 : 0);
