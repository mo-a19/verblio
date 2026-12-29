import { db } from "@/lib/db";
import { isChildEmail, usernameOf } from "@/lib/age";
import { getSettings } from "./settings";
/** "live" really sends. "test" keeps emails at /dev/mail on a local copy. "off" means nobody receives anything, so sign-up is refused. */
export function emailMode(): "live" | "test" | "off" {
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return "live";
  return process.env.DEV_MAILBOX === "1" ? "test" : "off";
}
/** Sample people have addresses that can't exist. Sending to them would only bounce and hurt the site's sender reputation. */
export const madeUp = (to: string) => /\.(test|invalid|example)$/i.test(to);
/** Every email is recorded first, with the reason if it can't be sent. */
export async function sendEmail(to: string, subject: string, body: string) {
  if (isChildEmail(to)) {
    // Children have no address here, so their emails go to the parent.
    const u = await db.user.findUnique({ where: { email: to } });
    if (!u?.guardianEmail) return;
    body = `This is about ${u.name}'s account (username ${usernameOf(to)}).\n\n${body}\n\nParent page: ${process.env.BETTER_AUTH_URL}/parent`; to = u.guardianEmail;
  }
  const row = await db.emailMessage.create({ data: { to, subject, body } });
  const mode = emailMode(), failed = async (error: string) => { console.error(`Email not sent: ${error}`); await db.emailMessage.update({ where: { id: row.id }, data: { error: error.slice(0, 300) } }); };
  if (mode === "off") return failed("Email isn't set up. Set RESEND_API_KEY and EMAIL_FROM.");
  if (mode === "test" || madeUp(to)) return;
  try {
    const { supportEmail } = await getSettings();
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": row.id },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text: body, ...(supportEmail ? { reply_to: supportEmail } : {}) }),
    });
    // Resend explains what is wrong, for example a domain that isn't verified yet.
    if (!r.ok) return failed(`Resend ${r.status}: ${((await r.json().catch(() => null)) as { message?: string } | null)?.message ?? "no reason given"}`);
    await db.emailMessage.update({ where: { id: row.id }, data: { sentAt: new Date() } });
  } catch (e) { await failed(String(e)); }
}
/** Why the newest email about this account didn't go out, or null when it did. */
export async function lastEmailError(email: string, since = new Date(0)) {
  const to = isChildEmail(email) ? (await db.user.findUnique({ where: { email } }))?.guardianEmail : email;
  return to ? ((await db.emailMessage.findFirst({ where: { to, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } }))?.error ?? null) : null;
}
