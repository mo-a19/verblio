import type { BookingStatus } from "@/generated/prisma/client";
const COLORS = ["#E0F4F2", "#FDF0DA", "#E5EAF0"];
export function Face({ name, photoId }: { name: string; art?: number | null; photoId?: string | null }) {
  if (photoId) return <img src={`/api/v1/files/${photoId}`} alt={name} />;
  const n = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  return <span className="initials" style={{ background: COLORS[n % COLORS.length] }} aria-hidden="true">{name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>;
}
export const STATUS: Record<BookingStatus, [string, string]> = {
  HELD: ["Held for checkout", "wait"], EXPIRED: ["Hold expired", ""], PENDING_APPROVAL: ["Waiting for teacher", "wait"], DECLINED: ["Declined", "bad"], CONFIRMED: ["Confirmed", "good"],
  IN_PROGRESS: ["In progress", "good"], COMPLETED: ["Completed", "good"], CANCELLED: ["Cancelled", "bad"], RESCHEDULED: ["Moved", ""], NO_SHOW: ["Missed", "bad"],
};
export const Status = ({ s }: { s: BookingStatus }) => <span className={`pill ${STATUS[s][1]}`}>{STATUS[s][0]}</span>;
export const Stars = ({ avg, count }: { avg: number; count: number }) => (count ? <span><b>★ {avg.toFixed(1)}</b> <span className="mut">({count} {count === 1 ? "review" : "reviews"})</span></span> : <span className="mut">New teacher</span>);
/** The approved mark with the wordmark set live in Manrope. Artwork is unchanged from docs/brand; the box is slightly taller so the tail is not cut off. */
export function Logo({ name }: { name: string }) {
  return <><svg viewBox="4 12 123 124" aria-hidden="true"><g transform="translate(10 12)" fill="none" strokeLinecap="round"><path d="M18 12 H91 Q111 12 111 32 V75 Q111 95 91 95 H62 L42 113 V95 H18 Q0 95 0 75 V32 Q0 12 18 12Z" stroke="#32B8AA" strokeWidth="12" strokeLinejoin="round" /><path d="M38 43 Q57 26 79 40 L96 52 Q102 57 97 64 Q93 70 86 66 L70 57 Q57 49 47 59" stroke="#F4B860" strokeWidth="11" /><path d="M36 72 Q53 56 70 66 L84 74" stroke="#32B8AA" strokeWidth="9" /></g></svg><span>{name.toLowerCase()}<i>.</i></span></>;
}
/** Shown wherever money appears while no real card can be charged. */
export const Pretend = ({ on }: { on: boolean }) => (on ? <p className="note sm">Test mode. No real money is used.</p> : null);
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="st" style={{ padding: "32px 0", justifyItems: "start" }}><h3>{title}</h3>{children}</div>;
}
