import { db } from "@/lib/db";
import { fromMinor } from "@/lib/money";
import { getUser } from "@/lib/session";
import { isAdmin } from "@/modules/bookings";
import { csv } from "@/lib/csv";
export async function GET() {
  const u = await getUser(); if (!u || !isAdmin(u)) return new Response("Not found", { status: 404 });
  const list = await db.ledgerEntry.findMany({ include: { transaction: true }, orderBy: { transaction: { createdAt: "desc" } }, take: 50_000 });
  await db.auditLog.create({ data: { actorId: u.id, action: "ledger.export", targetType: "Ledger", after: { rows: list.length } } });
  return csv("ledger.csv", [["Time (UTC)", "Transaction", "Type", "Account", "Amount", "Currency", "Note"], ...list.map((e) => [e.transaction.createdAt.toISOString(), e.transactionId, e.transaction.type, e.account, fromMinor(e.amountMinor, e.currency), e.currency, e.transaction.note ?? ""])]);
}