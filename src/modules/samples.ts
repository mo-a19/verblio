import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
/** Ready-made courses, so a new site doesn't look empty. A super admin adds and hides them at /admin/courses.
 *  They belong to one sample teacher who can't log in. Hiding keeps the courses, because people may have joined them. */
export const SAMPLE_EMAIL = "samples@verblio.invalid";
type Quiz = { q: string; options: string[]; answer: number }[];
export const SAMPLES: { slug: string; title: string; summary: string; languageCode: string; level: string; category: string; priceMinor: number; lessons: [string, string, Quiz][] }[] = [
  { slug: "english-small-talk", title: "English small talk at work", summary: "Start a chat, keep it going and leave politely.", languageCode: "en", level: "A2", category: "Business", priceMinor: 0, lessons: [
    ["Start the chat", "How's your week going?\nDid you have a good weekend?\nHave you been here long?\n\nAsk one question, then listen. Say each question aloud twice.", [{ q: "It's Monday morning. Which question fits best?", options: ["Did you have a good weekend?", "How much do you earn?"], answer: 0 }]],
    ["Keep it going", "Really? What was that like?\nThat sounds fun. How did you get into it?\n\nRepeat one word you heard, then ask about it.\n\nA: I went hiking.\nB: Hiking? Where did you go?", [{ q: "A colleague says: I went hiking. What keeps the chat going?", options: ["OK.", "Hiking? Where did you go?", "I don't like hiking."], answer: 1 }]],
    ["Leave politely", "It was nice talking to you.\nI should get back to work. See you later!\n\nPractise the whole chat, from first question to goodbye.", []]] },
  { slug: "german-numbers-and-times", title: "German numbers, days and times", summary: "Count, name the days and say when you'll meet.", languageCode: "de", level: "A1", category: "Beginners", priceMinor: 0, lessons: [
    ["Count to twelve", "eins, zwei, drei: one, two, three\nvier, fünf, sechs: four, five, six\nsieben, acht, neun: seven, eight, nine\nzehn, elf, zwölf: ten, eleven, twelve", [{ q: "What is sieben?", options: ["Six", "Seven", "Nine"], answer: 1 }]],
    ["Days of the week", "Montag: Monday\nDienstag: Tuesday\nMittwoch: Wednesday\nDonnerstag: Thursday\nFreitag: Friday\nSamstag: Saturday\nSonntag: Sunday\n\nOn Monday is am Montag.", [{ q: "Which day is Mittwoch?", options: ["Monday", "Wednesday", "Friday"], answer: 1 }]],
    ["Say the time", "Es ist drei Uhr: it's three o'clock\nUm drei Uhr: at three o'clock\nHalb vier: half past three\n\nTake care with halb. It counts towards the next hour.", [{ q: "What time is halb vier?", options: ["3:30", "4:30"], answer: 0 }]]] },
  { slug: "italian-at-the-table", title: "Italian at the table", summary: "Book a table, order and ask for the bill.", languageCode: "it", level: "A1", category: "Travel", priceMinor: 1200, lessons: [
    ["Ask for a table", "Buonasera: good evening\nUn tavolo per due, per favore: a table for two, please\nHo una prenotazione: I have a reservation", [{ q: "What does un tavolo per due mean?", options: ["A table for two", "Two tables"], answer: 0 }]],
    ["Order your meal", "Vorrei: I would like\nVorrei la pasta, per favore: I'd like the pasta, please\nDa bere, acqua naturale: to drink, still water", [{ q: "What is the polite way to order?", options: ["Vorrei la pasta, per favore", "Buonasera la pasta"], answer: 0 }]],
    ["Ask for the bill", "Il conto, per favore: the bill, please\nEra tutto buonissimo: everything was delicious\nGrazie, arrivederci: thank you, goodbye", []]] },
  { slug: "korean-read-hangul", title: "Read your first Korean words", summary: "Learn how Hangul letters join into blocks.", languageCode: "ko", level: "A1", category: "Reading and writing", priceMinor: 0, lessons: [
    ["Three vowels", "ㅏ sounds like a in father\nㅗ sounds close to o in go\nㅣ sounds like ee in see\n\nWrite each one five times and say it aloud.", [{ q: "Which letter sounds like ee in see?", options: ["ㅏ", "ㅗ", "ㅣ"], answer: 2 }]],
    ["Build a block", "ㄴ is n, and ㅁ is m.\n\nㄴ + ㅏ = 나 (na)\nㅁ + ㅗ = 모 (mo)\n\nA tall vowel stands on the right. A wide vowel goes below.", [{ q: "How do you read 나?", options: ["na", "mo", "ni"], answer: 0 }]],
    ["Read real words", "나무 (namu): tree\n나비 (nabi): butterfly\n\nㅜ sounds like oo in moon, and ㅂ is close to b.", [{ q: "What does 나무 mean?", options: ["Butterfly", "Tree"], answer: 1 }]]] },
  { slug: "urdu-greetings", title: "Urdu greetings and introductions", summary: "Greet people, ask their name and say yours.", languageCode: "ur", level: "A1", category: "Conversation", priceMinor: 0, lessons: [
    ["Say hello", "السلام علیکم (assalam-o-alaikum): the usual greeting\nوعلیکم السلام (wa-alaikum assalam): the reply\nشکریہ (shukriya): thank you", [{ q: "Someone says assalam-o-alaikum. What do you answer?", options: ["Shukriya", "Wa-alaikum assalam"], answer: 1 }]],
    ["Names", "آپ کا نام کیا ہے؟ (aap ka naam kya hai?): what is your name?\nمیرا نام علی ہے (mera naam Ali hai): my name is Ali", [{ q: "What does mera naam mean?", options: ["My name", "Your name"], answer: 0 }]],
    ["How are you?", "آپ کیسے ہیں؟ (aap kaise hain?): how are you? (to a man)\nآپ کیسی ہیں؟ (aap kaisi hain?): how are you? (to a woman)\nمیں ٹھیک ہوں (main theek hoon): I'm fine", []]] },
  { slug: "spanish-ser-estar", title: "Spanish: ser or estar?", summary: "Two verbs for to be, and how to choose.", languageCode: "es", level: "A2", category: "Grammar", priceMinor: 1500, lessons: [
    ["When to use ser", "Use ser for who or what something is.\n\nSoy profesora: I'm a teacher\nSomos de México: we're from Mexico\nLa mesa es de madera: the table is made of wood", [{ q: "Complete: ___ de México.", options: ["Estamos", "Somos"], answer: 1 }]],
    ["When to use estar", "Use estar for where something is and how someone feels.\n\nEstoy en casa: I'm at home\nEstá cansada: she's tired", [{ q: "Complete: ___ en casa.", options: ["Estoy", "Soy"], answer: 0 }]],
    ["Same word, new meaning", "Es aburrido: he's boring\nEstá aburrido: he's bored\n\nWrite two sentences about yourself, one with each verb.", [{ q: "How do you say he's bored?", options: ["Es aburrido", "Está aburrido"], answer: 1 }]]] },
];
export const showSamples = (actorId: string) => db.$transaction(async (tx) => {
  const currency = (await tx.currency.findFirstOrThrow({ where: { isMain: true } })).code, id = randomUUID();
  const u = await tx.user.upsert({ where: { email: SAMPLE_EMAIL }, update: {}, create: { id, name: "Verblio Team", email: SAMPLE_EMAIL, role: "TEACHER", emailVerified: true } });
  const t = await tx.teacherProfile.upsert({ where: { userId: u.id }, update: { status: "APPROVED" }, create: { userId: u.id, slug: "verblio-team", status: "APPROVED", headline: "Short courses for beginners.", bio: "Courses written by the Verblio team." } });
  for (const { lessons, ...c } of SAMPLES) if (!(await tx.course.findUnique({ where: { slug: c.slug } }))) await tx.course.create({ data: { ...c, currency, teacherId: t.id, status: "PUBLISHED", publishedAt: new Date(), lessons: { create: lessons.map(([title, body, quiz], i) => ({ position: i + 1, title, body, quiz })) } } });
  await tx.auditLog.create({ data: { actorId, action: "samples.show", targetType: "Course", targetId: t.id } });
});
export const hideSamples = (actorId: string) => db.$transaction(async (tx) => {
  await tx.teacherProfile.updateMany({ where: { user: { email: SAMPLE_EMAIL } }, data: { status: "SUSPENDED" } });
  await tx.auditLog.create({ data: { actorId, action: "samples.hide", targetType: "Course", targetId: SAMPLE_EMAIL } });
});
