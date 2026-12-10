import { NextResponse } from "next/server";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { realpath, readFile, stat, unlink, rmdir } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { storeDocument, readDocument } from "../../../../lib/private-document-storage";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){
 const headers={"Cache-Control":"no-store"};
 const token=process.env.SAMANJASYA_TEST_TOKEN;
 const supplied=request.headers.get("authorization") ?? "";
 const expected="Bearer "+token;
 if(process.env.SAMANJASYA_SUBMISSIONS_ENABLED!=="false" || !token || !/^[a-f0-9]{64}$/i.test(token) || Buffer.byteLength(supplied)!==Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(supplied),Buffer.from(expected))) return NextResponse.json({error:"Not found"},{status:404,headers});
 try {
  const root=await realpath(process.env.SAMANJASYA_PRIVATE_STORAGE ?? "");
  const id=randomUUID();
  const pdf=await PDFDocument.create();
  pdf.addPage().drawText("Synthetic storage test - no applicant data");
  const bytes=Buffer.from(await pdf.save());
  const stored=await storeDocument(id,"cv",bytes);
  const file=path.join(root,stored.storageKey);
  try {
   const encrypted=await readFile(file);
   if(encrypted.includes(bytes)||encrypted.length!==bytes.length+28||((await stat(file)).mode&0o777)!==0o600) throw new Error("Storage verification failed");
   if(!(await readDocument(id,stored.id)).equals(bytes)) throw new Error("Round trip failed");
  } finally {
   await unlink(file);
   await rmdir(path.dirname(file));
  }
  return NextResponse.json({roundTrip:"passed"},{headers});
 } catch {
  return NextResponse.json({roundTrip:"failed"},{status:503,headers});
 }
}
