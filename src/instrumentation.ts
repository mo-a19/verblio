export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.PREVIEW_DB_DIR && !process.env.DATABASE_URL && process.env.NEXT_PHASE !== "phase-production-build") await (await import("./lib/preview-db")).startPreview(process.env.PREVIEW_DB_DIR);
}
