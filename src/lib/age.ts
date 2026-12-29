/** Under-18s have no email of their own here. They log in with a username, stored as username@child.invalid, and every email goes to their parent. */
export const CHILD_DOMAIN = "@child.invalid", MIN_AGE = 7;
export const isChildEmail = (e: string) => e.toLowerCase().endsWith(CHILD_DOMAIN);
export const loginId = (v: string) => { const t = v.trim().toLowerCase(); return t.includes("@") ? t : `${t}${CHILD_DOMAIN}`; };
export const usernameOf = (email: string) => email.slice(0, -CHILD_DOMAIN.length);
/** Age in whole years from "YYYY-MM-DD", or null when that isn't a real past date. */
export function ageOn(birth: string | null | undefined, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth ?? ""); if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number), real = new Date(Date.UTC(y, mo - 1, d));
  if (real.getUTCMonth() !== mo - 1 || real.getUTCDate() !== d || real > now || y < 1900) return null;
  const before = now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d);
  return now.getUTCFullYear() - y - (before ? 1 : 0);
}
export const isMinor = (u: { birthDate: string | null }) => { const a = ageOn(u.birthDate); return a !== null && a < 18; };
