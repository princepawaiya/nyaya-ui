import {v4InstitutionalGuardsRequired} from "./invitation-isolation";
import {getPool} from "./mysql-pool";
import type {VerifiedSession} from "./admin-authorization";
import type {RowDataPacket} from "mysql2";
type Review =
 {kind:"eligibility";outcome:"pending"|"clarification_required"|"eligible"|"ineligible";reasons:string;rulesVersion:string} |
 {kind:"assessment";outcome:"pending"|"passed"|"failed"|"exempted";reasons:string;rulesVersion:string;authorityReference:string;score:number|null;maximumScore:number|null} |
 {kind:"training";outcome:"pending"|"scheduled"|"completed"|"not_completed";notes:string;trainingReference:string;completedOn:string|null};
const validText=(v:unknown,n:number)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
export async function recordReview(session:VerifiedSession,reference:string,review:Review){
 if(process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"||!session.active||!session.mfaVerified||session.expiresAt<=Date.now()||!session.roles.some(r=>r==="registrar"||r==="assessment_officer"))throw Error("Review recording unavailable");
 if(!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(reference))throw Error("Invalid reference");
 if(review.kind==="eligibility"&&!session.roles.includes("registrar"))throw Error("Registrar eligibility authority required");
 let sql:string,values:unknown[];
 switch(review.kind){
 case "eligibility":
  if(!["pending","clarification_required","eligible","ineligible"].includes(review.outcome)||!validText(review.reasons,4000)||!validText(review.rulesVersion,100))throw Error("Invalid review");
  sql="INSERT INTO application_eligibility_reviews(application_id,officer_id,outcome,reasons,rules_version) VALUES(?,?,?,?,?)";values=[review.outcome,review.reasons.trim(),review.rulesVersion.trim()];break;
 case "assessment":
  if(!["pending","passed","failed","exempted"].includes(review.outcome)||!validText(review.reasons,4000)||!validText(review.rulesVersion,100)||!validText(review.authorityReference,255))throw Error("Invalid assessment");
  if(review.score!==null||review.maximumScore!==null){if(typeof review.score!=="number"||typeof review.maximumScore!=="number"||!Number.isFinite(review.score)||!Number.isFinite(review.maximumScore)||review.score<0||review.maximumScore<=0||review.maximumScore>99999999||review.score>review.maximumScore)throw Error("Invalid score");}
  if(["passed","failed"].includes(review.outcome)&&review.score===null)throw Error("Score required");
  if(review.outcome==="exempted"&&(review.score!==null||review.maximumScore!==null))throw Error("Score not permitted for exemption");
  sql="INSERT INTO application_assessment_records(application_id,officer_id,outcome,reasons,rules_version,authority_reference,score,maximum_score) VALUES(?,?,?,?,?,?,?,?)";values=[review.outcome,review.reasons.trim(),review.rulesVersion.trim(),review.authorityReference.trim(),review.score,review.maximumScore];break;
 case "training":
  if(!["pending","scheduled","completed","not_completed"].includes(review.outcome)||!validText(review.notes,4000)||!validText(review.trainingReference,255))throw Error("Invalid training");
  if(review.completedOn!==null){const d=new Date(review.completedOn+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(review.completedOn)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==review.completedOn||d.getTime()>Date.now())throw Error("Invalid completion date");}
  if(review.outcome==="completed"&&!review.completedOn)throw Error("Completion date required");
  if(review.outcome!=="completed"&&review.completedOn)throw Error("Completion date only permitted when completed");
  sql="INSERT INTO application_training_records(application_id,officer_id,outcome,notes,training_reference,completed_on) VALUES(?,?,?,?,?,?)";values=[review.outcome,review.notes.trim(),review.trainingReference.trim(),review.completedOn];break;
 default:throw Error("Invalid review type");
 }
 const c=await getPool().getConnection();
 try{
  await c.beginTransaction();
  const [rows]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);if(!rows.length)throw Error("Application unavailable");
  const id=rows[0].id;
  if(v4InstitutionalGuardsRequired())await (await import("./application-corrections")).guardCorrectionProgress(c,String(id));
  if(v4InstitutionalGuardsRequired())await (await import("./invitation-handover")).guardInvitationHandover(c,session,String(id),{kind:"review",review});
  if(!session.roles.includes("registrar")){const [assigned]=await c.execute<RowDataPacket[]>("SELECT account_id FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[id,session.userId]);if(!assigned.length)throw Error("Application unavailable");}
  const [final]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
  if(final.length&&final[0].outcome!=="deferred")throw Error("Final institutional decision recorded");
  if(review.kind!=="training"){
   const [acceptance]=await c.execute<RowDataPacket[]>("SELECT rules_version FROM application_acceptances WHERE application_id=?",[id]);
   if(!acceptance.length||acceptance[0].rules_version!==review.rulesVersion)throw Error("Rules version mismatch");
  }
  const [elig]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
  const [assess]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
  const [training]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_training_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
  const [attempts]=await c.execute<RowDataPacket[]>("SELECT state FROM official_assessment_attempts WHERE application_id=? ORDER BY attempt_number DESC LIMIT 1",[id]);
  if(attempts.length&&(review.kind!=="training"||["authorized","started"].includes(attempts[0].state)))throw Error("Official assessment workflow locked");
  if(review.kind==="eligibility"&&(assess.length||training.length))throw Error("Eligibility stage locked");
  if(review.kind==="assessment"){
   if(String(elig[0]?.outcome)!=="eligible")throw Error("Eligibility prerequisite not met");
   if(training.length)throw Error("Assessment stage locked");
  }
  if(review.kind==="training"&&!["passed","exempted"].includes(String(assess[0]?.outcome)))throw Error("Assessment prerequisite not met");
  await c.execute(sql,[id,session.userId,...values] as never);
  await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[id,session.userId,review.kind+"_recorded"]);
  await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}

