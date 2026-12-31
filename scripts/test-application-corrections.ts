import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {Module} from "node:module";
import type {VerifiedSession,Role} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
import {correctionEnabled,correctionScope,validateScopedRevision} from "../lib/correction-policy";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};const original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
const digest=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
async function main(){
 const storage=await mkdtemp(path.join(tmpdir(),"sam-ci-correction-"));
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33078",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci_invitation",SAMANJASYA_INVITATIONS_ENABLED:"true",SAMANJASYA_CORRECTIONS_ENABLED:"true",SAMANJASYA_APPLICANT_TRACKING_ENABLED:"true",SAMANJASYA_PROGRESS_UPDATES_ENABLED:"true",SAMANJASYA_REVIEW_RECORDING_ENABLED:"true",SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED:"true",SAMANJASYA_STORAGE_KEY:Buffer.alloc(32,8).toString("hex"),SAMANJASYA_PRIVATE_STORAGE:storage,SAMANJASYA_INVITATION_KEY:Buffer.alloc(32,7).toString("hex")});
 assert.ok(correctionEnabled());assert.throws(()=>correctionScope({fields:["email"],documents:[]}));assert.throws(()=>correctionScope({fields:[],documents:["unknown"]}));assert.throws(()=>validateScopedRevision({fields:["city"],documents:[]},{email:"a"},{email:"b"},[]));
 const {getPool}=await import("../lib/mysql-pool"),{storeDocument,readDocument}=await import("../lib/private-document-storage");
 const {openCorrection,resolveCorrection,correctionWorkspace,publicCorrectionJourney,downloadCorrectionEvidence,guardCorrectionProgress}=await import("../lib/application-corrections");
 const {loadRevisionState,reviseApplication}=await import("../lib/application-revision"),{recordReview}=await import("../lib/review-records");
 const {effectiveDocumentInventory,replacementView,assertNativeDocumentCurrent,verifyEvidenceBytes}=await import("../lib/effective-documents");
 const {guardV4Retention}=await import("../lib/v4-retention-guard");
 const pool=getPool();
 try{
  // Extend only the disposable Batches 1–5 fixtures to match the existing revision contract.
  await pool.query("ALTER TABLE application_acceptances ADD accepted_at DATETIME(3) NULL, ADD applicant_name VARCHAR(200) NULL, ADD declaration_date DATE NULL, ADD acceptance_text JSON NULL");
  await pool.query("ALTER TABLE application_documents ADD storage_key VARCHAR(255) NULL, ADD media_type VARCHAR(100) NULL");
  await pool.query("CREATE TABLE IF NOT EXISTS document_verifications(id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,document_id CHAR(36),officer_id CHAR(36),outcome VARCHAR(32),notes VARCHAR(2000))");
  await pool.query("CREATE TABLE application_revisions(id CHAR(36) PRIMARY KEY,application_id CHAR(36) NOT NULL,previous_data JSON NOT NULL,previous_acceptance JSON NOT NULL,previous_documents JSON NOT NULL,revised_data JSON NOT NULL,revised_acceptance JSON NOT NULL,revised_documents JSON NOT NULL,recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3))");
  const sql=(await readFile("db/028_application_corrections_mariadb.sql","utf8")).replace(/^--.*$/gm,"");
  for(let i=0;i<2;i++)for(const q of sql.split(";").map(x=>x.trim()).filter(Boolean))await pool.query(q);
  const [sentinel]=await pool.query<RowDataPacket[]>("SELECT * FROM applications WHERE reference='SYNTHETIC-SENTINEL'");
  const session=async(role:Role):Promise<VerifiedSession>=>{const userId=randomUUID();await pool.execute("INSERT INTO admin_accounts VALUES(?,1,?)",[userId,"Synthetic "+role]);await pool.execute("INSERT INTO admin_roles VALUES(?,?)",[userId,role]);return {userId,roles:[role],active:true,mfaVerified:true,expiresAt:Date.now()+600000};};
  const registrar=await session("registrar"),officer=await session("scrutiny_officer"),otherOfficer=await session("scrutiny_officer"),admin=await session("super_admin");
  const code="AbCdEf123456",policies={rules:{version:"test-only",bytes:Buffer.from("synthetic rules")},privacy:{version:"privacy-test",bytes:Buffer.from("synthetic privacy")}},presented={rulesSha256:digest(policies.rules.bytes),privacySha256:digest(policies.privacy.bytes)};
  const profile={title:"Mr.",firstName:"Synthetic",lastName:"Correction",email:"correction@example.invalid",phone:"+919876543210",city:"Old city",panel:"Bulk Arbitrator",declarationName:"Synthetic Correction",declarationDate:"2026-01-01",industries:[]};
  const fixture=async()=>{const id=randomUUID(),reference="SAM-2026-"+id.toUpperCase();await pool.execute("INSERT INTO applications(id,reference,applicant_data,status) VALUES(?,?,?,'received')",[id,reference,JSON.stringify(profile)]);await pool.execute("INSERT INTO applicant_tracking VALUES(?,?)",[id,digest(code)]);await pool.execute("INSERT INTO application_acceptances(application_id,rules_version,rules_sha256,privacy_version,privacy_sha256,truth_accepted,discretion_accepted,rules_accepted,privacy_accepted) VALUES(?,?,?,?,?,1,1,1,1)",[id,policies.rules.version,presented.rulesSha256,policies.privacy.version,presented.privacySha256]);const old=await storeDocument(id,"cv",Buffer.from("%PDF-1.4\noriginal\n%%EOF"));await pool.execute("INSERT INTO application_documents(id,application_id,category,sha256,byte_count,review_status,storage_key,media_type) VALUES(?,?,?,?,?,'scanned_clean',?,?)",[old.id,id,"cv",old.sha256,old.byteCount,old.storageKey,old.mediaType]);return {id,reference,old};};
  const a=await fixture(),b=await fixture();await pool.execute("INSERT INTO institutional_authorities VALUES(?,?,?,1)",[a.id,officer.userId,"Synthetic assignment"]);
  const form=(city="New city",email=profile.email,withDocuments=true)=>{const f=new FormData();for(const [k,v] of Object.entries({...profile,city,email}))if(typeof v==="string")f.append(k,v);for(const k of ["declarationTruth","declarationDiscretion","rulesAccepted","declarationConsent"])f.append(k,"true");if(withDocuments){f.append("cv",new Blob([Buffer.from("%PDF-1.4\nreplacement\n%%EOF")]),"cv.pdf");f.append("photograph",new Blob([Buffer.from("89504e470d0a1a0a","hex")]),"photo.png");}return f;};
  const check=async(ref:string,credential:string)=>{const c=await pool.getConnection();try{await c.beginTransaction();return await loadRevisionState(c,ref,credential);}finally{await c.rollback();c.release();}};
  const eligibility={kind:"eligibility",outcome:"eligible",rulesVersion:"test-only",reasons:"Synthetic eligible"} as const;
  assert.equal((await check(a.reference,code))?.allowed,false);
  const scope={fields:["city"],documents:["cv","photograph"]};
  await assert.rejects(openCorrection(otherOfficer,a.reference,scope,"Not assigned"));
  await assert.rejects(openCorrection(admin,a.reference,scope,"Wrong authority"));
  const req=await openCorrection(officer,a.reference,scope,"Correct city and upload CV and photo");
  await assert.rejects(openCorrection(registrar,a.reference,scope,"Duplicate"));
  await assert.rejects(recordReview(registrar,a.reference,eligibility),/Outstanding applicant correction/);
  await assert.rejects(resolveCorrection(officer,a.reference,req.id,"accepted","Not yet submitted",true));
  assert.equal((await check(a.reference,"WrongCode123"))?.allowed,undefined);assert.equal((await check(a.reference,code))?.allowed,true);
  const revise=(f:FormData,scan:(b:Buffer[])=>Promise<string>=async()=>"clean")=>reviseApplication(a.reference,code,f,policies,presented,randomUUID(),scan);
  await assert.rejects(revise(form("New city","other@example.invalid")),/Registered contact/);
  await assert.rejects(revise(form("New city",profile.email,false)),/Upload only all requested/);
  const altered=form();altered.set("panel","Mediator");await assert.rejects(revise(altered),/Unrequested/);
  assert.equal((await revise(form(),async()=>"infected")).ok,false);assert.equal((await check(a.reference,code))?.allowed,true);
  const result=await revise(form());assert.ok(result.ok);assert.equal((await check(a.reference,code))?.allowed,false);await assert.rejects(revise(form()));
  const w=await correctionWorkspace(officer,a.reference);const entry=w.requests.find(r=>r.id===req.id)!;assert.equal(entry.state,"resubmitted");assert.equal(entry.documents.length,1);assert.equal(entry.uploaded.length,2);assert.equal(entry.changes[0].after,"New city");
  const replaced=entry.documents[0];assert.equal(replaced.originalId,a.old.id);
  const inventory=async(appId:string)=>{const c=await pool.getConnection();try{await c.beginTransaction();await c.execute("SELECT id FROM applications WHERE id=? FOR UPDATE",[appId]);const [base]=await c.execute<RowDataPacket[]>("SELECT * FROM application_documents WHERE application_id=?",[appId]);return await effectiveDocumentInventory(c,appId,base);}finally{await c.rollback();c.release();}};
  const view=async(appId:string,id:string,actor:VerifiedSession=registrar,historical=false)=>{const c=await pool.getConnection();try{await c.beginTransaction();await c.execute("SELECT id FROM applications WHERE id=? FOR UPDATE",[appId]);return await replacementView(c,appId,id,actor,historical);}finally{await c.rollback();c.release();}};
  assert.equal((await inventory(a.id)).find(d=>d.category==="cv")?.id,a.old.id);
  assert.equal(await view(a.id,replaced.id),null);assert.equal(await view(a.id,replaced.id,registrar,true),null);
  const [orig]=await pool.execute<RowDataPacket[]>("SELECT sha256 FROM application_documents WHERE id=?",[a.old.id]);assert.equal(orig[0].sha256,a.old.sha256);assert.equal(digest(await readDocument(a.id,a.old.id)),a.old.sha256);
  await assert.rejects(downloadCorrectionEvidence(otherOfficer,a.reference,replaced.id));await assert.rejects(downloadCorrectionEvidence(registrar,b.reference,replaced.id));
  await assert.rejects(resolveCorrection(officer,a.reference,req.id,"accepted","Premature",true),/Review each replacement/);
  const file=await downloadCorrectionEvidence(officer,a.reference,replaced.id);assert.equal(digest(file.bytes),replaced.sha256);
  await assert.rejects(recordReview(registrar,a.reference,eligibility),/Outstanding applicant correction/);
  await assert.rejects(resolveCorrection(officer,a.reference,req.id,"accepted","Missing photo verification",true),/Verify each newly received/);
  const photo=entry.uploaded.find(d=>d.category==="photograph")!;await pool.execute("INSERT INTO document_verifications(document_id,officer_id,outcome,notes) VALUES(?,?,?,?)",[photo.id,officer.userId,"verified","Synthetic verification"]);
  await resolveCorrection(officer,a.reference,req.id,"accepted","Corrected documents and profile verified",true);
  await assert.rejects(resolveCorrection(officer,a.reference,req.id,"accepted","Duplicate",true));
  const current=(await inventory(a.id)).find(d=>d.category==="cv")!;assert.equal(current.id,replaced.id);assert.equal(current.original_document_id,a.old.id);assert.equal(current.verification_outcome,"verified");assert.equal(current.version_accepted_by,"Synthetic scrutiny_officer");
  assert.equal(await view(a.id,a.old.id),null);assert.equal((await view(a.id,a.old.id,registrar,true))?.version_kind,"historical");assert.equal((await view(a.id,replaced.id,officer))?.version_kind,"effective");
  await assert.rejects(view(a.id,replaced.id,otherOfficer));await assert.rejects(view(a.id,replaced.id,{...registrar,mfaVerified:false}));assert.equal(await view(b.id,replaced.id),null);
  await verifyEvidenceBytes(a.id,{id:current.id,byte_count:current.byte_count,sha256:current.sha256});
  const cc=await pool.getConnection();try{await assert.rejects(assertNativeDocumentCurrent(cc,a.id,a.old.id),/Historical/);await assert.rejects(guardV4Retention(cc,a.id),/Protected V4 evidence/);await guardV4Retention(cc,b.id);}finally{cc.release();}
  const second=await openCorrection(officer,a.reference,{fields:[],documents:["cv"]},"Second CV replacement");
  const secondForm=form("New city",profile.email,false);secondForm.append("cv",new Blob([Buffer.from("%PDF-1.4\nsecond replacement\n%%EOF")]),"cv2.pdf");
  assert.ok((await revise(secondForm)).ok);
  const secondEntry=(await correctionWorkspace(officer,a.reference)).requests.find(r=>r.id===second.id)!;const secondDoc=secondEntry.documents[0];assert.equal(secondDoc.originalId,a.old.id);
  assert.equal((await inventory(a.id)).find(d=>d.category==="cv")?.id,replaced.id);assert.equal(await view(a.id,secondDoc.id),null);
  await downloadCorrectionEvidence(officer,a.reference,secondDoc.id);
  await resolveCorrection(officer,a.reference,second.id,"accepted","Second CV verified",true);
  const latest=(await inventory(a.id)).find(d=>d.category==="cv")!;assert.equal(latest.id,secondDoc.id);assert.equal(latest.version_count,2);assert.equal(await view(a.id,replaced.id),null);assert.equal((await view(a.id,replaced.id,registrar,true))?.version_kind,"historical");assert.equal(digest(await readDocument(a.id,a.old.id)),a.old.sha256);assert.equal(digest(await readDocument(a.id,replaced.id)),replaced.sha256);
  await recordReview(registrar,a.reference,eligibility);
  await assert.rejects(openCorrection(officer,a.reference,scope,"Later stage"),/locked/);
  const c=await pool.getConnection();try{const publicView=await publicCorrectionJourney(c,a.id);assert.equal(publicView?.active,null);assert.deepEqual(publicView?.events.map(e=>e.event),["open","resubmitted","accepted","open","resubmitted","accepted"]);assert.ok(!JSON.stringify(publicView).includes(officer.userId));assert.ok(!JSON.stringify(publicView).includes(replaced.sha256));}finally{c.release();}
  // Cancelling during asynchronous scanner work must not commit the new data or uploaded evidence.
  const req2=await openCorrection(registrar,b.reference,{fields:["city"],documents:[]},"Correct city");
  await assert.rejects(reviseApplication(b.reference,code,form("New city",profile.email,false),policies,presented,randomUUID(),async()=>{await resolveCorrection(registrar,b.reference,req2.id,"cancelled","Withdrawn",true);return "clean";}),/changed during screening/);
  const [unchanged]=await pool.execute<RowDataPacket[]>("SELECT applicant_data FROM applications WHERE id=?",[b.id]);assert.deepEqual(typeof unchanged[0].applicant_data==="string"?JSON.parse(unchanged[0].applicant_data):unchanged[0].applicant_data,profile);
  const req3=await openCorrection(registrar,b.reference,{fields:["city"],documents:[]},"New request");process.env.SAMANJASYA_CORRECTIONS_ENABLED="false";assert.ok(!correctionEnabled());await assert.rejects(check(b.reference,code),/disabled/);
  const c2=await pool.getConnection();try{await assert.rejects(guardCorrectionProgress(c2,b.id),/Outstanding/);}finally{c2.release();}
  process.env.SAMANJASYA_CORRECTIONS_ENABLED="true";await resolveCorrection(registrar,b.reference,req3.id,"cancelled","Withdrawn",true);
  const [after]=await pool.query<RowDataPacket[]>("SELECT * FROM applications WHERE reference='SYNTHETIC-SENTINEL'");assert.deepEqual(after,sentinel);
  console.log("PASS: effective document projection, historical access, second replacement, retention protection, targeted request and assignment, protected fields, native revision snapshots, scanner rejection, replacement preservation, re-verification, race prevention, feature isolation, public journey and sentinel integrity.");
 }finally{await pool.end();await rm(storage,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
