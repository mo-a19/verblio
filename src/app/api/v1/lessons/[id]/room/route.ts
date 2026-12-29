import { getUser } from "@/lib/session";
import { UserError } from "@/lib/errors";
import { admit, endLesson, enterRoom, roomState } from "@/modules/lessons";
const fail = (status: number, message: string) => Response.json({ error: { code: status === 401 ? "signed_out" : "refused", message } }, { status });
/** POST { action: "enter" | "beat" | "admit" | "end" }. Requests from other websites are refused. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (req.headers.get("sec-fetch-site") !== "same-origin" && req.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin) return fail(403, "Refused.");
  const u = await getUser(), { id } = await params; if (!u) return fail(401, "Please log in again.");
  try {
    const { action } = await req.json();
    if (action === "enter") return Response.json(await enterRoom(id, u.id));
    if (action === "admit") await admit(id, u.id); else if (action === "end") await endLesson(id, u.id); else if (action !== "beat") return fail(400, "Unknown action.");
    return Response.json({ state: await roomState(id, u.id) });
  } catch (e) { if (e instanceof UserError) return fail(409, e.message); console.error(e); return fail(500, "The lesson room had a problem. Please try again."); }
}
