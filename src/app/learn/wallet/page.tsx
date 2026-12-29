import type { Metadata } from "next";
import { db } from "@/lib/db";
import { isMinor } from "@/lib/age";
import { money } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { at } from "@/lib/time";
import { balances, student } from "@/modules/ledger";
import { enabledCurrencies } from "@/modules/settings";
import { practice } from "@/modules/stripe";
import { addCredit, askParent } from "@/app/actions/pay";
import { Form } from "@/components/form";
import { Pretend } from "@/components/ui";
export const metadata: Metadata = { title: "Credit" };
const NAME: Record<string, string> = { payment: "Card payment", hold: "Lesson booked", release: "Credit returned", course: "Course", refund: "Refunded to card", "refund-undo": "Refund undone", adjust: "Changed by our team" };
export default async function Wallet() {
  const u = await requireUser("STUDENT"), account = student(u.id);
  const [has, rows, cur] = await Promise.all([balances(account), db.ledgerEntry.findMany({ where: { account }, include: { transaction: true }, orderBy: { transaction: { createdAt: "desc" } }, take: 100 }), enabledCurrencies()]);
  return <div className="dash"><div className="st" style={{ gap: 26 }}><div className="st" style={{ gap: 6 }}><p className="mut">Your credit</p>{has.length ? has.map((b) => <b key={b.currency} className="num big">{money(b.minor, b.currency)}</b>) : <b className="num big">{money(0, cur[0].code)}</b>}</div>
    <div className="st"><h2>History</h2>{rows.length ? <div className="lines">{rows.map((r) => <div key={r.id}><span>{NAME[r.transaction.type] ?? r.transaction.type}<br /><span className="mut sm">{at(r.transaction.createdAt, u.timezone).toFormat("d LLL yyyy")}{r.transaction.type === "course" || r.transaction.type === "release" ? `, ${r.transaction.note}` : ""}</span></span><b>{r.amountMinor > 0 ? "+" : "−"}{money(Math.abs(r.amountMinor), r.currency)}</b></div>)}</div> : <p className="mut">Nothing yet.</p>}</div></div>
    <div className="panel st" style={{ alignSelf: "start" }}><h2>Add credit</h2>{isMinor(u) ? <><p>Your parent adds credit on their parent page.</p><Form action={askParent} submit="Ask my parent" /></> : <><p className="mut">Use it for any lesson or course. It doesn't expire.</p><Form action={addCredit} submit="Continue to payment"><div className="grid2"><label>Amount<input type="number" name="amount" min={1} max={2000} step="0.01" defaultValue={25} required /></label><label>Currency<select name="currency">{cur.map((c) => <option key={c.code}>{c.code}</option>)}</select></label></div></Form></>}<Pretend on={practice()} /></div></div>;
}