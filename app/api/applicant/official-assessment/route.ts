import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextResponse} from "next/server";
import {createHash,timingSafeEqual} from "node:crypto";
import {getPool} from "../../../../lib/mysql-pool";
import {candidatePaper,scorePaper} from "../../../../lib/assessment-engine";
import type {RowDataPacket,ResultSetHeader} from "mysql2";
import {answersOf,paperOf,finalizeAttempt,type Attempt} from "../../../../lib/assessment-persistence";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
async function maintenanceOriginalPOST(req:Request){
 if(process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED!=="true"||process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true")return reply({message:"Assessment unavailable"},503);
 if(!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({message:"Access denied"},403);
 let b;try{
 const reader=req.body?.getReader();if(!reader)return reply({message:"Missing body"},400);
 let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16000){await reader.cancel();return reply({message:"Request too large"},413);}chunks.push(value);}
 b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(typeof b?.reference!=="string"||typeof b.code!=="string"||!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(b.reference.trim())||!/^(?:[A-Za-z0-9_-]{43}|[A-Za-z0-9]{12})$/.test(b.code.trim())||!["status","start","save","submit"].includes(b.action))throw Error();
 }catch{return reply({message:"Invalid request"},400);}
 const c=await getPool().getConnection().catch(()=>null);if(!c)return reply({message:"Assessment unavailable"},503);
 try{
 // Separate durable rate-limit transaction, including failed credential attempts.
 // Take an exclusive counter lock immediately; INSERT IGNORE can create a
 // shared-to-exclusive lock upgrade deadlock under concurrent autosaves.
 await c.beginTransaction();
 const scope=createHash("sha256").update("official-assessment:global").digest("hex"),window=Math.floor(Date.now()/60000);
 await c.execute("INSERT INTO admin_login_limits(scope_hash,window_id,attempts) VALUES(?,?,0) ON DUPLICATE KEY UPDATE scope_hash=VALUES(scope_hash)",[scope,window]);
 const [limits]=await c.execute<RowDataPacket[]>("SELECT window_id,attempts FROM admin_login_limits WHERE scope_hash=? FOR UPDATE",[scope]);
 if(!limits.length)throw Error("Counter unavailable");
 const n=Number(limits[0].window_id)===window?Number(limits[0].attempts):0;
 if(n>=120){await c.rollback();return reply({message:"Too many requests; retry shortly"},429);}
 await c.execute("UPDATE admin_login_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,n+1,scope]);await c.commit();
 await c.beginTransaction();
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[b.reference.trim().toUpperCase()]);
 const id=apps[0]?.id;
 const [tracking]=await c.execute<RowDataPacket[]>("SELECT access_hash FROM applicant_tracking WHERE application_id=? FOR UPDATE",[id??""]);
 const stored=String(tracking[0]?.access_hash??"0".repeat(64)),actual=createHash("sha256").update(b.code.trim()).digest("hex");
 if(!id||!tracking.length||!/^[a-f0-9]{64}$/.test(stored)||!timingSafeEqual(Buffer.from(stored),Buffer.from(actual))){await c.rollback();return reply({message:"Assessment unavailable"},404);}
 const [attempts]=await c.execute<Attempt[]>("SELECT *,TIMESTAMPDIFF(MICROSECOND,UTC_TIMESTAMP(3),expires_at) AS remaining_us FROM official_assessment_attempts WHERE application_id=? ORDER BY attempt_number DESC LIMIT 1 FOR UPDATE",[id]);
 const a=attempts[0];if(a&&b.action!=="status"&&(Number(a.attempt_number)>1||b.attemptId!==undefined)&&b.attemptId!==a.id){await c.rollback();return reply({message:"Examination attempt changed. Refresh and authenticate again."},409);}
 if(!a){await c.commit();return reply({state:"not_authorized"});}
 if(["submitted","expired","revoked"].includes(a.state)){await c.commit();return reply({state:a.state});}
 const [elig]=await c.execute<RowDataPacket[]>("SELECT outcome,rules_version FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 const [acceptance]=await c.execute<RowDataPacket[]>("SELECT rules_version FROM application_acceptances WHERE application_id=?",[id]);
 const [assessment]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 const [training]=await c.execute<RowDataPacket[]>("SELECT id FROM application_training_records WHERE application_id=? LIMIT 1",[id]);
 const [decision]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[id]);
 if(elig[0]?.outcome!=="eligible"||elig[0]?.rules_version!==a.rules_version||acceptance[0]?.rules_version!==a.rules_version||(assessment.length&&assessment[0].outcome!=="pending")||training.length||(decision.length&&decision[0].outcome!=="deferred")){await c.rollback();return reply({message:"Assessment unavailable"},409);}
 const paper=paperOf(a);
 const saved=answersOf(a);
 const remaining=Math.max(0,Math.ceil(Number(a.remaining_us)/1000));
 if(a.state==="authorized"){
 if(b.action==="status"){await c.commit();return reply({state:"authorized",attemptId:a.id,attemptNumber:Number(a.attempt_number),durationMinutes:paper.settings.durationMinutes});}
 if(b.action!=="start"||b.confirmed!==true){await c.rollback();return reply({message:"Explicit start confirmation required"},400);}
 await c.execute("UPDATE official_assessment_attempts SET state='started',started_at=UTC_TIMESTAMP(3),expires_at=TIMESTAMPADD(MINUTE,?,UTC_TIMESTAMP(3)) WHERE id=?",[paper.settings.durationMinutes,a.id]);
 await c.commit();return reply({state:"started",attemptId:a.id,attemptNumber:Number(a.attempt_number),remainingMs:paper.settings.durationMinutes*60000,paper:candidatePaper(paper),answers:saved});
 }
 if(a.state!=="started"){await c.rollback();return reply({message:"Assessment unavailable"},409);}
 if(remaining<=0){
 await finalizeAttempt(c,a,saved,true);await c.commit();return reply({state:"expired"});
 }
 if(!["save","submit"].includes(b.action)){await c.commit();return reply({state:"started",attemptId:a.id,attemptNumber:Number(a.attempt_number),remainingMs:remaining,paper:candidatePaper(paper),answers:saved});}
 if(b.action==="submit"&&b.confirmed!==true){await c.rollback();return reply({message:"Explicit submission confirmation required"},400);}
 try{scorePaper(paper,b.answers);}catch{await c.rollback();return reply({message:"Invalid answers"},400);}
 // Saves are patches: another tab cannot erase answers it has never loaded.
 const answers={...saved,...b.answers};
 if(b.action==="save"){
 const [updated]=await c.execute<ResultSetHeader>("UPDATE official_assessment_attempts SET answers_json=? WHERE id=? AND state='started' AND expires_at>UTC_TIMESTAMP(3)",[JSON.stringify(answers),a.id]);
 if(updated.affectedRows===1){await c.commit();return reply({state:"started",attemptId:a.id,attemptNumber:Number(a.attempt_number),remainingMs:remaining,answers});}
 }else if(await finalizeAttempt(c,a,answers,false)){
 await c.commit();return reply({state:"submitted"});
 }
 // If time elapsed during processing, score only previously persisted answers.
 await finalizeAttempt(c,a,saved,true);await c.commit();return reply({state:"expired"});
 }catch{await c.rollback().catch(()=>{});return reply({message:"Assessment temporarily unavailable"},503);}finally{c.release();}
}


export const POST=maintenanceRoute(maintenanceOriginalPOST);
