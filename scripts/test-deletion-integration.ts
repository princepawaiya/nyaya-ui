import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {readFile,mkdtemp,rm,access,writeFile,unlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Module} from "node:module";
import type {VerifiedSession,Role} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};
const original=loader._load;loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
async function main(){
 const root=await mkdtemp(join(tmpdir(),"sam-purge-ci-"));
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33077",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci",SAMANJASYA_REJECTED_PURGE_ENABLED:"true",SAMANJASYA_PRIVATE_STORAGE:root,SAMANJASYA_STORAGE_KEY:"ab".repeat(32),SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED:"true",SAMANJASYA_APPLICANT_TRACKING_ENABLED:"true",SAMANJASYA_PROGRESS_UPDATES_ENABLED:"true"});
 delete process.env.SAMANJASYA_REJECTED_RETENTION_DAYS;
 const {getPool}=await import("../lib/mysql-pool");
 const {purgeRejected,finishRejectedPurge}=await import("../lib/rejected-purge");
 const {storeDocument,readDocument}=await import("../lib/private-document-storage");
 const {certificateAction,downloadCertificate}=await import("../lib/institutional-certificate");
 const {POST:status}=await import("../app/api/applicant/status/route");
 const {POST:certificate}=await import("../app/api/applicant/certificate/route");
 const pool=getPool();
 try{
 // Extend the existing isolated institutional CI fixture using production migrations.
 await pool.query("ALTER TABLE applications ADD COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)");
 await pool.query("CREATE TABLE application_documents(id CHAR(36) PRIMARY KEY,application_id CHAR(36) NOT NULL,category VARCHAR(40),storage_key VARCHAR(100),FOREIGN KEY(application_id) REFERENCES applications(id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci");
 for(const file of ["003_submission_requests_mariadb.sql","009_applicant_drafts_mariadb.sql","012_document_verifications_mariadb.sql","013_applicant_observations_mariadb.sql","014_applicant_access_resets_mariadb.sql","015_application_revisions_mariadb.sql","018_rejected_purge_mariadb.sql","020_application_deletion_mariadb.sql"]){
  const sql=(await readFile("db/"+file,"utf8")).replace(/^--.*$/gm,"");
  for(const statement of sql.split(";").map(x=>x.trim()).filter(Boolean))await pool.query(statement);
 }
 const actor=randomUUID();await pool.execute("INSERT INTO admin_accounts(id) VALUES(?)",[actor]);
 const admin:VerifiedSession={userId:actor,roles:["super_admin"],active:true,mfaVerified:true,expiresAt:Date.now()+600000};
 const registrar={...admin,roles:["registrar"] as Role[]};
 const code="b".repeat(43),reason="Synthetic acceptance testing complete",confirmation="PERMANENTLY DELETE";
 async function fixture(name:string,approved=false){
  const id=randomUUID(),reference="SAM-2026-"+id.toUpperCase(),request=randomUUID();
  await pool.execute("INSERT INTO applications(id,reference,applicant_data,created_at) VALUES(?,?,?,TIMESTAMPADD(DAY,-5,UTC_TIMESTAMP(3)))",[id,reference,JSON.stringify({firstName:name,lastName:"Applicant",email:"synthetic@example.invalid",phone:"0000000000"})]);
  await pool.execute("INSERT INTO application_acceptances VALUES(?,?)",[id,"test-only"]);
  await pool.execute("INSERT INTO applicant_tracking VALUES(?,?)",[id,createHash("sha256").update(code).digest("hex")]);
  await pool.execute("INSERT INTO submission_requests(request_id,application_id,outcome) VALUES(?,?,'committed')",[request,id]);
  await pool.execute("INSERT INTO applicant_drafts(id,access_hash,encrypted_payload,application_reference) VALUES(?,?,?,?)",[randomUUID(),createHash("sha256").update(id).digest("hex"),"synthetic encrypted payload",reference]);
  const document=await storeDocument(id,"cv",Buffer.from("%PDF- synthetic confidential fixture"));
  await pool.execute("INSERT INTO application_documents VALUES(?,?,?,?)",[document.id,id,"cv",document.storageKey]);
  await pool.execute("INSERT INTO document_verifications(document_id,officer_id,outcome,notes) VALUES(?,?,'verified','Synthetic')",[document.id,actor]);
  await pool.execute("INSERT INTO applicant_observations(application_id,officer_id,message) VALUES(?,?,'Synthetic')",[id,actor]);
  await pool.execute("INSERT INTO applicant_access_resets(application_id,officer_id,reason) VALUES(?,?,'Synthetic')",[id,actor]);
  await pool.execute("INSERT INTO applicant_recovery_factors VALUES(?,'synthetic hash')",[id]);
  await pool.execute("INSERT INTO application_revisions(id,application_id,previous_data,previous_acceptance,previous_documents,revised_data,revised_acceptance,revised_documents) VALUES(?,?,'{}','{}','[]','{}','{}','[]')",[randomUUID(),id]);
  await pool.execute("INSERT INTO institutional_authorities VALUES(?,?,?,1)",[id,actor,"Synthetic"]);
  await pool.execute("INSERT INTO application_scrutiny(application_id,officer_id,outcome,notes) VALUES(?,?,'ready_for_eligibility_review','Synthetic')",[id,actor]);
  await pool.execute("INSERT INTO application_eligibility_reviews(application_id,officer_id,outcome,reasons,rules_version) VALUES(?,?,'eligible','Synthetic','test-only')",[id,actor]);
  await pool.execute("INSERT INTO application_assessment_records(application_id,officer_id,outcome,score,maximum_score,reasons,authority_reference,rules_version) VALUES(?,?,'passed',20,20,'Synthetic','Synthetic','test-only')",[id,actor]);
  await pool.execute("INSERT INTO official_assessment_attempts(id,application_id,attempt_number,authorized_by,rules_version,paper_json,state,assessment_record_id) SELECT ?,?,1,?,'test-only','{}','submitted',id FROM application_assessment_records WHERE application_id=?",[randomUUID(),id,actor,id]);
  await pool.execute("INSERT INTO application_training_records(application_id,officer_id,outcome,training_reference,notes,completed_on) VALUES(?,?,'completed','Synthetic','Synthetic',UTC_DATE())",[id,actor]);
  if(approved){
   await pool.execute("INSERT INTO institutional_decisions(application_id,officer_id,outcome,authority_reference,reasons,conflict_declaration,quorum_reference,panel,panel_number,starts_on,ends_on,recorded_at,approver_name,approver_role) VALUES(?,?,'approved','Synthetic','Synthetic','none','Synthetic','Bulk Arbitrator',?,DATE_SUB(UTC_DATE(),INTERVAL 5 DAY),DATE_ADD(UTC_DATE(),INTERVAL 360 DAY),TIMESTAMPADD(DAY,-5,UTC_TIMESTAMP(3)),'Synthetic officer','super_admin')",[id,actor,"SAM-P-"+randomUUID()]);
   await certificateAction(admin,reference,{action:"issue",signatories:[{name:"Synthetic Director",title:"Director"},{name:"Synthetic Registrar",title:"Registrar"}]});
  }
  return {id,reference,request,document};
 }
 const a=await fixture("Approved",true),b=await fixture("Pending"),held=await fixture("Held"),recent=await fixture("Recent");
 await pool.execute("INSERT INTO rejected_purge_holds VALUES(?)",[held.id]);
 await pool.execute("UPDATE applications SET created_at=UTC_TIMESTAMP(3) WHERE id=?",[recent.id]);
 const purge=(s:VerifiedSession,refs:string[],r:unknown=reason,c:unknown=confirmation,ret:unknown=true)=>purgeRejected(s,refs,c,ret,r);
 const request=(reference:string)=>{const body=JSON.stringify({reference,code});return new Request("https://samanjasya-odr-empanelment.samanjasya.com/api/applicant/status",{method:"POST",headers:{origin:"https://samanjasya-odr-empanelment.samanjasya.com","content-type":"application/json","content-length":String(Buffer.byteLength(body))},body});};
 assert.equal((await status(request(a.reference))).status,200);
 assert.equal((await certificate(request(a.reference))).status,200);
 assert.equal(Buffer.from(await downloadCertificate(admin,a.reference)).subarray(0,5).toString(),"%PDF-");
 assert.ok((await readDocument(a.id,a.document.id)).length);
 for(const role of ["registrar","scrutiny_officer","assessment_officer","committee_member","audit_officer"] as Role[])await assert.rejects(purge({...admin,roles:[role]},[a.reference]));
 await assert.rejects(purge({...admin,mfaVerified:false},[a.reference]));
 await assert.rejects(purge({...admin,expiresAt:0},[a.reference]));
 await assert.rejects(purge(admin,[a.reference]," "));
 await assert.rejects(purge(admin,[a.reference],reason,"DELETE"));
 await assert.rejects(purge(admin,[a.reference],reason,confirmation,false));
 await assert.rejects(purge(admin,[a.reference,held.reference]));
 // Freshly submitted records must remain intact until an explicit authorized purge.
 assert.equal((await status(request(recent.reference))).status,200);
 await pool.execute("UPDATE official_assessment_attempts SET state='started' WHERE application_id=?",[b.id]);
 await assert.rejects(purge(admin,[b.reference]));
 await pool.execute("UPDATE official_assessment_attempts SET state='submitted' WHERE application_id=?",[b.id]);
 process.env.SAMANJASYA_REJECTED_PURGE_ENABLED="false";await assert.rejects(purge(admin,[a.reference]));process.env.SAMANJASYA_REJECTED_PURGE_ENABLED="true";
 assert.equal((await certificate(request(a.reference))).status,200);
 // Fail a late database write: entire batch must roll back, including PDF and files.
 await pool.query("CREATE TRIGGER synthetic_purge_failure BEFORE INSERT ON deleted_applicants FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic rollback'");
 try{await assert.rejects(purge(admin,[a.reference,b.reference]));}finally{await pool.query("DROP TRIGGER synthetic_purge_failure");}
 assert.equal((await certificate(request(a.reference))).status,200);
 await access(join(root,a.id,a.document.id+".enc"));
 // Block storage cleanup without deleting database records twice.
 await writeFile(join(root,b.id,"unexpected.txt"),"synthetic");
 assert.deepEqual(await purge(admin,[a.reference,b.reference,recent.reference]),{deleted:3,storagePending:1});
 for(const f of [a,b,recent]){
  for(const table of ["institutional_certificate_history","institutional_certificates","official_assessment_attempts","application_assessment_records","application_training_records","application_eligibility_reviews","application_scrutiny","applicant_observations","applicant_access_resets","applicant_recovery_factors","applicant_tracking","application_revisions","institutional_authorities","institutional_decisions","application_documents","application_acceptances","application_audit","submission_requests"]){
   const [rows]=await pool.execute<RowDataPacket[]>("SELECT COUNT(*) n FROM "+table+" WHERE application_id=?",[f.id]);assert.equal(Number(rows[0].n),0,table);
  }
  for(const [table,column,value] of [["applications","id",f.id],["applicant_drafts","application_reference",f.reference],["document_verifications","document_id",f.document.id]]){
   const [rows]=await pool.execute<RowDataPacket[]>("SELECT COUNT(*) n FROM "+table+" WHERE "+column+"=?",[value]);assert.equal(Number(rows[0].n),0,table);
  }
  assert.equal((await status(request(f.reference))).status,404);
  assert.equal((await certificate(request(f.reference))).status,404);
  await assert.rejects(downloadCertificate(admin,f.reference));
  await assert.rejects(purge(admin,[f.reference]));
 }
 await assert.rejects(access(join(root,a.id)));
 await unlink(join(root,b.id,"unexpected.txt"));
 assert.deepEqual(await finishRejectedPurge(admin),{completed:1});
 await assert.rejects(access(join(root,b.id)));
 const [register]=await pool.query<RowDataPacket[]>("SELECT * FROM deleted_applicants ORDER BY applicant_name");
 assert.equal(register.length,3);assert.deepEqual(Object.keys(register[0]).sort(),["applicant_name","deleted_at","id","reason"]);
 assert.deepEqual(register.map(r=>r.applicant_name),["Approved Applicant","Pending Applicant","Recent Applicant"]);assert.ok(register.every(r=>r.reason===reason&&r.deleted_at instanceof Date));
 const [jobs]=await pool.query<RowDataPacket[]>("SELECT COUNT(*) n FROM rejected_purge_jobs");assert.equal(Number(jobs[0].n),0);
 const [protectedRows]=await pool.execute<RowDataPacket[]>("SELECT COUNT(*) n FROM applications WHERE id=?",[held.id]);assert.equal(Number(protectedRows[0].n),1);
 console.log("PASS: exclusive MFA Super Admin purge, mandatory reason, no minimum age/holds/active exam, atomic bulk rollback, approved PDF deletion, linked data removal, tracking and certificate denial, encrypted cleanup retry, minimal deletion register.");
 }finally{await pool.end();await rm(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
