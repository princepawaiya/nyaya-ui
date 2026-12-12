import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Module} from "node:module";
import type {RowDataPacket} from "mysql2";
import type {VerifiedSession} from "../lib/admin-authorization";
import {generatePaper,candidatePaper} from "../lib/assessment-engine";
import {syntheticBank} from "./test-assessment-unit";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};
const original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
async function main(){
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33077",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci",SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED:"true",SAMANJASYA_APPLICANT_TRACKING_ENABLED:"true",SAMANJASYA_REVIEW_RECORDING_ENABLED:"true",SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED:"true"});
 const {getPool}=await import("../lib/mysql-pool");
 const {POST}=await import("../app/api/applicant/official-assessment/route");
 const {scoreExpiredAttempts}=await import("../lib/assessment-persistence");
 const {recordReview}=await import("../lib/review-records");
 const {recordInstitutionalDecision}=await import("../lib/institutional-decision");
 const pool=getPool();
 try{
  for(const file of ["005_admin_login_limits_mariadb.sql","010_applicant_tracking_mariadb.sql"]){
   const sql=(await readFile("db/"+file,"utf8")).replace(/^--.*$/gm,"");
   for(const statement of sql.split(";").map(x=>x.trim()).filter(Boolean))await pool.query(statement);
  }
  const actor=randomUUID();await pool.execute("INSERT INTO admin_accounts(id) VALUES(?)",[actor]);
  const session:VerifiedSession={userId:actor,roles:["registrar"],active:true,mfaVerified:true,expiresAt:Date.now()+600000};
  const paper=generatePaper(syntheticBank),code="a".repeat(43);
  async function fixture(){
   const id=randomUUID(),reference="SAM-2026-"+id.toUpperCase(),attempt=randomUUID();
   await pool.execute("INSERT INTO applications VALUES(?,?,?)",[id,reference,"{}"]);
   await pool.execute("INSERT INTO application_acceptances VALUES(?,?)",[id,"test-only"]);
   await pool.execute("INSERT INTO applicant_tracking(application_id,access_hash) VALUES(?,?)",[id,createHash("sha256").update(code).digest("hex")]);
   await recordReview(session,reference,{kind:"eligibility",outcome:"eligible",reasons:"Synthetic",rulesVersion:"test-only"});
   await pool.execute("INSERT INTO official_assessment_attempts(id,application_id,attempt_number,authorized_by,rules_version,paper_json) VALUES(?,?,1,?,?,?)",[attempt,id,actor,"test-only",JSON.stringify(paper)]);
   return {id,reference,attempt};
  }
  const f=await fixture();
  async function call(action:string,extra:Record<string,unknown>={},reference=f.reference,origin="https://samanjasya-odr-empanelment.samanjasya.com"){
   const response=await POST(new Request("https://samanjasya-odr-empanelment.samanjasya.com/api/applicant/official-assessment",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({reference,code,action,confirmed:true,...extra})}));
   return {status:response.status,body:await response.json()};
  }
  assert.equal((await call("status",{},f.reference,"https://evil.invalid")).status,403);
  assert.equal((await call("status",{code:"b".repeat(43)})).status,404);
  assert.equal((await call("invalid")).status,400);
  assert.equal((await call("save",{answers:{}})).status,400);
  assert.equal((await call("start",{confirmed:false})).status,400);
  const start=await call("start");assert.equal(start.body.state,"started");assert.deepEqual(start.body.answers,{});assert.deepEqual(start.body.paper,candidatePaper(paper));
  const [before]=await pool.query<RowDataPacket[]>("SELECT expires_at FROM official_assessment_attempts WHERE id=?",[f.attempt]);
  await call("start");
  const [after]=await pool.query<RowDataPacket[]>("SELECT expires_at FROM official_assessment_attempts WHERE id=?",[f.attempt]);
  assert.equal(+before[0].expires_at,+after[0].expires_at);
  const q=paper.questions[0],q2=paper.questions[1];
  assert.equal((await call("save",{answers:{unknown:2}})).status,400);
  assert.equal((await call("save",{answers:{[q.id]:4}})).status,400);
  const writes=await Promise.all([call("save",{answers:{[q.id]:q.correctIndex}}),call("save",{answers:{[q2.id]:q2.correctIndex}})]);
  assert.ok(writes.every(r=>r.status===200),JSON.stringify(writes));
  // A fresh status request represents a new page with no client answer state.
  const restored=await call("status");assert.deepEqual(restored.body.answers,{[q.id]:q.correctIndex,[q2.id]:q2.correctIndex});
  assert.equal(JSON.stringify(restored.body).includes("correctIndex"),false);
  const review={kind:"assessment",outcome:"exempted",reasons:"Synthetic",rulesVersion:"test-only",authorityReference:"Synthetic",score:null,maximumScore:null} as const;
  await assert.rejects(recordReview(session,f.reference,review),/locked/);
  await assert.rejects(recordReview(session,f.reference,{kind:"eligibility",outcome:"ineligible",reasons:"Synthetic",rulesVersion:"test-only"}),/locked/);
  await assert.rejects(recordReview({...session,mfaVerified:false},f.reference,review));
  await pool.execute("INSERT INTO institutional_authorities VALUES(?,?,?,1)",[f.id,actor,"Synthetic"]);
  const rejection={outcome:"rejected",reasonOption:"Assessment not qualified",comments:"",conflictDeclaration:"No conflict identified",authorityBasis:"Registrar authorization",noConflict:true};
  await assert.rejects(recordInstitutionalDecision({...session,roles:["committee_member"]},f.reference,rejection),/Access denied/);
  await assert.rejects(recordInstitutionalDecision(session,f.reference,rejection),/locked/);
  await pool.execute("UPDATE official_assessment_attempts SET expires_at=TIMESTAMPADD(SECOND,-1,UTC_TIMESTAMP(3)) WHERE id=?",[f.attempt]);
  // Late payload must never replace the saved answers, even at final submit.
  assert.equal((await call("submit",{answers:Object.fromEntries(paper.questions.map(q=>[q.id,q.correctIndex]))})).body.state,"expired");
  await call("status");await scoreExpiredAttempts();
  const [result]=await pool.query<RowDataPacket[]>("SELECT state,score,assessment_record_id FROM official_assessment_attempts WHERE id=?",[f.attempt]);
  assert.equal(result[0].state,"expired");assert.equal(result[0].score,2);assert.ok(result[0].assessment_record_id);
  const [records]=await pool.query<RowDataPacket[]>("SELECT COUNT(*) n FROM application_assessment_records WHERE application_id=?",[f.id]);assert.equal(Number(records[0].n),1);
  await assert.rejects(recordReview(session,f.reference,review),/locked/);
  const g=await fixture();assert.equal((await call("start",{},g.reference)).body.state,"started");
  const full=Object.fromEntries(paper.questions.map(q=>[q.id,q.correctIndex]));
  const submit=await Promise.all([call("submit",{answers:full},g.reference),call("submit",{answers:full},g.reference)]);
  assert.ok(submit.every(r=>r.body.state==="submitted"),JSON.stringify(submit));
  const [grows]=await pool.query<RowDataPacket[]>("SELECT COUNT(*) n,MAX(score) score FROM application_assessment_records WHERE application_id=?",[g.id]);assert.equal(Number(grows[0].n),1);assert.equal(Number(grows[0].score),20);
  const h=await fixture();await call("start",{},h.reference);await call("save",{answers:{[q.id]:q.correctIndex}},h.reference);
  await pool.execute("UPDATE official_assessment_attempts SET expires_at=TIMESTAMPADD(SECOND,-1,UTC_TIMESTAMP(3)) WHERE id=?",[h.attempt]);
  // No subsequent applicant request: concurrent scheduled workers finalize once.
  const counts=await Promise.all([scoreExpiredAttempts(),scoreExpiredAttempts()]);assert.equal(counts.reduce((a,b)=>a+b,0),1);
  const [hrows]=await pool.query<RowDataPacket[]>("SELECT COUNT(*) n,MAX(score) score FROM application_assessment_records WHERE application_id=?",[h.id]);assert.equal(Number(hrows[0].n),1);assert.equal(Number(hrows[0].score),1);
  const empty=await fixture();await call("start",{},empty.reference);
  await pool.execute("UPDATE official_assessment_attempts SET expires_at=TIMESTAMPADD(SECOND,-1,UTC_TIMESTAMP(3)) WHERE id=?",[empty.attempt]);
  await scoreExpiredAttempts();
  const [emptyRows]=await pool.query<RowDataPacket[]>("SELECT score FROM official_assessment_attempts WHERE id=?",[empty.attempt]);assert.equal(emptyRows[0].score,0);
  const rollback=await fixture();await call("start",{},rollback.reference);
  // Force audit failure after the attempt/result writes; the transaction must undo both.
  await pool.query("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON application_audit FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic rollback test'");
  try{assert.equal((await call("submit",{answers:full},rollback.reference)).status,503);}finally{await pool.query("DROP TRIGGER synthetic_audit_failure");}
  const [rolledBack]=await pool.query<RowDataPacket[]>("SELECT state,score,assessment_record_id FROM official_assessment_attempts WHERE id=?",[rollback.attempt]);assert.equal(rolledBack[0].state,"started");assert.equal(rolledBack[0].score,null);assert.equal(rolledBack[0].assessment_record_id,null);
  const [noResult]=await pool.query<RowDataPacket[]>("SELECT COUNT(*) n FROM application_assessment_records WHERE application_id=?",[rollback.id]);assert.equal(Number(noResult[0].n),0);
  await pool.execute("UPDATE official_assessment_attempts SET state='revoked' WHERE id=?",[rollback.attempt]);
  assert.equal((await call("save",{answers:full},rollback.reference)).body.state,"revoked");
  const scope=createHash("sha256").update("official-assessment:global").digest("hex");
  await pool.execute("UPDATE admin_login_limits SET window_id=?,attempts=120 WHERE scope_hash=?",[Math.floor(Date.now()/60000),scope]);
  assert.equal((await call("status")).status,429);
  process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED="false";
  assert.equal((await call("status")).status,503);assert.equal(await scoreExpiredAttempts(),0);
  console.log("PASS: authenticated autosave, restoration, concurrent saves/submits/workers, server timeout scoring, late-write rejection, workflow locks, MFA, origin, validation, feature gates, and result idempotency.");
 }finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
