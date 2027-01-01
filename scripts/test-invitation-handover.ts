import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Module} from "node:module";
import type {VerifiedSession,Role} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
import {institutionalWriteOrigin} from "../lib/invitation-isolation";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};const original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
async function main(){
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33078",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci_invitation",SAMANJASYA_INVITATION_KEY:Buffer.alloc(32,7).toString("hex"),SAMANJASYA_INVITATIONS_ENABLED:"true",SAMANJASYA_COMMUNICATIONS_ENABLED:"false",SAMANJASYA_INVITATION_ORIGIN:"https://synthetic.example.invalid",SAMANJASYA_REVIEW_RECORDING_ENABLED:"true",SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED:"true"});
 assert.equal(institutionalWriteOrigin("https://synthetic.example.invalid"),true);assert.equal(institutionalWriteOrigin("https://samanjasya-odr-empanelment.samanjasya.com"),false);
 const {getPool}=await import("../lib/mysql-pool"),{saveInvitationDraft,recordInvitationExemption}=await import("../lib/invitation-drafts");
 const {assignDocumentOfficer,uploadInvitationDocument,downloadInvitationDocument,verifyInvitationDocument}=await import("../lib/invitation-documents");
 const {assignRecommendationMember,reviewWorkspace,recordInvitationReview}=await import("../lib/invitation-review");
 const {linkInvitation,handoverWorkspace,matchingIdentity}=await import("../lib/invitation-handover");
 const {recordReview}=await import("../lib/review-records"),{recordInstitutionalDecision}=await import("../lib/institutional-decision"),{certificateAction,downloadCertificate}=await import("../lib/institutional-certificate");
 const pool=getPool();
 try{
  const [before]=await pool.query<RowDataPacket[]>("SELECT id,reference FROM applications ORDER BY id");assert.equal(before.length,1);assert.equal(before[0].reference,"SYNTHETIC-SENTINEL");
  // Extend only the disposable Batch 1 synthetic fixture. No production schema changes.
  for(const sql of ["ALTER TABLE applications ADD applicant_data JSON NULL, ADD status VARCHAR(32) NOT NULL DEFAULT 'received', ADD UNIQUE(reference)","CREATE TABLE application_acceptances(application_id CHAR(36) PRIMARY KEY,rules_version VARCHAR(100),rules_sha256 CHAR(64),privacy_version VARCHAR(100),privacy_sha256 CHAR(64),truth_accepted TINYINT,discretion_accepted TINYINT,rules_accepted TINYINT,privacy_accepted TINYINT)","CREATE TABLE application_documents(id CHAR(36) PRIMARY KEY,application_id CHAR(36),category VARCHAR(40),sha256 CHAR(64),byte_count INT,review_status VARCHAR(32))","CREATE TABLE application_audit(id BIGINT AUTO_INCREMENT PRIMARY KEY,application_id CHAR(36),actor_id VARCHAR(64),event_type VARCHAR(100))"])await pool.query(sql);
  for(const file of ["006_scrutiny_mariadb.sql","007_eligibility_assessment_training_mariadb.sql","008_institutional_decisions_mariadb.sql","016_official_assessment_mariadb.sql","017_final_approval_mariadb.sql","019_certificate_signatories_mariadb.sql","021_certificate_reissuance_mariadb.sql","026_invitation_handover_mariadb.sql","027_application_communications_mariadb.sql"]){
   const sql=(await readFile("db/"+file,"utf8")).replace(/^--.*$/gm,"");for(const q of sql.split(";").map(s=>s.trim()).filter(Boolean))await pool.query(q);
  }
  const session=async(role:Role):Promise<VerifiedSession>=>{const userId=randomUUID();await pool.execute("INSERT INTO admin_accounts VALUES(?,1,?)",[userId,"Synthetic "+role]);await pool.execute("INSERT INTO admin_roles VALUES(?,?)",[userId,role]);return {userId,roles:[role],active:true,mfaVerified:true,expiresAt:Date.now()+600000};};
  const admin=await session("super_admin"),registrar=await session("registrar"),officer=await session("scrutiny_officer"),member=await session("committee_member"),assessor=await session("assessment_officer");
  const profile={title:"Mr.",firstName:"Synthetic",lastName:"Handover",email:"handover@example.invalid",phone:"+919876543210",address:"Synthetic address",postalAddress:"Synthetic address",city:"Test city",state:"Test state",pinCode:"000000",country:"India",category:"Advocate",qualification:"LL.B.",barStatus:"Enrolled",barCouncil:"Synthetic council",barRegistration:"SYNTHETIC",experienceYears:"15",organisation:"Test organisation",designation:"Test designation",panel:"Bulk Arbitrator"};
  assert.equal(matchingIdentity(profile,{...profile,email:" OTHER@example.invalid"}),false);
  const makeApplication=async(email=profile.email,consent=true)=>{
   const id=randomUUID(),reference="SAM-2026-"+id.toUpperCase();
   await pool.execute("INSERT INTO applications(id,reference,applicant_data,status) VALUES(?,?,?,'received')",[id,reference,JSON.stringify({...profile,email})]);
   await pool.execute("INSERT INTO application_acceptances VALUES(?,?,?,?,?,?,?,?,?)",[id,"test-only","a".repeat(64),"privacy-test","b".repeat(64),1,1,1,consent?1:0]);
   await pool.execute("INSERT INTO application_documents VALUES(?,?,?,?,?,?)",[randomUUID(),id,"cv","c".repeat(64),100,"scanned_clean"]);
   return {id,reference};
  };
  const draft=async(formal:boolean)=>{
   const {id}=await saveInvitationDraft(admin,undefined,undefined,profile);
   if(formal)await recordInvitationExemption(registrar,id,1,{scope:"assessment",outcome:"authorized",ruleReference:"Synthetic rule provision",authorityReference:"Synthetic authority",reasons:"Synthetic rationale"});
   await assignDocumentOfficer(registrar,id,officer.userId);
   const tok=async()=>(await reviewWorkspace(registrar,id)).token;
   await assignRecommendationMember(registrar,id,await tok(),member.userId,"Synthetic delegation");
   const pdf=Buffer.from("%PDF-1.4\nSYNTHETIC\n%%EOF"),png=Buffer.from("89504e470d0a1a0a","hex"),clean=async()=>"clean" as const;
   for(const cat of ["photograph","cv","qualifications","experience","barRegistration"] as const){const d=await uploadInvitationDocument(admin,id,cat,cat==="photograph"?png:pdf,clean);await downloadInvitationDocument(officer,id,d.id);await verifyInvitationDocument(officer,id,d.id,"verified","Synthetic verified");}
   await recordInvitationReview(officer,id,await tok(),"scrutiny","cleared","Synthetic clearance");
   await recordInvitationReview(member,id,await tok(),"recommendation","recommended","Synthetic recommendation");
   await recordInvitationReview(registrar,id,await tok(),"registrar","approved","Synthetic invitation approval");
   return {id,token:await tok()};
  };
  const d=await draft(true),a=await makeApplication(),wrong=await makeApplication("wrong@example.invalid"),unaccepted=await makeApplication(profile.email,false);
  const link=async(id:string,token:string,reference:string,version="test-only")=>linkInvitation(registrar,id,token,reference,"Synthetic applicant authority",version);
  await assert.rejects(linkInvitation(admin,d.id,d.token,a.reference,"Synthetic consent","test-only"));
  await assert.rejects(link(d.id,"wrong",a.reference),/Review changed/);
  await assert.rejects(link(d.id,d.token,wrong.reference),/mismatch/);
  await assert.rejects(link(d.id,d.token,unaccepted.reference),/acceptance/);
  await assert.rejects(link(d.id,d.token,a.reference,"wrong"),/version mismatch/);
  const [appBefore]=await pool.execute<RowDataPacket[]>("SELECT * FROM applications WHERE id=?",[a.id]);
  await link(d.id,d.token,a.reference);
  await assert.rejects(link(d.id,d.token,a.reference));
  const w=await handoverWorkspace(registrar,d.id);assert.ok(w.linked&&w.current&&w.formalExemption);
  if(!w.linked||!w.formalExemption)throw Error("Missing formal evidence");
  const formal=w.formalExemption;
  const assessment={kind:"assessment",outcome:"exempted",rulesVersion:formal.rulesVersion,authorityReference:formal.authorityReference,reasons:formal.reasons,score:null,maximumScore:null} as const;
  const eligibility={kind:"eligibility",outcome:"eligible",rulesVersion:"test-only",reasons:"Synthetic eligibility"} as const;
  const training={kind:"training",outcome:"completed",notes:"Synthetic completed",trainingReference:"Synthetic training",completedOn:new Date().toISOString().slice(0,10)} as const;
  const decision={outcome:"approved",reasonOption:"Approved under applicable assessment exemption",comments:"Synthetic",conflictDeclaration:"No conflict identified",authorityBasis:"Registrar authorization",noConflict:true,panel:profile.panel};
  const signatories=[{name:"Synthetic Registrar",title:"Registrar"},{name:"Synthetic Director",title:"Director"}];
  await assert.rejects(recordReview(registrar,a.reference,assessment),/Eligibility prerequisite/);
  await recordReview(registrar,a.reference,eligibility);
  await assert.rejects(recordReview(registrar,a.reference,{...assessment,reasons:"Invalid evidence"}),/Formal|formal/);
  await pool.execute("INSERT INTO institutional_authorities VALUES(?,?,?,1)",[a.id,assessor.userId,"Synthetic authority"]);
  await assert.rejects(recordReview(assessor,a.reference,assessment));
  await recordReview(registrar,a.reference,assessment);
  await assert.rejects(recordReview(registrar,a.reference,assessment),/Assessment already determined/);
  await assert.rejects(recordInstitutionalDecision(registrar,a.reference,decision),/Prerequisites incomplete/);
  await assert.rejects(certificateAction(registrar,a.reference,{action:"issue",signatories}));
  await recordReview(assessor,a.reference,training);
  await assert.rejects(recordInstitutionalDecision(admin,a.reference,{...decision,authorityBasis:"Super Admin authorization"}));
  await assert.rejects(recordInstitutionalDecision(registrar,a.reference,{...decision,panel:"Mediator"}),/panel mismatch/);
  await recordInstitutionalDecision(registrar,a.reference,decision);
  await assert.rejects(certificateAction(registrar,a.reference,{action:"issue",signatories:[]}));
  const preview=await certificateAction(registrar,a.reference,{action:"preview",signatories});assert.equal(Buffer.from(preview!).subarray(0,5).toString(),"%PDF-");
  await certificateAction(registrar,a.reference,{action:"issue",signatories});
  const pdf=await downloadCertificate(registrar,a.reference);assert.equal(Buffer.from(pdf).subarray(0,5).toString(),"%PDF-");
  await assert.rejects(certificateAction(registrar,a.reference,{action:"issue",signatories}));
  const [appAfter]=await pool.execute<RowDataPacket[]>("SELECT * FROM applications WHERE id=?",[a.id]);assert.deepEqual(appAfter,appBefore);
  // No waiver for the standard route and no retrospective linking.
  const standard=await draft(false),b=await makeApplication(),progressed=await makeApplication();
  await recordReview(registrar,progressed.reference,eligibility);
  await assert.rejects(link(standard.id,standard.token,progressed.reference),/already progressed/);
  await link(standard.id,standard.token,b.reference);
  await recordReview(registrar,b.reference,eligibility);
  await assert.rejects(recordReview(registrar,b.reference,assessment),/formal exemption/);
  await recordReview(registrar,b.reference,{...assessment,outcome:"passed",score:18,maximumScore:20});
  await recordReview(registrar,b.reference,training);
  await pool.execute("UPDATE applications SET applicant_data=? WHERE id=?",[JSON.stringify({...profile,designation:"Changed"}),b.id]);
  await assert.rejects(recordInstitutionalDecision(registrar,b.reference,decision),/changed/);
  await pool.execute("UPDATE applications SET applicant_data=? WHERE id=?",[JSON.stringify(profile),b.id]);
  process.env.SAMANJASYA_INVITATIONS_ENABLED="false";
  await assert.rejects(recordInstitutionalDecision(registrar,b.reference,decision),/disabled/);
  process.env.SAMANJASYA_INVITATIONS_ENABLED="true";
  await saveInvitationDraft(admin,standard.id,1,{...profile,designation:"Edited invite"});
  await assert.rejects(recordInstitutionalDecision(registrar,b.reference,decision),/Current invitation approval/);
  const [sentinel]=await pool.execute<RowDataPacket[]>("SELECT id,reference FROM applications WHERE id=?",[before[0].id]);assert.deepEqual(sentinel,before);
  assert.deepEqual(await downloadCertificate(registrar,a.reference),pdf);
  console.log("PASS: applicant consent and identity, immutable linkage, authorized assessment exemption, mandatory training, existing certificate PDF, no duplicate issuance, stale source guards and unchanged legacy sentinel.");
 }finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
