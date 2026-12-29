import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
/** Everything the client can change. Defaults apply until a value is saved. Bookings copy the terms they were made under. */
export const settingsSchema = z.object({
  brandName: z.string().trim().min(1).max(30).default("Verblio"),
  tagline: z.string().trim().min(1).max(60).default("Learn. Speak. Connect. Grow."),
  supportEmail: z.union([z.literal(""), z.email()]).default(""),
  commissionPercent: z.coerce.number().min(0).max(60).default(20),
  trialCommissionPercent: z.coerce.number().min(0).max(60).default(0),
  cancelHours: z.coerce.number().int().min(1).max(168).default(24),
  holdMinutes: z.coerce.number().int().min(10).max(60).default(15),
  approvalHours: z.coerce.number().int().min(1).max(72).default(24),
  maxTrials: z.coerce.number().int().min(1).max(20).default(3),
  callParentUnder13: z.enum(["yes", "no"]).default("yes"),
  payoutWaitHours: z.coerce.number().int().min(0).max(720).default(48),
  refundDays: z.coerce.number().int().min(0).max(180).default(14),
  adminRefundLimit: z.coerce.number().min(0).max(100_000).default(100),
});
export type Settings = z.infer<typeof settingsSchema>;
export async function getSettings(d: Pick<Tx, "setting"> = db): Promise<Settings> {
  const rows = await d.setting.findMany();
  return settingsSchema.parse(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}
export async function saveSettings(actorId: string, input: unknown) {
  const next = settingsSchema.parse(input), before = await getSettings();
  await db.$transaction([
    ...Object.entries(next).map(([key, value]) => db.setting.upsert({ where: { key }, create: { key, value }, update: { value } })),
    db.auditLog.create({ data: { actorId, action: "settings.update", targetType: "Settings", before, after: next } }),
  ]);
}
export const enabledCurrencies = () => db.currency.findMany({ where: { enabled: true }, orderBy: [{ isMain: "desc" }, { code: "asc" }] });
export async function saveCurrencies(actorId: string, main: string, enabled: string[]) {
  const all = await db.currency.findMany(), on = [...new Set([...enabled, main])].filter((c) => all.some((a) => a.code === c));
  if (!on.includes(main)) throw new UserError("Choose a main currency from the list.");
  await db.$transaction(async (tx) => {
    await tx.currency.updateMany({ data: { isMain: false } });
    await tx.currency.updateMany({ where: { code: { in: on } }, data: { enabled: true } });
    await tx.currency.updateMany({ where: { code: { notIn: on } }, data: { enabled: false } });
    await tx.currency.update({ where: { code: main }, data: { isMain: true } });
    await tx.auditLog.create({ data: { actorId, action: "currency.update", targetType: "Currency", before: all, after: { main, enabled: on } } });
  });
}
