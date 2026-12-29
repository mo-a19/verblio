/** Build on the hosting server: updates the database tables, fills an EMPTY preview database with sample data, then builds the site. */
import { execSync } from "node:child_process";
const run = (c) => execSync(c, { stdio: "inherit" });
run("npx prisma generate");
if (process.env.DATABASE_URL) {
  run("npx prisma migrate deploy");
  if (process.env.DEMO_SITE === "1") run("npx tsx scripts/seed.ts");
} else console.log("DATABASE_URL is not set yet, so the database was skipped. Build again after setting it.");
// Hostinger's shared servers can't run Turbopack, so this build uses webpack.
run("npx next build --webpack");
