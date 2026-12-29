import { settleSession } from "@/modules/payments";
import { verified } from "@/modules/stripe";
/** Stripe calls this when a payment changes. Unsigned or old messages are refused, and repeats do nothing. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 500_000 || !verified(raw, req.headers.get("stripe-signature"))) return new Response("Bad signature", { status: 400 });
  const e = JSON.parse(raw);
  if (["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired"].includes(e.type)) await settleSession(e.data.object);
  return Response.json({ received: true });
}