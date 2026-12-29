import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { UserError } from "./errors";
export type State = { error?: string; ok?: string };
/** Runs a server action and turns expected problems into a message, without leaking internal details. */
export async function run(fn: () => Promise<string | void>): Promise<State> {
  try { return { ok: (await fn()) || "Saved." }; }
  catch (e) {
    unstable_rethrow(e);
    if (e instanceof UserError) return { error: e.message };
    if (e instanceof ZodError) return { error: e.issues[0]?.message ?? "Please check the form." };
    console.error(e);
    return { error: "Something went wrong on our side. Please try again." };
  }
}
