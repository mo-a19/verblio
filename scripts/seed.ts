/** Fills the LOCAL database with mock data. Every person here is invented. Run: npm run seed (add "-- --many" for 200 teachers). */
import { randomBytes, randomUUID as id } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
try { process.loadEnvFile(".env"); } catch {}
const demo = process.env.DEMO_SITE === "1", local = /@(127\.0\.0\.1|localhost):/.test(process.env.DATABASE_URL ?? "");
if (!local && !demo) { console.error("Refusing to run: mock data is only for a local database."); process.exit(1); }
const { db } = await import("../src/lib/db"), { hashPassword } = await import("better-auth/crypto");
// A public preview is filled once, and only when nobody has an account there. Nothing is ever wiped.
if (!local && (await db.user.count())) { console.log("The database already has people in it, so no sample data was added."); process.exit(0); }
if (!local && (process.env.DEMO_PASSWORD ?? "").length < 12) { console.error("Set DEMO_PASSWORD (12 or more characters) first."); process.exit(1); }
const loginFile = ".data/demo-login.txt", old = existsSync(loginFile) ? readFileSync(loginFile, "utf8").match(/Password for all: (\S+)/)?.[1] : null, password = process.env.DEMO_PASSWORD ?? (local ? old : null) ?? randomBytes(9).toString("base64url"), hash = await hashPassword(password);
if (local) await db.$executeRawUnsafe('TRUNCATE "User", "EmailMessage", "ContactMessage", "LedgerTransaction", "Competition" CASCADE');
const person = async (name: string, email: string, role: "STUDENT" | "TEACHER" | "ADMIN" | "SUPER_ADMIN", timezone: string) => { const uid = id(); return db.user.create({ data: { id: uid, name, email, role, timezone, emailVerified: true, accounts: { create: { id: id(), accountId: uid, providerId: "credential", password: hash } } } }); };
const admin = await person("Sam Admin", "admin@verblio.test", "SUPER_ADMIN", "Asia/Karachi"), student = await person("Amir Khan", "student@verblio.test", "STUDENT", "Asia/Karachi");
const others = await Promise.all(["Sofia Rossi", "Jon Park", "Hana Tanaka", "Omar Said", "Lea Braun"].map((n, i) => person(n, `student${i + 2}@verblio.test`, "STUDENT", "Europe/London")));
const base = [
  { n: "Lucía Moreno", l: "es", c: "Spain", z: "Europe/Madrid", p: 1800, t: 600, y: 8, h: "Relaxed conversation first, then the grammar you actually tripped over.", s: ["Conversation", "Beginners"] },
  { n: "Kenji Sato", l: "ja", c: "Japan", z: "Asia/Tokyo", p: 2600, t: 900, y: 11, h: "Structured exam preparation with short homework after every lesson.", s: ["Exam preparation", "Business"] },
  { n: "Amina Haddad", l: "ar", c: "Jordan", z: "Asia/Amman", p: 1400, t: 500, y: 6, h: "Spoken Levantine and Modern Standard, kept clearly apart.", s: ["Conversation", "Reading and writing"] },
  { n: "Claude Mercier", l: "fr", c: "France", z: "Europe/Paris", p: 2200, t: 700, y: 14, h: "Pronunciation coaching for people who can read French but freeze speaking it.", s: ["Pronunciation", "Exam preparation"] },
  { n: "Diego Ramos", l: "es", c: "Mexico", z: "America/Mexico_City", p: 1200, t: 400, y: 5, h: "Mexican Spanish through songs, food and football arguments.", s: ["Conversation", "Travel"] },
  { n: "Seo-yeon Park", l: "ko", c: "South Korea", z: "Asia/Seoul", p: 2000, t: 700, y: 7, h: "Hangul in one lesson, real conversations by the fifth.", s: ["Beginners", "Exam preparation"] },
];
const many = process.argv.includes("--many"), list = many ? Array.from({ length: 200 }, (_, i) => ({ ...base[i % 6], n: i < 6 ? base[i].n : `Sample Teacher ${i + 1}`, l: i < 6 ? base[i].l : ["es", "ja", "ar", "fr", "ko", "de", "hi", "en"][i % 8], p: i < 6 ? base[i].p : 800 + ((i * 370) % 4200) })) : base;
const words = ["Clear notes after every lesson, and I finally understand the past tense.", "Patient with beginners. Always starts on time.", "We talked the whole hour, which is what I wanted."];
const teachers: { id: string; offers: { id: string; type: string; durationMinutes: number; priceMinor: number }[] }[] = [];
for (const [i, x] of list.entries()) {
  const u = await person(x.n, i ? `teacher${i + 1}@verblio.test` : "teacher@verblio.test", "TEACHER", x.z);
  teachers.push(await db.teacherProfile.create({ include: { offers: true }, data: { userId: u.id, slug: `${x.n.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}-${i + 1}`, headline: x.h, art: i % 6, country: x.c, yearsExperience: x.y, status: "APPROVED", interviewedAt: new Date(), checkedAt: new Date(), checkNote: "Mock data. No real check was made.", specialties: x.s, hourlyMinor: x.p, hourlyCurrency: "USD", minNoticeHours: i === 0 ? 0 : 12, autoAccept: i !== 3, bufferMinutes: i % 2 ? 15 : 0,
    bio: `I've taught for ${x.y} years, online and in the classroom. My students are mostly adults who want to use the language, not just study it.\n\nThis is a sample profile with invented details.`, methodology: "We start with five minutes of small talk, then one topic you choose. I write corrections as you speak and go through them at the end.",
    languages: { create: [{ code: x.l, relation: "TEACHES" }, { code: x.l, relation: "NATIVE" }, ...(x.l === "en" ? [] : [{ code: "en", relation: "SPEAKS" as const }])] }, credentials: { create: [{ title: "Language teaching certificate", issuer: "Sample Institute", year: 2018, checked: true }] },
    offers: { create: [{ type: "TRIAL", durationMinutes: 30, priceMinor: x.t, currency: "USD" }, { type: "REGULAR", durationMinutes: 60, priceMinor: x.p, currency: "USD" }] }, rules: { create: [1, 2, 3, 4, 5, ...(i % 3 ? [6] : [])].flatMap((weekday) => [{ weekday, startMinute: 540, endMinute: 780, timezone: x.z }, { weekday, startMinute: 900, endMinute: 1260, timezone: x.z }]) } } }));
}
const lesson = (t: (typeof teachers)[number], studentId: string, startsAt: Date, status: "CONFIRMED" | "COMPLETED", type: "TRIAL" | "REGULAR" = "REGULAR") => { const o = t.offers.find((x) => x.type === type)!, endsAt = new Date(+startsAt + o.durationMinutes * 6e4); return db.booking.create({ data: { studentId, teacherId: t.id, offerId: o.id, type, startsAt, endsAt, blockedUntil: endsAt, status, priceMinor: o.priceMinor, currency: "USD", commissionBps: 2000, cancelHours: 24, idempotencyKey: id(), createdAt: status === "COMPLETED" ? new Date(+startsAt - 2 * 864e5) : new Date(), events: { create: { toStatus: status, reason: "Mock data" } } } }); };
const hour = 36e5, now = Math.floor(Date.now() / hour) * hour;
for (const [i, t] of teachers.slice(0, 6).entries()) { let sum = 0; for (let k = 0; k < 3; k++) { const s = others[(i + k) % 5].id, b = await lesson(t, s, new Date(now - (4 + k * 9 + i) * 24 * hour - i * 2 * hour), "COMPLETED"), rating = k === i % 3 ? 4 : 5; sum += rating; await db.review.create({ data: { bookingId: b.id, studentId: s, teacherId: t.id, rating, body: words[k] } }); } await db.teacherProfile.update({ where: { id: t.id }, data: { ratingAvg: sum / 3, ratingCount: 3, lessonsCompleted: 3 } }); }
await lesson(teachers[0], student.id, new Date(now - 6 * 24 * hour + 3 * hour), "COMPLETED");
await db.teacherProfile.update({ where: { id: teachers[0].id }, data: { lessonsCompleted: { increment: 1 } } });
await lesson(teachers[0], student.id, new Date(Math.floor(Date.now() / 6e4) * 6e4 + 5 * 6e4), "CONFIRMED");
await lesson(teachers[1], student.id, new Date(now + 3 * 24 * hour), "CONFIRMED", "TRIAL");
await lesson(teachers[0], others[0].id, new Date(now + 26 * hour), "CONFIRMED");
await db.favourite.createMany({ data: [{ userId: student.id, teacherId: teachers[0].id }, { userId: student.id, teacherId: teachers[2].id }] });
const applicant = await person("Priya Nair", "applicant@verblio.test", "TEACHER", "Asia/Kolkata");
await db.teacherProfile.create({ data: { userId: applicant.id, slug: "priya-nair-sample", status: "SUBMITTED", submittedAt: new Date(), headline: "Hindi for families, travel and film lovers.", bio: "I grew up in Delhi and have taught Hindi to adults for four years. This is a sample application.", country: "India", yearsExperience: 4, specialties: ["Travel"], hourlyMinor: 1500, hourlyCurrency: "USD", languages: { create: [{ code: "hi", relation: "TEACHES" }, { code: "hi", relation: "NATIVE" }] }, offers: { create: { type: "REGULAR", durationMinutes: 60, priceMinor: 1500, currency: "USD" } }, rules: { create: { weekday: 1, startMinute: 600, endMinute: 1080, timezone: "Asia/Kolkata" } }, credentials: { create: { title: "Diploma in education", issuer: "Sample College", year: 2020 } } } });
const kid = async (name: string, user: string, years: number, g: object) => { const k = await person(name, `${user}@child.invalid`, "STUDENT", "Europe/London"); await db.user.update({ where: { id: k.id }, data: { birthDate: `${new Date().getUTCFullYear() - years}-01-01`, guardianEmail: "parent@verblio.test", emailVerified: "callCheckedAt" in g, guardian: { create: { name: "Pat Sample", relationship: "Parent", method: "EMAIL_LINK", noticeVersion: "mock", agreedAt: new Date(), status: "AGREED", ...g } } } }); return k; };
const maya = await kid("Maya", "maya-10482", 10, { status: "ACTIVE", callCheckedAt: new Date() });
await kid("Leo", "leo-20931", 9, { phone: "555 0100, after 5 pm" });
await lesson(teachers[2], maya.id, new Date(now + 4 * 24 * hour), "CONFIRMED");
await (await import("../src/modules/samples")).showSamples(admin.id);
await (await import("./seed-community")).fill({ admin, student, others, teachers, child: maya, now });
mkdirSync(".data", { recursive: true });
if (local && !process.env.DEMO_PASSWORD) writeFileSync(loginFile, `Verblio demo logins. Local mock data only.\nStudent: student@verblio.test\nChild (10): maya-10482, parent's email parent@verblio.test\nTeacher: teacher@verblio.test\nNew teacher waiting for review: applicant@verblio.test\nSuper admin: ${admin.email}\nPassword for all: ${password}\n`);
console.log(`Mock data ready: ${teachers.length} teachers. ${local ? `Logins are in ${loginFile}` : "Log in with the DEMO_PASSWORD you set"}`);
await db.$disconnect();
