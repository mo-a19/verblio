import { timingSafeEqual } from "node:crypto";
import { runJobs } from "@/modules/bookings";
import { purgePending } from "@/modules/children";
/** Called every 15 minutes by a timer (cron). Needs "Authorization: Bearer JOBS_SECRET". */
export async function POST(req: Request) {
  const want = Buffer.from(`Bearer ${process.env.JOBS_SECRET}`), got = Buffer.from(req.headers.get("authorization") ?? "");
  if (!process.env.JOBS_SECRET || want.length !== got.length || !timingSafeEqual(want, got)) return new Response("Unauthorized", { status: 401 });
  return Response.json({ ...(await runJobs()), childrenDeleted: await purgePending() });
}
