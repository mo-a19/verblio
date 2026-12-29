import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
if (existsSync(".env")) { console.log(".env already exists, left unchanged"); process.exit(0); }
const s = () => randomBytes(32).toString("hex");
writeFileSync(".env", `DATABASE_URL=postgresql://verblio:verblio_local@127.0.0.1:5439/verblio
BETTER_AUTH_SECRET=${s()}
BETTER_AUTH_URL=http://localhost:3000
JOBS_SECRET=${s()}
DEV_MAILBOX=1
TEST_PAYMENTS=1
UPLOAD_DIR=.data/uploads
`);
console.log(".env created for local development");
