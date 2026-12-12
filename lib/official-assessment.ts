import {randomUUID} from "node:crypto";
import {getPool} from "./mysql-pool";
import {defaults,generatePaper,type Question} from "./assessment-engine";
import type {VerifiedSession} from "./admin-authorization";
import type {RowDataPacket} from "mysql2";

export async function authorizeOfficialAssessment(session:VerifiedSession,reference:string){
 if(process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"||process.env.SAMANJASYA_QUESTION_BANK_ENABLED!=="true"||!session.active||!session.mfaVerified||session.expiresAt<=Date.now()||!session.roles.includes("registrar"))throw Error("Official assessment unavailable");
 if(!/^SAM-[0-9]{4}-[0-9a-f-]{36}$/i.test(reference))throw Error("Invalid reference");
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);
 if(!apps.length)throw Error("Application unavailable");
 const id=apps[0].id;
 const [acceptance]=await c.execute<RowDataPacket[]>("SELECT rules_version FROM application_acceptances WHERE application_id=?",[id]);
 const [elig]=await c.execute<RowDataPacket[]>("SELECT outcome,rules_version FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 if(elig[0]?.outcome!=="eligible")throw Error("Eligibility prerequisite not met");
 if(!acceptance.length||acceptance[0].rules_version!==elig[0].rules_version)throw Error("Rules version mismatch");
 const [assess]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 if(assess.length&&assess[0].outcome!=="pending")throw Error("Assessment already determined");
 const [training]=await c.execute<RowDataPacket[]>("SELECT id FROM application_training_records WHERE application_id=? LIMIT 1",[id]);
 const [decision]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 if(training.length||(decision.length&&decision[0].outcome!=="deferred"))throw Error("Assessment stage locked");
 const [attempts]=await c.execute<RowDataPacket[]>("SELECT id FROM official_assessment_attempts WHERE application_id=? LIMIT 1",[id]);
 if(attempts.length)throw Error("Official attempt already authorized");
 const [rows]=await c.query<RowDataPacket[]>("SELECT q.question_json FROM assessment_question_versions q JOIN (SELECT question_id,MAX(version) version FROM assessment_question_versions GROUP BY question_id) l ON l.question_id=q.question_id AND l.version=q.version WHERE q.review_status='approved' LIMIT 5001");
 if(rows.length>5000)throw Error("Bank capacity exceeded");
 const paper=generatePaper(rows.map(r=>(typeof r.question_json==="string"?JSON.parse(r.question_json):r.question_json) as Question),defaults);
 const attemptId=randomUUID();
 await c.execute("INSERT INTO official_assessment_attempts(id,application_id,attempt_number,authorized_by,rules_version,paper_json) VALUES(?,?,?,?,?,?)",[attemptId,id,1,session.userId,acceptance[0].rules_version,JSON.stringify(paper)]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[id,session.userId,"official_assessment_authorized"]);
 await c.commit();
 return {attemptId,state:"authorized"};
 }catch(e){await c.rollback().catch(()=>{});throw e;}finally{c.release();}
}
