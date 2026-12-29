// Local development database: a real PostgreSQL that lives in .data/pg. Not used in production.
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
const databaseDir = ".data/pg";
const pg = new EmbeddedPostgres({ databaseDir, user: "verblio", password: "verblio_local", port: 5439, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {}, onError: (e) => console.error(String(e)) });
const fresh = !existsSync(`${databaseDir}/PG_VERSION`);
if (fresh) await pg.initialise();
await pg.start();
if (fresh) { await pg.createDatabase("verblio"); await pg.createDatabase("verblio_test"); }
console.log("Database ready on port 5439");
const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
