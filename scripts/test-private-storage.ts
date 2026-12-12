import { randomUUID, randomBytes } from "node:crypto";
import { realpath, readFile, stat, unlink, rmdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import { PDFDocument } from "pdf-lib";
import { storeDocument, readDocument } from "../lib/private-document-storage";

async function main(){
 const root=await realpath(await mkdtemp(path.join(tmpdir(),"sam-storage-test-")));
 process.env.SAMANJASYA_PRIVATE_STORAGE=root;
 process.env.SAMANJASYA_STORAGE_KEY=randomBytes(32).toString("hex");
 const applicationId=randomUUID();
 const pdf=await PDFDocument.create();
 pdf.addPage().drawText("Synthetic storage test - no applicant data");
 const bytes=Buffer.from(await pdf.save());
 const stored=await storeDocument(applicationId,"cv",bytes);
 const file=path.join(root,stored.storageKey);
 try {
  const encrypted=await readFile(file);
  if(encrypted.includes(bytes) || encrypted.length!==bytes.length+28) throw new Error("Encryption check failed");
  if(((await stat(file)).mode & 0o777)!==0o600) throw new Error("File permission check failed");
  const recovered=await readDocument(applicationId,stored.id);
  if(!recovered.equals(bytes)) throw new Error("Round trip failed");
 } finally {
  await unlink(file);
  await rmdir(path.dirname(file));
  await rmdir(root);
 }
 console.log("Encrypted document round trip: PASS");
}
main().catch(()=>{console.error("Encrypted document round trip: FAIL");process.exitCode=1;});

