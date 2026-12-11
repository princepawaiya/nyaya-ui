import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {getPool} from "../../../../lib/mysql-pool";
import {scannerReady,scanDocument} from "../../../../lib/clamav";
import {approvedPolicies} from "../../../../lib/approved-policies";
import {randomUUID} from "node:crypto";
import {storeDocument,readDocument} from "../../../../lib/private-document-storage";
import {rm,realpath} from "node:fs/promises";
import path from "node:path";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_SUBMISSIONS_ENABLED==="true")return reply({error:"Unavailable"},404);
 const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!s?.roles.includes("super_admin"))return reply({error:"Administrator login required"},403);
 // Fixed synthetic data only; no request-provided files or actual applicant records.
 const checks:Record<string,boolean>={};
 try{
 const c=await getPool().getConnection();
 try{
 const [rows]=await c.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('applications','application_documents','application_acceptances','application_audit','applicant_tracking','submission_requests','document_verifications','institutional_decisions','institutional_certificates','admin_login_limits')");
 checks.database=Number(rows[0]?.n)===10;
 const [columns]=await c.query<RowDataPacket[]>("SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='application_documents' AND COLUMN_NAME='review_status'");
 checks.scanStatusSchema=String(columns[0]?.COLUMN_TYPE).includes("'scanned_clean'");
 }finally{c.release();}
 }catch{checks.database=false;}
 try{await approvedPolicies();checks.policies=true;}catch{checks.policies=false;}
 try{checks.scannerReady=await scannerReady();}catch{checks.scannerReady=false;}
 const fixture=Buffer.from("%PDF-1.4\n% Synthetic acceptance check only\n%%EOF\n");
 if(checks.scannerReady){try{checks.cleanScan=await scanDocument(fixture)==="clean";}catch{checks.cleanScan=false;}}
 else checks.cleanScan=false;
 const id=randomUUID();
 try{const d=await storeDocument(id,"cv",fixture);checks.encryptedStorage=(await readDocument(id,d.id)).equals(fixture);}
 catch{checks.encryptedStorage=false;}
 finally{try{const root=await realpath(process.env.SAMANJASYA_PRIVATE_STORAGE??"");await rm(path.join(root,id),{recursive:true,force:true});checks.cleanup=true;}catch{checks.cleanup=false;}}
 return reply({passed:Object.values(checks).every(Boolean),checks,publicSubmissions:false});
}
