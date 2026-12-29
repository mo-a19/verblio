import { createHmac, timingSafeEqual } from "node:crypto";
/** The only file that talks to Stripe. Card details are typed on Stripe's own page and never reach this site. */
export class StripeRefused extends Error {}
const key = () => process.env.STRIPE_SECRET_KEY ?? "";
/** "stripe" needs keys. "test" pretends to pay and must be switched on by hand. Live keys need a second, deliberate switch. */
export function paymentMode(): "stripe" | "test" | "off" {
  if (key()) return key().includes("_live_") && process.env.PAYMENTS_LIVE !== "1" ? "off" : "stripe";
  return process.env.TEST_PAYMENTS === "1" ? "test" : "off";
}
/** True while no real money can move. */
export const pretend = () => paymentMode() !== "stripe" || !key().includes("_live_");
/** True for the built-in practice payments, which don't use Stripe. Public pages say so only then. With a Stripe test key only the admin pages mention it. */
export const practice = () => paymentMode() !== "stripe";
async function call(path: string, body?: Record<string, string>, idempotencyKey?: string) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method: body ? "POST" : "GET", signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${key()}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) }, body: body ? new URLSearchParams(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status >= 400 && r.status < 500 && r.status !== 409 && r.status !== 429) throw new StripeRefused(j?.error?.message ?? `Stripe returned ${r.status}`);
  if (!r.ok) throw new Error(`Stripe returned ${r.status}`);
  return j;
}
export type Session = { id: string; url: string | null; payment_status: string; status: string; amount_total: number; currency: string; payment_intent: string | null; client_reference_id: string | null };
export const createCheckout = (p: { id: string; amountMinor: number; currency: string; label: string; back: string }): Promise<Session> => call("checkout/sessions", {
  mode: "payment", client_reference_id: p.id, "metadata[payment]": p.id, success_url: p.back, cancel_url: p.back, "payment_method_types[0]": "card",
  "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": p.currency.toLowerCase(), "line_items[0][price_data][unit_amount]": String(p.amountMinor), "line_items[0][price_data][product_data][name]": p.label,
}, `pay-${p.id}`);
export const getCheckout = (id: string): Promise<Session> => call(`checkout/sessions/${encodeURIComponent(id)}`);
/** Asks Stripe whether the key works. Moves no money. */
export const checkKey = (): Promise<{ livemode: boolean }> => call("balance");
export const refundCard = (refundId: string, intent: string, amountMinor: number) => call("refunds", { payment_intent: intent, amount: String(amountMinor) }, `refund-${refundId}`);
/** Checks that a webhook really comes from Stripe and is recent. */
export function verified(raw: string, header: string | null, secret = process.env.STRIPE_WEBHOOK_SECRET ?? "", now = Date.now()) {
  const parts = (header ?? "").split(",").map((p) => p.split("=")), t = parts.find(([k]) => k === "t")?.[1];
  if (!secret || !t || !(Math.abs(now / 1000 - Number(t)) < 300)) return false;
  const want = createHmac("sha256", secret).update(`${t}.${raw}`).digest();
  return parts.some(([k, v]) => { const got = k === "v1" ? Buffer.from(v ?? "", "hex") : null; return got?.length === want.length && timingSafeEqual(got, want); });
}
