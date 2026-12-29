import { db } from "@/lib/db";
import { getUser } from "@/lib/session";
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, ""), esc = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, " ");
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser(), { id } = await params; if (!u) return new Response("Please log in", { status: 401 });
  const b = await db.booking.findFirst({ where: { id, OR: [{ studentId: u.id }, { teacher: { userId: u.id } }] }, include: { student: true, teacher: { include: { user: true } } } }); if (!b) return new Response("Not found", { status: 404 });
  const other = u.id === b.studentId ? b.teacher.user.name : b.student.name;
  return new Response(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Verblio//Lessons//EN", "BEGIN:VEVENT", `UID:${b.id}@verblio`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(b.startsAt)}`, `DTEND:${stamp(b.endsAt)}`, `SUMMARY:${esc(`Lesson with ${other}`)}`, `URL:${process.env.BETTER_AUTH_URL}/lessons/${b.id}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="lesson.ics"' } });
}
