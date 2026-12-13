import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Module} from "node:module";
import type {VerifiedSession,Role} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
// server-only is a Next.js boundary marker, not an authorization check.
// Bypass its import marker exclusively in this isolated Node test process.
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};
const original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
async function main(){
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33077",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci",SAMANJASYA_REVIEW_RECORDING_ENABLED:"true",SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED:"true"});
 const {getPool}=await import("../lib/mysql-pool");
 const {recordReview}=await import("../lib/review-records");
 const {recordInstitutionalDecision,panels}=await import("../lib/institutional-decision");
 const {certificateAction,downloadCertificate}=await import("../lib/institutional-certificate");
 const pool=getPool();
 try{
  // Minimal MariaDB baseline for the modules under test, not a production schema export.
  for(const sql of [
   "CREATE TABLE applications(id CHAR(36) PRIMARY KEY,reference VARCHAR(64) NOT NULL UNIQUE,applicant_data JSON NOT NULL)",
   "CREATE TABLE admin_accounts(id CHAR(36) PRIMARY KEY,display_name VARCHAR(255) NOT NULL DEFAULT 'Synthetic officer')",
   "CREATE TABLE application_acceptances(application_id CHAR(36) PRIMARY KEY,rules_version VARCHAR(100) NOT NULL)",
   "CREATE TABLE application_audit(id BIGINT AUTO_INCREMENT PRIMARY KEY,application_id CHAR(36) NOT NULL,actor_id VARCHAR(64) NOT NULL,event_type VARCHAR(100) NOT NULL)"
  ])await pool.query(sql);
  for(const file of ["006_scrutiny_mariadb.sql","007_eligibility_assessment_training_mariadb.sql","008_institutional_decisions_mariadb.sql","016_official_assessment_mariadb.sql","017_final_approval_mariadb.sql","019_certificate_signatories_mariadb.sql","021_certificate_reissuance_mariadb.sql"]){
   const sql=(await readFile("db/"+file,"utf8")).replace(/^--.*$/gm,"");
   for(const statement of sql.split(";").map(x=>x.trim()).filter(Boolean))await pool.query(statement);
  }
  const app=randomUUID(),reference="SAM-2026-"+app.toUpperCase();
  await pool.execute("INSERT INTO applications VALUES(?,?,?)",[app,reference,JSON.stringify({firstName:"Synthetic",lastName:"Applicant"})]);
  await pool.execute("INSERT INTO application_acceptances VALUES(?,?)",[app,"test-only"]);
  const session=async(role:Role):Promise<VerifiedSession>=>{const userId=randomUUID();await pool.execute("INSERT INTO admin_accounts(id) VALUES(?)",[userId]);return {userId,roles:[role],active:true,mfaVerified:true,expiresAt:Date.now()+600000};};
  const registrar=await session("registrar"),assessor=await session("assessment_officer"),committee=await session("committee_member"),outsider=await session("assessment_officer");
  await pool.execute("INSERT INTO institutional_authorities VALUES(?,?,?,1),(?,?,?,1)",[app,assessor.userId,"synthetic assignment",app,committee.userId,"synthetic committee authority"]);
  const eligibility={kind:"eligibility",outcome:"eligible",reasons:"Synthetic eligibility",rulesVersion:"test-only"} as const;
  const assessment={kind:"assessment",outcome:"passed",reasons:"Synthetic assessment",rulesVersion:"test-only",authorityReference:"synthetic authority",score:18,maximumScore:20} as const;
  const today=new Date().toISOString().slice(0,10);
  const training={kind:"training",outcome:"completed",notes:"Synthetic training",trainingReference:"synthetic batch",completedOn:today} as const;
  const decision={outcome:"approved",reasonOption:"All empanelment requirements satisfied",comments:"",conflictDeclaration:"No conflict identified",authorityBasis:"Registrar authorization",noConflict:true,panel:panels[0],startsOn:"2020-01-01",endsOn:"2099-01-01"};
  await assert.rejects(recordReview(assessor,reference,eligibility));
  await assert.rejects(recordReview(assessor,reference,assessment));
  await assert.rejects(recordInstitutionalDecision(committee,reference,decision));
  await assert.rejects(certificateAction(registrar,reference,{action:"issue",signatories:[{name:"Synthetic Registrar",title:"Registrar"},{name:"Synthetic Director",title:"Director"}]}));
  await recordReview(registrar,reference,eligibility);
  await assert.rejects(recordReview(outsider,reference,assessment));
  await assert.rejects(recordReview(assessor,reference,training));
  await recordReview(assessor,reference,assessment);
  await recordReview(assessor,reference,training);
  await assert.rejects(recordInstitutionalDecision(committee,reference,decision));
  await recordInstitutionalDecision(registrar,reference,decision);
  await assert.rejects(recordInstitutionalDecision(committee,reference,decision));
  await assert.rejects(recordReview(registrar,reference,eligibility));
  const [beforeIssue]=await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM institutional_certificates WHERE application_id=?",[app]);assert.equal(Number(beforeIssue[0].n),0);
  await assert.rejects(certificateAction(registrar,reference,{action:"issue",signatories:[]}));
  await assert.rejects(certificateAction(registrar,reference,{action:"issue",signatories:[{name:"Synthetic Registrar",title:"Registrar"}]}));
  for(const count of [2,3,4]){
   const signatories=Array.from({length:count},(_,i)=>({name:"Synthetic Officer "+(i+1),title:"Director"}));
   const preview=await certificateAction(registrar,reference,{action:"preview",signatories});
   assert.ok(preview);assert.equal(Buffer.from(preview).subarray(0,5).toString(),"%PDF-");
  }
  const [afterPreview]=await pool.execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM institutional_certificates WHERE application_id=?",[app]);assert.equal(Number(afterPreview[0].n),0);
  await certificateAction(registrar,reference,{action:"issue",signatories:[{name:"Synthetic Registrar",title:"Registrar"},{name:"Synthetic Director",title:"Director"}]});
  await assert.rejects(certificateAction(registrar,reference,{action:"issue",signatories:[{name:"Synthetic Registrar",title:"Registrar"},{name:"Synthetic Director",title:"Director"}]}));
  const pdf=await downloadCertificate(registrar,reference);
  assert.equal(Buffer.from(pdf).subarray(0,5).toString(),"%PDF-");
  const [records]=await pool.execute<RowDataPacket[]>("SELECT a.reference,d.panel_number,c.certificate_number FROM applications a JOIN institutional_decisions d ON d.application_id=a.id JOIN institutional_certificates c ON c.decision_id=d.id AND c.application_id=a.id WHERE a.id=?",[app]);
  assert.equal(records.length,1);assert.equal(records[0].reference,reference);assert.match(records[0].panel_number,/^SAM-P-/);assert.ok(records[0].certificate_number);
  await certificateAction(registrar,reference,{action:"revoke",reason:"Synthetic revocation"});
  await assert.rejects(downloadCertificate(registrar,reference));
  const signatories=[{name:"Synthetic Registrar",title:"Registrar"},{name:"Synthetic Director",title:"Director"}];
  const previousCertificate=String(records[0].certificate_number);
  await assert.rejects(certificateAction(registrar,reference,{action:"reissue",signatories,previousCertificate,reason:""}));
  await assert.rejects(certificateAction(committee,reference,{action:"reissue",signatories,previousCertificate,reason:"Correction"}));
  const replacementPreview=await certificateAction(registrar,reference,{action:"preview",signatories});assert.ok(replacementPreview);
  await certificateAction(registrar,reference,{action:"reissue",signatories,previousCertificate,reason:"Correction"});
  await assert.rejects(certificateAction(registrar,reference,{action:"reissue",signatories,previousCertificate,reason:"Duplicate"}));
  const [archive]=await pool.execute<RowDataPacket[]>("SELECT certificate_number,replacement_number,pdf FROM institutional_certificate_history WHERE application_id=?",[app]);assert.equal(archive.length,1);assert.equal(archive[0].certificate_number,previousCertificate);assert.notEqual(archive[0].replacement_number,previousCertificate);assert.deepEqual(Buffer.from(archive[0].pdf),Buffer.from(pdf));
  assert.ok(await downloadCertificate(registrar,reference));
  console.log("PASS: institutional prerequisites, assigned review, role separation, final decision locking, certificate linkage, duplicate prevention and revocation.");
 }finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

