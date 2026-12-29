"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { run, type State } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { getSettings } from "@/modules/settings";
import { sendEmail } from "@/modules/email";
export async function contactAction(_: State, d: FormData) {
  return run(async () => {
    if (d.get("website")) return "Thanks. We've got your message.";
    const v = z.object({ name: z.string().trim().min(1, "Please tell us your name.").max(80), email: z.email("Please check your email address."), message: z.string().trim().min(10, "Please write a little more.").max(3000) }).parse(Object.fromEntries(d));
    if ((await db.contactMessage.count({ where: { createdAt: { gt: new Date(Date.now() - 36e5) }, email: v.email } })) >= 3) throw new UserError("We already have your messages and will reply soon.");
    await db.contactMessage.create({ data: v });
    const s = await getSettings(); if (s.supportEmail) await sendEmail(s.supportEmail, "New contact message", `${v.name} (${v.email}) wrote:\n\n${v.message}`);
    return "Thanks. We've got your message.";
  });
}
