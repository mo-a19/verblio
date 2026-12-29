/** Makes preview/db.tar.gz: an empty database with all tables plus sample data, for PREVIEW_DB_DIR. Needs DEMO_PASSWORD. Run: npx tsx scripts/preview-data.ts
 *  With "-- <command>" it runs that command against the fresh, empty database instead (used for tests). */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
const at = process.argv.indexOf("--"), other = at > 0 ? process.argv.slice(at + 1).join(" ") : "";
if (!other && (process.env.DEMO_PASSWORD ?? "").length < 12) { console.error("Set DEMO_PASSWORD (12 or more characters) first."); process.exit(1); }
const db = await PGlite.create({ extensions: { btree_gist } }), server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 5546, maxConnections: 5 }); await server.start();
const url = "postgresql://postgres@127.0.0.1:5546/postgres?sslmode=disable";
const run = (c: string) => new Promise<void>((ok, no) => spawn(c, { shell: true, stdio: "inherit", env: { ...process.env, DATABASE_URL: url, TEST_DATABASE_URL: url, DB_POOL: "1" } }).on("exit", (n) => (n ? no(new Error(`${c} failed`)) : ok())));
// The migration tool wants two connections at once, so the same SQL files are applied here, in order, and recorded the way it does.
const { readdirSync, readFileSync } = await import("node:fs"), { createHash, randomUUID } = await import("node:crypto");
await db.exec(`CREATE TABLE "_prisma_migrations" (id VARCHAR(36) PRIMARY KEY, checksum VARCHAR(64) NOT NULL, finished_at TIMESTAMPTZ, migration_name VARCHAR(255) NOT NULL, logs TEXT, rolled_back_at TIMESTAMPTZ, started_at TIMESTAMPTZ NOT NULL DEFAULT now(), applied_steps_count INTEGER NOT NULL DEFAULT 0)`);
for (const m of readdirSync("prisma/migrations").filter((x) => /^\d/.test(x)).sort()) { const sql = readFileSync(`prisma/migrations/${m}/migration.sql`, "utf8"); await db.exec(sql); await db.query(`INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, applied_steps_count) VALUES ($1, $2, now(), $3, 1)`, [randomUUID(), createHash("sha256").update(sql).digest("hex"), m]); }
await run(other || "npx tsx scripts/seed.ts");
if (!other) { mkdirSync("preview", { recursive: true }); writeFileSync("preview/db.tar.gz", Buffer.from(await (await db.dumpDataDir("gzip")).arrayBuffer())); console.log("Wrote preview/db.tar.gz"); }
await server.stop(); await db.close(); process.exit(0);
