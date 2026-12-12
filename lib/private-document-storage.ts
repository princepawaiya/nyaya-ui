import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, realpath, writeFile, readFile, stat, lstat, readdir, unlink, rmdir } from "node:fs/promises";
import path from "node:path";

const categories = new Set(["photograph","cv","certificates","writingSample","reference1","reference2"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const limit = 10 * 1024 * 1024;
function key() {
  const raw = process.env.SAMANJASYA_STORAGE_KEY;
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) throw new Error("Storage key not configured");
  return Buffer.from(raw, "hex");
}
async function root() {
  const configured = process.env.SAMANJASYA_PRIVATE_STORAGE;
  if (!configured || !path.isAbsolute(configured)) throw new Error("Private storage not configured");
  const dir = await realpath(configured);
  const app = await realpath(process.cwd());
  if (dir === app || dir.startsWith(app + path.sep) || app.startsWith(dir + path.sep)) throw new Error("Storage must be separate from application tree");
  const info = await stat(dir);
  if (!info.isDirectory() || (info.mode & 0o077) !== 0) throw new Error("Private storage permissions required");
  return dir;
}
function identify(bytes: Buffer) {
  if (bytes.subarray(0,5).toString() === "%PDF-") return "application/pdf";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))) return "image/png";
  throw new Error("Unsupported document format");
}
export async function storeDocument(applicationId: string, category: string, bytes: Buffer) {
  if (!uuid.test(applicationId) || !categories.has(category)) throw new Error("Invalid document identity");
  if (!bytes.length || bytes.length > limit) throw new Error("Invalid document size");
  const mediaType = identify(bytes);
  const id = randomUUID();
  const storageKey = applicationId + "/" + id + ".enc";
  const dir = path.join(await root(), applicationId);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (await realpath(dir) !== dir) throw new Error("Invalid storage directory");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(storageKey));
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
  await writeFile(path.join(dir,id+".enc"), Buffer.concat([iv,cipher.getAuthTag(),encrypted]), {flag:"wx",mode:0o600});
  return {id,storageKey,mediaType,byteCount:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
}
// Internal primitive only: callers must enforce authorization and audit access.
export async function readDocument(applicationId: string, id: string) {
  if (!uuid.test(applicationId) || !uuid.test(id)) throw new Error("Invalid document identity");
  const storageKey = applicationId + "/" + id + ".enc";
  const file = path.join(await root(),storageKey);
  if (await realpath(file) !== file) throw new Error("Invalid storage path");
  const data = await readFile(file);
  if (data.length < 28 || data.length > limit+28) throw new Error("Invalid encrypted document");
  const decipher = createDecipheriv("aes-256-gcm",key(),data.subarray(0,12));
  decipher.setAAD(Buffer.from(storageKey));
  decipher.setAuthTag(data.subarray(12,28));
  return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]);
}

/** Only for durable, already committed rejection-purge jobs. Never follow symlinks. */
export async function purgeApplicationDocuments(applicationId:string){
 if(!uuid.test(applicationId))throw Error("Invalid application identity");
 const dir=path.join(await root(),applicationId);
 try{const info=await lstat(dir);if(!info.isDirectory()||info.isSymbolicLink()||await realpath(dir)!==dir)throw Error("Invalid purge directory");}
 catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return;throw e;}
 const entries=await readdir(dir,{withFileTypes:true});
 for(const entry of entries){if(!entry.isFile()||!uuid.test(entry.name.replace(/\.enc$/,""))||!entry.name.endsWith(".enc"))throw Error("Unexpected private storage entry");}
 for(const entry of entries){try{await unlink(path.join(dir,entry.name));}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}}
 try{await rmdir(dir);}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}
}
