import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { db } from "./db";
import { UserError } from "./errors";
/** Files live outside the public folder under random names. Phase 2 can swap this for Cloudflare R2 without touching callers. */
const dir = () => resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR ?? ".data/uploads");
const sniff = (b: Buffer) => (b.subarray(0, 5).toString("latin1") === "%PDF-" ? "application/pdf" : b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png" : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg" : b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" ? "image/webp" : null);
export async function saveFile(ownerId: string, kind: "PHOTO" | "CREDENTIAL", file: File) {
  if (file.size > 5 * 1024 * 1024) throw new UserError("Please choose a file smaller than 5 MB.");
  const bytes = Buffer.from(await file.arrayBuffer()), mime = sniff(bytes);
  if (!mime || (kind === "PHOTO" && mime === "application/pdf")) throw new UserError(kind === "PHOTO" ? "Please choose a JPG, PNG or WebP picture." : "Please choose a PDF, JPG, PNG or WebP file.");
  if ((await db.storedFile.count({ where: { ownerId } })) >= 40) throw new UserError("You've reached the limit for uploaded files. Please contact us.");
  const row = await db.storedFile.create({ data: { ownerId, kind, name: file.name.replace(/[^\w. -]/g, "_").slice(0, 100), mime, size: file.size } });
  await mkdir(dir(), { recursive: true }); await writeFile(join(dir(), row.id), bytes);
  return row.id;
}
export const readStored = (id: string) => readFile(join(dir(), id));
