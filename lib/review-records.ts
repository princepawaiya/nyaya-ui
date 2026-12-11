import {getPool} from "./mysql-pool";
import type {VerifiedSession} from "./admin-authorization";
import type {RowDataPacket} from "mysql2";
type Review =
 {kind:"eligibility";outcome:"pending"|"clarification_required"|"eligible"|"ineligible";reasons:string;rulesVersion:string} |
 {kind:"assessment";outcome:"pending"|"passed"|"failed"|"exempted";reasons:string;rulesVersion:string;authorityReference:string;score:number|null;maximumScore:number|null} |
 {kind:"training";outcome:"pending"|"scheduled"|"completed"|"not_completed";notes:string;trainingReference:string;completedOn:string|null};
const validText=(v:unknown,n:number)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
export async function recordReview(session:VerifiedSession,reference:string,review:Review){
 // Until institutional delegation and assignment controls are approved, recording is disabled.
 if(process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"||!session.active||!session.mfaVerified||session.expiresAt<=Date.now()||!session.roles.includes("registrar"))throw Error("Review recording unavailable");
 if(!/^SAM-[0-9]{4}-[0-9a-f-]{36}$/i.test(reference))throw Error("Invalid reference");
 let sql:string,values:unknown[];
 switch(review.kind){
 case "eligibility":
 if(!["pending","clarification_required","eligible","ineligible"].includes(review.outcome)||!validText(review.reasons,4000)||!validText(review.rulesVersion,100))throw Error("Invalid review");
 sql="INSERT INTO application_eligibility_reviews(application_id,officer_id,outcome,reasons,rules_version) VALUES(?,?,?,?,?)";values=[review.outcome,review.reasons,review.rulesVersion];break;
 case "assessment":
 if(!["pending","passed","failed","exempted"].includes(review.outcome)||!validText(review.reasons,4000)||!validText(review.rulesVersion,100)||!validText(review.authorityReference,255))throw Error("Invalid assessment");
 if(review.score!==null||review.maximumScore!==null){if(typeof review.score!=="number"||typeof review.maximumScore!=="number"||!Number.isFinite(review.score)||!Number.isFinite(review.maximumScore)||review.score<0||review.maximumScore<=0||review.maximumScore>99999999||review.score>review.maximumScore)throw Error("Invalid score");}
 if(["passed","failed"].includes(review.outcome)&&review.score===null)throw Error("Score required");
 sql="INSERT INTO application_assessment_records(application_id,officer_id,outcome,reasons,rules_version,authority_reference,score,maximum_score) VALUES(?,?,?,?,?,?,?,?)";values=[review.outcome,review.reasons,review.rulesVersion,review.authorityReference,review.score,review.maximumScore];break;
 case "training":
 if(!["pending","scheduled","completed","not_completed"].includes(review.outcome)||!validText(review.notes,4000)||!validText(review.trainingReference,255))throw Error("Invalid training");
 if(review.completedOn!==null){const d=new Date(review.completedOn+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(review.completedOn)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==review.completedOn||d.getTime()>Date.now())throw Error("Invalid completion date");}
 if(review.outcome==="completed"&&!review.completedOn)throw Error("Completion date required");
 sql="INSERT INTO application_training_records(application_id,officer_id,outcome,notes,training_reference,completed_on) VALUES(?,?,?,?,?,?)";values=[review.outcome,review.notes,review.trainingReference,review.completedOn];break;
 default:throw Error("Invalid review type");
 }
 const c=await getPool().getConnection();
 try{await c.beginTransaction();const [rows]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);if(!rows.length)throw Error("Application unavailable");
 await c.execute(sql,[rows[0].id,session.userId,...values] as never);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[rows[0].id,session.userId,review.kind+"_recorded"]);await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
