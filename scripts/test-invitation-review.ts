import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Module} from "node:module";
import type {VerifiedSession,Role} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
import {reviewReadiness,reviewReason,effectiveReview,type ReviewEvent} from "../lib/invitation-review-policy";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};
const original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
async function main(){
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33078",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci_invitation",SAMANJASYA_INVITATION_KEY:Buffer.alloc(32,7).toString("hex"),SAMANJASYA_INVITATIONS_ENABLED:"true"});
 const {getPool}=await import("../lib/mysql-pool"),{saveInvitationDraft,recordInvitationExemption}=await import("../lib/invitation-drafts");
 const {assignDocumentOfficer,uploadInvitationDocument,downloadInvitationDocument,verifyInvitationDocument}=await import("../lib/invitation-documents");
 const {listReviewDrafts,listRecommendationMembers,assignRecommendationMember,reviewWorkspace,recordInvitationReview}=await import("../lib/invitation-review");
 const pool=getPool();
 try{
  const [before]=await pool.query<RowDataPacket[]>("SELECT * FROM applications ORDER BY id");assert.equal(before.length,1);assert.equal(before[0].reference,"SYNTHETIC-SENTINEL");
  const sql=(await readFile("db/025_invitation_review_mariadb.sql","utf8")).replace(/^--.*$/gm,"").split(";").map(s=>s.trim()).filter(Boolean);
  for(let i=0;i<2;i++)for(const q of sql)await pool.query(q);
  const session=async(...roles:Role[]):Promise<VerifiedSession>=>{const userId=randomUUID();await pool.execute("INSERT INTO admin_accounts VALUES(?,1,?)",[userId,"Synthetic "+roles[0]]);for(const role of roles)await pool.execute("INSERT INTO admin_roles VALUES(?,?)",[userId,role]);return {userId,roles,active:true,mfaVerified:true,expiresAt:Date.now()+600000};};
  const admin=await session("super_admin"),registrar=await session("registrar"),officer=await session("scrutiny_officer","registrar","committee_member"),member=await session("committee_member","registrar"),otherMember=await session("committee_member"),outsider=await session("committee_member"),audit=await session("audit_officer");
  const profile={title:"Mr.",firstName:"Synthetic",lastName:"Review",email:"review@example.invalid",phone:"+919876543210",address:"Synthetic address",postalAddress:"Synthetic address",city:"Test city",state:"Test state",pinCode:"000000",country:"India",category:"Advocate",qualification:"LL.B.",barStatus:"Enrolled",barCouncil:"Synthetic council",barRegistration:"SYNTHETIC",experienceYears:"15",organisation:"Test organisation",designation:"Test designation",panel:"Bulk Arbitrator"};
  assert.throws(()=>reviewReason(""));assert.equal(reviewReadiness(profile,[],officer.userId).ready,false);
  const s:ReviewEvent={id:"s",stage:"scrutiny",outcome:"cleared",snapshot:"snapshot",assignmentId:null,priorEventId:null,actorId:"officer"};
  const r:ReviewEvent={id:"r",stage:"recommendation",outcome:"recommended",snapshot:"snapshot",assignmentId:"1",priorEventId:"s",actorId:"member"};
  const a:ReviewEvent={id:"a",stage:"registrar",outcome:"approved",snapshot:"snapshot",assignmentId:"1",priorEventId:"r",actorId:"registrar"};
  assert.equal(effectiveReview("snapshot","1","officer","member",{scrutiny:s,recommendation:r,registrar:a}).registrar?.id,"a");
  assert.equal(effectiveReview("snapshot","2","officer","member",{scrutiny:s,recommendation:r,registrar:a}).registrar,null);
  assert.equal(effectiveReview("changed","1","officer","member",{scrutiny:s,recommendation:r,registrar:a}).scrutiny,null);
  const {id}=await saveInvitationDraft(admin,undefined,undefined,profile);
  const other=await saveInvitationDraft(admin,undefined,undefined,profile);
  const registrarToken=async()=>(await reviewWorkspace(registrar,id)).token;
  await assert.rejects(listReviewDrafts(audit));await assert.rejects(reviewWorkspace({...registrar,mfaVerified:false},id));
  await assert.rejects(reviewWorkspace(otherMember,id));
  await assert.rejects(recordInvitationReview(registrar,id,await registrarToken(),"registrar","approved","Synthetic approval"));
  await assignDocumentOfficer(registrar,id,officer.userId);
  let t=await registrarToken();
  await assert.rejects(assignRecommendationMember(registrar,id,t,officer.userId,"Synthetic authority"));
  await assert.rejects(assignRecommendationMember(admin,id,t,otherMember.userId,"Synthetic authority"));
  assert.ok((await listRecommendationMembers(registrar)).some(m=>m.id===member.userId));
  await assignRecommendationMember(registrar,id,t,member.userId,"Synthetic delegation reference");
  await assert.rejects(assignRecommendationMember(registrar,id,t,otherMember.userId,"Synthetic authority"),/Review changed/);
  // Pure committee role is scoped to assignments; dual role is independently authorized via registrar.
  await assert.rejects(reviewWorkspace(outsider,id));assert.deepEqual(await listReviewDrafts(outsider),[]);
  const officerOnly={...officer,roles:["scrutiny_officer"] as Role[]},memberOnly={...member,roles:["committee_member"] as Role[]};
  assert.deepEqual(await listReviewDrafts(officerOnly),[{id,applicantName:"Synthetic Review",displayReference:null}]);assert.deepEqual(await listReviewDrafts(memberOnly),[{id,applicantName:"Synthetic Review",displayReference:null}]);
  assert.equal((await reviewWorkspace(memberOnly,id)).summary.email,undefined);
  await assert.rejects(reviewWorkspace(memberOnly,other.id));
  t=await registrarToken();await assert.rejects(recordInvitationReview(officerOnly,id,t,"scrutiny","cleared","Synthetic review"),/Incomplete verification/);
  await recordInvitationReview(officerOnly,id,t,"scrutiny","clarification_required","Synthetic clarification");
  await assert.rejects(recordInvitationReview(memberOnly,id,await registrarToken(),"recommendation","recommended","Synthetic recommendation"));
  const pdf=Buffer.from("%PDF-1.4\nSYNTHETIC\n%%EOF"),png=Buffer.from("89504e470d0a1a0a","hex"),clean=async()=>"clean" as const;
  for(const cat of ["photograph","cv","qualifications","experience","barRegistration"] as const){
   const d=await uploadInvitationDocument(admin,id,cat,cat==="photograph"?png:pdf,clean);
   await downloadInvitationDocument(officerOnly,id,d.id);await verifyInvitationDocument(officerOnly,id,d.id,"verified","Synthetic verified");
  }
  let workspace=await reviewWorkspace(officerOnly,id);assert.equal(workspace.readiness.ready,true);
  await recordInvitationReview(officerOnly,id,workspace.token,"scrutiny","cleared","Synthetic officer clearance");
  await assert.rejects(recordInvitationReview(memberOnly,id,workspace.token,"recommendation","recommended","Synthetic recommendation"),/Review changed/);
  await recordInvitationReview(memberOnly,id,await registrarToken(),"recommendation","not_recommended","Synthetic negative recommendation");
  await assert.rejects(recordInvitationReview(registrar,id,await registrarToken(),"registrar","approved","Synthetic approval"),/Recommendation required/);
  await recordInvitationReview(registrar,id,await registrarToken(),"registrar","refused","Synthetic refusal");
  assert.equal((await reviewWorkspace(registrar,id)).stages.registrar?.outcome,"refused");
  await recordInvitationReview(memberOnly,id,await registrarToken(),"recommendation","recommended","Synthetic positive recommendation");
  assert.equal((await reviewWorkspace(registrar,id)).stages.registrar,null);
  await assert.rejects(recordInvitationReview(member,id,await registrarToken(),"registrar","approved","Synthetic self approval"));
  await assert.rejects(recordInvitationReview(officer,id,await registrarToken(),"registrar","approved","Synthetic self approval"));
  await recordInvitationReview(registrar,id,await registrarToken(),"registrar","approved","Synthetic independent invitation approval");
  workspace=await reviewWorkspace(registrar,id);assert.equal(workspace.stages.registrar?.outcome,"approved");assert.ok(workspace.history.some(e=>e.actorName==="Synthetic registrar"&&e.current));
  const [stageRows]=await pool.execute<RowDataPacket[]>("SELECT encrypted_reasons FROM invitation_review_events WHERE draft_id=?",[id]);assert.ok(stageRows.every(r=>!Buffer.from(r.encrypted_reasons).includes(Buffer.from("Synthetic"))));
  // A later scrutiny event invalidates downstream evidence even with identical document/profile snapshot.
  await recordInvitationReview(officerOnly,id,workspace.token,"scrutiny","cleared","Synthetic repeat clearance");
  workspace=await reviewWorkspace(registrar,id);assert.equal(workspace.stages.recommendation,null);assert.equal(workspace.stages.registrar,null);
  await recordInvitationReview(memberOnly,id,workspace.token,"recommendation","recommended","Synthetic repeat recommendation");
  await recordInvitationReview(registrar,id,await registrarToken(),"registrar","approved","Synthetic repeat approval");
  // Changing the assigned recommending member invalidates recommendation and final stamp, not scrutiny.
  await assignRecommendationMember(registrar,id,await registrarToken(),otherMember.userId,"Synthetic reassignment");
  workspace=await reviewWorkspace(registrar,id);assert.equal(workspace.stages.scrutiny?.outcome,"cleared");assert.equal(workspace.stages.recommendation,null);
  await assert.rejects(reviewWorkspace(memberOnly,id));
  await recordInvitationReview(otherMember,id,workspace.token,"recommendation","recommended","Synthetic assigned recommendation");
  await recordInvitationReview(registrar,id,await registrarToken(),"registrar","approved","Synthetic renewed approval");
  // New document approval input is pending, and invalidates all stages.
  await uploadInvitationDocument(admin,id,"cv",Buffer.concat([pdf,Buffer.from("2")]),clean);
  workspace=await reviewWorkspace(registrar,id);assert.equal(workspace.stages.scrutiny,null);assert.equal(workspace.stages.registrar,null);assert.equal(workspace.readiness.ready,false);
  await assert.rejects(recordInvitationReview(registrar,id,workspace.token,"registrar","approved","Synthetic stale approval"));
  const oldToken=workspace.token;await saveInvitationDraft(admin,id,1,{...profile,designation:"Revised designation"});
  await assert.rejects(recordInvitationReview(officerOnly,id,oldToken,"scrutiny","clarification_required","Synthetic stale review"),/Review changed/);
  // Exemption evidence is separate, cannot substitute clearance.
  await recordInvitationExemption(registrar,id,2,{scope:"assessment",outcome:"authorized",ruleReference:"Synthetic rule",authorityReference:"Synthetic authority",reasons:"Synthetic exemption"});
  assert.equal((await reviewWorkspace(registrar,id)).stages.registrar,null);
  await pool.execute("UPDATE admin_accounts SET active=0 WHERE id=?",[otherMember.userId]);
  await assert.rejects(reviewWorkspace(otherMember,id));
  const [after]=await pool.query<RowDataPacket[]>("SELECT * FROM applications ORDER BY id");assert.deepEqual(after,before);
  console.log("PASS: independent scrutiny, completeness gates, assigned recommendation authority, stale snapshot/token invalidation, refusal, self-approval rejection, role revocation, encrypted audit stamps and unchanged application sentinel.");
 }finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
