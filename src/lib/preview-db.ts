/** A small PostgreSQL that runs inside the site, for a client preview on hosting without PostgreSQL. Switched on by PREVIEW_DB_DIR.
 *  One process, one connection. Use a real PostgreSQL server (DATABASE_URL) before real customers arrive. */
import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const text = (f: string) => readFile(f, "utf8").catch(() => "");
export async function startPreview(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 }); await chmod(dir, 0o700);
  // Secrets are made on the server once and never leave it.
  const secretFile = join(dir, "secrets.json");
  if (!(await text(secretFile))) await writeFile(secretFile, JSON.stringify({ BETTER_AUTH_SECRET: randomBytes(36).toString("base64url"), JOBS_SECRET: randomBytes(24).toString("base64url") }), { mode: 0o600 });
  for (const [k, v] of Object.entries(JSON.parse(await text(secretFile)) as Record<string, string>)) process.env[k] ??= v;
  process.env.UPLOAD_DIR ??= join(dir, "uploads");
  // Two processes must never open the same files. The newest one asks the old one to stop, then waits until it is gone.
  const owner = join(dir, "owner"), before = Number(await text(owner)); await writeFile(owner, String(process.pid));
  if (before && before !== process.pid) for (let i = 0; alive(before); i++) { if (i > 80) throw new Error("Another copy of the site is still using the preview database."); await wait(500); }
  const data = join(dir, "db"), first = !(await text(join(data, "PG_VERSION")));
  if (first) await rm(data, { recursive: true, force: true });
  const pg = await PGlite.create({ dataDir: data, extensions: { btree_gist }, ...(first ? { loadDataDir: new Blob([new Uint8Array(await readFile(join(process.cwd(), "preview", "db.tar.gz")))]) } : {}) });
  const unix = process.platform !== "win32", sock = join(dir, ".s.PGSQL.5432"), port = 5545; if (unix) await rm(sock, { force: true });
  // A socket file in a private folder on shared hosting, so other people's accounts on the server can't connect.
  const server = new PGLiteSocketServer({ db: pg, ...(unix ? { path: sock } : { host: "127.0.0.1", port }), maxConnections: 5 }); await server.start();
  if (unix) await chmod(sock, 0o600);
  process.env.DATABASE_URL = unix ? `postgresql://postgres@/postgres?host=${encodeURIComponent(dir)}` : `postgresql://postgres@127.0.0.1:${port}/postgres`; process.env.DB_POOL = "1";
  let closing = false;
  const close = async () => { if (closing) return; closing = true; try { await server.stop(); await pg.close(); } finally { process.exit(0); } };
  process.once("SIGTERM", close); process.once("SIGINT", close);
  setInterval(async () => { const now = Number(await text(owner)); if (now && now !== process.pid) await close(); }, 1000).unref();
  const backup = async () => {
    const folder = join(dir, "backups"), name = join(folder, `${new Date().toISOString().slice(0, 10)}.tar.gz`); await mkdir(folder, { recursive: true, mode: 0o700 });
    if ((await readdir(folder)).includes(name.slice(folder.length + 1))) return;
    await writeFile(`${name}.part`, Buffer.from(await (await pg.dumpDataDir("gzip")).arrayBuffer()), { mode: 0o600 }); await rename(`${name}.part`, name);
    for (const old of (await readdir(folder)).sort().slice(0, -7)) await rm(join(folder, old));
  };
  // The preview has no outside timer, so it looks after reminders, old holds and backups itself.
  const jobs = async () => { try { await backup(); await fetch(`${process.env.BETTER_AUTH_URL}/api/jobs`, { method: "POST", headers: { authorization: `Bearer ${process.env.JOBS_SECRET}` } }); } catch (e) { console.error("Preview jobs failed", e); } };
  setTimeout(jobs, 60_000).unref(); setInterval(jobs, 15 * 60_000).unref();
  console.log(`Preview database ready${first ? ", filled with sample data" : ""}.`);
}
