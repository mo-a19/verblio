/** Mock courses, credit, messages, notes and competitions. Called by seed.ts. Everything goes through the real rules. */
import { db } from "../src/lib/db";
import * as L from "../src/modules/ledger";
import * as K from "../src/modules/courses";
import * as M from "../src/modules/chats";
import * as C from "../src/modules/competitions";
import * as G from "../src/modules/progress";
type Id = { id: string };
type Quiz = { q: string; options: string[]; answer: number }[];
const COURSES: { t: number; title: string; summary: string; languageCode: string; level: string; category: string; price: number; lessons: [string, string, Quiz][] }[] = [
  { t: 0, title: "Spanish: your first conversation", summary: "Greet people, say who you are and order a coffee.", languageCode: "es", level: "A1", category: "Beginners", price: 1500, lessons: [
    ["Hello and goodbye", "Hola: hello\nBuenos días: good morning\nBuenas tardes: good afternoon\nBuenas noches: good evening, good night\nAdiós: goodbye\nHasta luego: see you later\n\nSay each one aloud three times. In Spanish the h in hola is silent.", [{ q: "It's 9 in the morning. What do you say?", options: ["Buenas noches", "Buenos días", "Adiós"], answer: 1 }, { q: "How do you say the h in hola?", options: ["Like an English h", "You don't say it"], answer: 1 }]],
    ["Say who you are", "Me llamo Ana: my name is Ana\nSoy de Pakistán: I'm from Pakistan\nMucho gusto: nice to meet you\n\nIntroduce yourself in three sentences, out loud.", [{ q: "Me llamo means…", options: ["My name is", "I'm from", "See you later"], answer: 0 }]],
    ["Order a coffee", "Un café, por favor: a coffee, please\nLa cuenta, por favor: the bill, please\nGracias: thank you\n\nPractise the whole visit from hello to goodbye.", []]] },
  { t: 3, title: "French sounds that trip you up", summary: "Hear and say the vowels English doesn't have.", languageCode: "fr", level: "B1", category: "Pronunciation", price: 1900, lessons: [
    ["U and ou", "Tu has a sound English doesn't have. Say ee, keep your tongue still, and round your lips.\n\nTout uses a sound close to the one in the English word soup.\n\nCompare: tu, tout. Rue, roue.", [{ q: "Which word has the same vowel as tu?", options: ["Roue", "Rue"], answer: 1 }]],
    ["Letters you don't say", "Many final consonants are silent: petit, vous, trop.\n\nThe letters c, r, f and l are often pronounced at the end: avec, hiver, neuf, avril.", [{ q: "Is the final t in petit pronounced when you say it on its own?", options: ["Yes", "No"], answer: 1 }]]] },
  { t: 1, title: "Japanese for a first trip", summary: "Polite phrases for shops, trains and restaurants.", languageCode: "ja", level: "A1", category: "Travel", price: 0, lessons: [
    ["Please and thank you", "Sumimasen: excuse me\nArigatō gozaimasu: thank you very much\nOnegai shimasu: please\nKore o kudasai: this one, please\n\nPoint at something near you and ask for it.", [{ q: "You want to buy the thing you're pointing at. What do you say?", options: ["Kore o kudasai", "Sumimasen"], answer: 0 }]],
    ["Find your train", "Eki wa doko desu ka: where is the station?\nTōkyō eki made: to Tokyo station\n\nAsk for a place you want to visit.", []]] },
];
export async function fill({ admin, student, others, teachers, child, now }: { admin: Id; student: Id; others: Id[]; teachers: Id[]; child: Id; now: number }) {
  const day = 864e5;
  const credit = (u: string, n: number) => db.$transaction(async (tx) => { const p = await tx.payment.create({ data: { userId: u, amountMinor: n, currency: "USD", provider: "test", status: "PAID", paidAt: new Date() } }); await L.post(tx, `pay:${p.id}`, "payment", "USD", [[L.OUTSIDE, -n], [L.student(u), n]], "Mock data"); });
  await credit(student.id, 6000); await credit(child.id, 2500); for (const o of others) await credit(o.id, 4000);
  const live: Id[] = [], all = [...COURSES, { ...COURSES[0], t: 4, title: "Mexican Spanish through songs", summary: "Everyday words from songs you already know.", level: "A2", category: "Conversation" }];
  for (const [i, c] of all.entries()) {
    const own = teachers[c.t].id, row = await K.saveCourse(own, null, { title: c.title, summary: c.summary, description: "This is a sample course.", languageCode: c.languageCode, level: c.level, category: c.category, priceMinor: c.price, currency: "USD" });
    for (const [title, body, quiz] of c.lessons) await K.saveLesson(own, row.id, null, { title, body, videoUrl: "", quiz });
    await K.submitCourse(own, row.id); if (i < 3) { await K.decideCourse(admin.id, row.id, true, ""); live.push(row); }
  }
  const parts = (courseId: string) => db.courseLesson.findMany({ where: { courseId }, orderBy: { position: "asc" } });
  await K.enrol(student.id, live[0].id); await K.completeLesson(student.id, (await parts(live[0].id))[0].id, [1, 1]);
  await K.enrol(others[0].id, live[2].id); for (const l of await parts(live[2].id)) await K.completeLesson(others[0].id, l.id, [0]);
  const past = await db.booking.findMany({ where: { status: "COMPLETED" }, include: { teacher: true }, orderBy: { startsAt: "asc" } });
  for (const [i, b] of past.entries()) if (b.studentId === student.id || i % 2) await G.evaluate(b.teacher.userId, b.id, { speaking: 3 + (i % 2), listening: 3, vocabulary: 2 + (i % 3), grammar: 2 + (i % 2), pronunciation: 4, strengths: "You kept talking even when a word was missing. That's the hardest part.", nextSteps: "Use the past tense in five sentences about your weekend." });
  const first = await db.teacherProfile.findUniqueOrThrow({ where: { id: teachers[0].id } }), me = { id: student.id, role: "STUDENT" }, chat = await M.openChat(me, first.id);
  await M.sendMessage(me, chat.id, "Hi Lucía! Can we talk about food in our next lesson?"); await M.sendMessage({ id: first.userId, role: "TEACHER" }, chat.id, "Of course. Think of your favourite dish and how you'd explain it.");
  await db.user.updateMany({ where: { id: { in: [student.id, ...others.map((o) => o.id)] } }, data: { onBoard: true } });
  const cup = (title: string, days: number) => C.createCompetition(admin.id, { title, description: "Three minutes each on an everyday topic, then questions from the group.\n\nThis is a sample competition.", languageCode: "es", prize: "Champion badge", maxEntries: 16, closesAt: new Date(now + days * day), startsAt: new Date(now + (days + 2) * day) });
  const next = await cup("New Year Spanish Cup", 12); for (const o of others.slice(0, 3)) await C.joinCompetition(o.id, next.id);
  const last = await cup("Autumn Spanish Cup", 1); for (const o of others) await C.joinCompetition(o.id, last.id);
  await db.competition.update({ where: { id: last.id }, data: { closesAt: new Date(now - 30 * day), startsAt: new Date(now - 28 * day) } });
  for (let round = 1; round <= 2; round++) {
    await C.drawRound(admin.id, last.id, new Date(now + 40 * day), [teachers[0].id, teachers[4].id]);
    await db.match.updateMany({ where: { competitionId: last.id, round }, data: { startsAt: new Date(now - (28 - round) * day) } });
    for (const m of await db.match.findMany({ where: { competitionId: last.id, round }, include: { seats: true, judge: true } })) await C.scoreMatch(m.judge.userId, m.id, Object.fromEntries(m.seats.map((s, i) => [s.entryId, { fluency: 5 - i, accuracy: 4, vocabulary: 4, content: 4 }])));
  }
  await db.availabilityException.deleteMany({ where: { startsAt: { gt: new Date(now + 39 * day) } } }); await db.emailMessage.deleteMany();
}
