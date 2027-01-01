import {randomUUID} from "node:crypto";
import {v4InstitutionalGuardsRequired} from "./invitation-isolation";
import {getPool} from "./mysql-pool";
import {defaults,generatePaper,type Question} from "./assessment-engine";
import type {VerifiedSession} from "./admin-authorization";
import type {RowDataPacket} from "mysql2";

export async function authorizeOfficialAssessment(session:VerifiedSession,reference:string,reattemptReason?:string,previousAttemptId?:string){
 if(process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"||process.env.SAMANJASYA_QUESTION_BANK_ENABLED!=="true"||!session.active||!session.mfaVerified||session.expiresAt<=Date.now()||!session.roles.includes("registrar"))throw Error("Official assessment unavailable");
 if(!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(reference))throw Error("Invalid reference");
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);
 if(!apps.length)throw Error("Application unavailable");
 const id=apps[0].id;
 if(v4InstitutionalGuardsRequired())await (await import("./application-corrections")).guardCorrectionProgress(c,String(id));
 if(v4InstitutionalGuardsRequired())await (await import("./invitation-handover")).guardInvitationHandover(c,session,String(id),{kind:"review",review:{kind:"assessment",outcome:"pending"}});
 const [acceptance]=await c.execute<RowDataPacket[]>("SELECT rules_version FROM application_acceptances WHERE application_id=?",[id]);
 const [elig]=await c.execute<RowDataPacket[]>("SELECT outcome,rules_version FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 if(elig[0]?.outcome!=="eligible")throw Error("Eligibility prerequisite not met");
 if(!acceptance.length||acceptance[0].rules_version!==elig[0].rules_version)throw Error("Rules version mismatch");
 const [assess]=await c.execute<RowDataPacket[]>("SELECT id,outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);

 const [training]=await c.execute<RowDataPacket[]>("SELECT id FROM application_training_records WHERE application_id=? LIMIT 1",[id]);
 const [decision]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 if(training.length||(decision.length&&decision[0].outcome!=="deferred"))throw Error("Assessment stage locked");
 const [attempts]=await c.execute<RowDataPacket[]>("SELECT id,state,attempt_number,assessment_record_id FROM official_assessment_attempts WHERE application_id=? ORDER BY attempt_number DESC LIMIT 1 FOR UPDATE",[id]);
 const previous=attempts[0];
 if(previous){
  if(previous.id!==previousAttemptId||!["submitted","expired"].includes(previous.state)||assess[0]?.outcome!=="failed"||String(assess[0]?.id)!==String(previous.assessment_record_id))throw Error("Reattempt not permitted");
  if(typeof reattemptReason!=="string"||!reattemptReason.trim()||reattemptReason.length>1000)throw Error("Reattempt reason required");
 }else if(previousAttemptId||reattemptReason||(assess.length&&assess[0].outcome!=="pending"))throw Error("Assessment already determined");
 const attemptNumber=previous?Number(previous.attempt_number)+1:1;
 const [rows]=await c.query<RowDataPacket[]>("SELECT q.question_json FROM assessment_question_versions q JOIN (SELECT question_id,MAX(version) version FROM assessment_question_versions GROUP BY question_id) l ON l.question_id=q.question_id AND l.version=q.version WHERE q.review_status='approved' LIMIT 5001");
 if(rows.length>5000)throw Error("Bank capacity exceeded");
 const paper=generatePaper(rows.map(r=>(typeof r.question_json==="string"?JSON.parse(r.question_json):r.question_json) as Question),defaults);
 const attemptId=randomUUID();
 await c.execute("INSERT INTO official_assessment_attempts(id,application_id,attempt_number,authorized_by,rules_version,paper_json) VALUES(?,?,?,?,?,?)",[attemptId,id,attemptNumber,session.userId,acceptance[0].rules_version,JSON.stringify(paper)]);
 if(previous)await c.execute("INSERT INTO application_assessment_records(application_id,officer_id,outcome,reasons,rules_version,authority_reference,score,maximum_score) VALUES(?,?,'pending',?,?,?,NULL,NULL)",[id,session.userId,reattemptReason!.trim(),acceptance[0].rules_version,"Reattempt "+attemptId]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[id,session.userId,previous?"official_assessment_reattempt":"official_assessment_authorized"]);
 await c.commit();
 return {attemptId,state:"authorized"};
 }catch(e){await c.rollback().catch(()=>{});throw e;}finally{c.release();}
}
