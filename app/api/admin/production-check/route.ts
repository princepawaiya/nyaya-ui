import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {getPool} from "../../../../lib/mysql-pool";
import {scannerReady,scanDocument} from "../../../../lib/clamav";
import {approvedPolicies} from "../../../../lib/approved-policies";
import {randomUUID,createHash} from "node:crypto";
import {validateApplication,documentCategories} from "../../../../lib/application-validation";
import {buildAcceptanceRecord} from "../../../../lib/acceptance-record";
import {persistApplication,type Database} from "../../../../lib/application-persistence";
import {mysqlDatabase} from "../../../../lib/mysql-adapter";
import {storeDocument,readDocument} from "../../../../lib/private-document-storage";
import {rm,realpath} from "node:fs/promises";
import path from "node:path";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function maintenanceOriginalGET(req:NextRequest){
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
 // Exercise the real persistence adapter in one transaction, never commit synthetic records.
 const input=new FormData();
 for(const [k,v] of Object.entries({firstName:"Synthetic",lastName:"AcceptanceTest",email:"acceptance@example.invalid",phone:"0000000000",declarationName:"Synthetic AcceptanceTest",declarationDate:new Date().toISOString().slice(0,10),declarationTruth:"true",declarationDiscretion:"true",rulesAccepted:"true",declarationConsent:"true"}))input.set(k,v);
 for(const category of documentCategories)input.set(category,new File([fixture],category+".pdf",{type:"application/pdf"}));
 const application=validateApplication(input);
 checks.applicationValidation=application.ok;
 let testId:string|undefined;
 checks.submissionTransaction=false;checks.transactionRollback=false;checks.submissionCleanup=false;
 try{
 if(!application.ok||!checks.cleanScan)throw Error();
 const p=await approvedPolicies();
 const acceptance=buildAcceptanceRecord(application,p.rules,p.privacy,{rulesSha256:createHash("sha256").update(p.rules.bytes).digest("hex"),privacySha256:createHash("sha256").update(p.privacy.bytes).digest("hex")});
 testId=acceptance.applicationId;
 const docs=[];
 for(const category of documentCategories){const stored=await storeDocument(testId,category,fixture);if(!(await readDocument(testId,stored.id)).equals(fixture))throw Error();docs.push({...stored,category});}
 const c=await getPool().getConnection();
 let verified=false;
 try{
 const adapter=mysqlDatabase({async getConnection(){return {beginTransaction:()=>c.beginTransaction(),commit:async()=>{},rollback:()=>c.rollback(),release:()=>{},query:(sql,params)=>c.query(sql,params as never)};}});
 const receipt=await persistApplication(adapter,application,acceptance,docs);
 const requestId=randomUUID();
 await c.execute("INSERT INTO submission_requests(request_id,application_id,outcome) VALUES(?,?,'committed')",[requestId,testId]);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT (SELECT COUNT(*) FROM applications WHERE id=? AND reference=?) AS apps,(SELECT COUNT(*) FROM application_documents WHERE application_id=? AND review_status='scanned_clean') AS docs,(SELECT COUNT(*) FROM application_acceptances WHERE application_id=? AND rules_sha256=? AND privacy_sha256=?) AS consents,(SELECT COUNT(*) FROM application_audit WHERE application_id=? AND event_type='application_received') AS audits,(SELECT COUNT(*) FROM applicant_tracking WHERE application_id=? AND access_hash=?) AS tracking,(SELECT COUNT(*) FROM submission_requests WHERE request_id=? AND application_id=? AND outcome='committed') AS requests",[testId,receipt.reference,testId,testId,acceptance.rulesSha256,acceptance.privacySha256,testId,testId,createHash("sha256").update(receipt.trackingCode).digest("hex"),requestId,testId]);
 const x=rows[0];verified=Number(x.apps)===1&&Number(x.docs)===6&&Number(x.consents)===1&&Number(x.audits)===1&&Number(x.tracking)===1&&Number(x.requests)===1;
 }finally{try{await c.rollback();}finally{c.release();}}
 checks.submissionTransaction=verified;
 const [left]=await getPool().execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM applications WHERE id=?",[testId]);checks.transactionRollback=Number(left[0]?.n)===0;
 }catch{checks.submissionTransaction=false;}
 finally{if(testId){try{const root=await realpath(process.env.SAMANJASYA_PRIVATE_STORAGE??"");await rm(path.join(root,testId),{recursive:true,force:true});checks.submissionCleanup=true;}catch{}}}
 return reply({passed:Object.values(checks).every(Boolean),checks,publicSubmissions:false});
}

export const GET=maintenanceRoute(maintenanceOriginalGET);
