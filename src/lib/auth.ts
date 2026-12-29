import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { db } from "./db";
import { z } from "zod";
import { validZone } from "./time";
import { ageOn, isChildEmail, MIN_AGE } from "./age";
import { askGuardian } from "@/modules/children";
import { emailMode, lastEmailError, sendEmail } from "@/modules/email";

const slugOf = (name: string) => `${name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "teacher"}-${crypto.randomUUID().slice(0, 6)}`;
const refuse = (message: string) => { throw new APIError("BAD_REQUEST", { message }); };
const notSent = (message: string) => new APIError("SERVICE_UNAVAILABLE", { code: "EMAIL_NOT_SENT", message });
/** Age rules are decided here, on the server, whatever the form sent. */
function ageRules(u: Record<string, unknown> & { email: string }) {
  const age = ageOn(String(u.birthDate ?? ""));
  if (age === null) return refuse("Please enter your date of birth.");
  if (age < MIN_AGE) return refuse(`Students need to be at least ${MIN_AGE}.`);
  if (age >= 18) { if (isChildEmail(u.email)) refuse("Please use your own email address."); return { guardianEmail: null }; }
  if (u.wantsToTeach) return refuse("Teachers need to be 18 or over.");
  const g = z.email().safeParse(String(u.guardianEmail ?? "").trim().toLowerCase());
  if (!g.success || isChildEmail(g.data)) return refuse("Please enter your parent's or guardian's email.");
  if (!isChildEmail(u.email)) return refuse("Please use the student form.");
  return { guardianEmail: g.data };
}
export const auth = betterAuth({
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true, requireEmailVerification: true, minPasswordLength: 10, revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => { await sendEmail(user.email, "Choose a new password", `Open this link to choose a new password:\n${url}\n\nIf you didn't ask for this, you can ignore this email.`); },
  },
  emailVerification: {
    sendOnSignUp: true, sendOnSignIn: true, autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => { if (isChildEmail(user.email)) return askGuardian(user.id); await sendEmail(user.email, "Confirm your email", `Welcome! Open this link to confirm your email address:\n${url}`); },
  },
  user: { additionalFields: {
    // "input: false" means nobody can set these through the sign-up or profile API.
    role: { type: "string", required: false, input: false }, suspended: { type: "boolean", required: false, input: false },
    birthDate: { type: "string", required: false, input: true }, guardianEmail: { type: "string", required: false, input: true },
    timezone: { type: "string", required: false, input: true }, wantsToTeach: { type: "boolean", required: false, input: true },
  } },
  databaseHooks: {
    user: {
      create: {
        before: async (u) => ({ data: { ...u, ...ageRules(u), name: u.name.trim().slice(0, 80), role: u.wantsToTeach ? "TEACHER" : "STUDENT", timezone: validZone(String(u.timezone)) ? u.timezone : "UTC" } }),
        after: async (u) => { if ((u as { wantsToTeach?: boolean }).wantsToTeach) await db.teacherProfile.create({ data: { userId: u.id, slug: slugOf(u.name) } }); },
      },
      update: { before: async (u) => { if (["birthDate", "guardianEmail", "wantsToTeach"].some((k) => k in u)) refuse("This can't be changed here. Please contact us."); if ("timezone" in u && !validZone(String(u.timezone))) throw new APIError("BAD_REQUEST", { message: "Unknown timezone" }); return { data: u }; } },
    },
    session: { create: { before: async (s) => {
      const u = await db.user.findUnique({ where: { id: s.userId }, select: { suspended: true } });
      if (u?.suspended) throw new APIError("FORBIDDEN", { message: "This account is suspended. Please contact us." });
      return { data: s };
    } } },
  },
  // The auth library hides sending problems, so people were told "check your email" when nothing had been sent. These hooks tell the truth.
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (emailMode() === "off" && ["/sign-up/email", "/request-password-reset"].includes(ctx.path)) throw notSent("This site can't send email yet, so this isn't possible right now. Please try again later.");
    }),
    after: createAuthMiddleware(async (ctx) => {
      const r = ctx.context.returned, email = String(ctx.body?.email ?? "").toLowerCase();
      if (ctx.path === "/sign-up/email" && !(r instanceof Error) && (await lastEmailError(email, new Date(Date.now() - 60_000)))) throw notSent("Your account is saved, but we couldn't send the confirmation email. Please log in later to get a new link.");
      // Reached only after the right password, so this tells a stranger nothing.
      if (ctx.path === "/sign-in/email" && r instanceof APIError && r.body?.code === "EMAIL_NOT_VERIFIED" && (await lastEmailError(email))) throw notSent("Your account still needs confirming, but we couldn't send the email. Please try again later or contact us.");
    }),
  },
  rateLimit: { enabled: true, storage: "database", window: 60, max: 100, customRules: { "/sign-in/email": { window: 60, max: 8 }, "/sign-up/email": { window: 600, max: 10 }, "/request-password-reset": { window: 600, max: 5 } } },
  advanced: { database: { generateId: () => crypto.randomUUID() } },
  plugins: [nextCookies()],
});
