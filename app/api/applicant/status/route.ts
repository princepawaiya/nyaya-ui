import {v41FixtureEnabled,matchSyntheticApplicant,requestSyntheticRecovery} from "../../../../lib/v41-applicant-mail";
import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {validApplicationReference,displayTablesAvailable} from "../../../../lib/application-reference-lookup";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {correctionEnabled} from "../../../../lib/correction-policy";
import {publicCorrectionJourney} from "../../../../lib/application-corrections";
import {NextResponse} from "next/server";
import {createHash,timingSafeEqual} from "node:crypto";
import {getPool} from "../../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const enabled=()=>process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED==="true";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function maintenanceOriginalGET(){return reply({available:enabled(),...(v41FixtureEnabled()?{emailTracking:true}:{})});}
async function maintenanceOriginalPOST(req:Request){
 if(!enabled())return reply({ok:false},503);
 if(!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 try{
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 const scope=createHash("sha256").update("applicant-tracking:global").digest("hex"),window=Math.floor(Date.now()/60000);
 await c.execute("INSERT IGNORE INTO admin_login_limits(scope_hash,window_id,attempts) VALUES(?,?,0)",[scope,window]);
 const [limits]=await c.execute<RowDataPacket[]>("SELECT window_id,attempts FROM admin_login_limits WHERE scope_hash=? FOR UPDATE",[scope]);
 if(!limits[0])throw Error("Counter unavailable");
 const n=Number(limits[0].window_id)===window?Number(limits[0].attempts):0;
 if(n>=30){await c.rollback();return reply({ok:false},429);}
 await c.execute("UPDATE admin_login_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,n+1,scope]);await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
 const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);
 const chunks:Uint8Array[]=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(v41FixtureEnabled()&&b&&typeof b.email==="string"){
  const c=await getPool().getConnection();
  try{
   await c.beginTransaction();
   if(b.action==="request_recovery"){
    await requestSyntheticRecovery(c,b);await c.commit();
    return reply({ok:true,message:"If the submitted email is eligible, the institution will review the request."});
   }
   const matched=await matchSyntheticApplicant(c,b);
   await c.commit();
   if(!matched)return reply({ok:false},404);
   b.reference=matched.reference;
  }catch(e){await c.rollback();throw e;}finally{c.release();}
 }
 if(typeof b?.reference!=="string"||typeof b.code!=="string"||!validApplicationReference(b.reference)||!/^(?:[A-Za-z0-9_-]{43}|[A-Za-z0-9]{12})$/.test(b.code.trim()))return reply({ok:false},400);
 const reference=b.reference.trim().toUpperCase();

 const [direct]=await getPool().execute<RowDataPacket[]>(
  "SELECT t.access_hash,a.id AS application_id,a.reference AS internal_reference FROM applicant_tracking t JOIN applications a ON a.id=t.application_id WHERE a.reference=?",
  [reference]
 );

 const candidates=new Map<string,RowDataPacket>();

 for(const row of direct)
  candidates.set(String(row.application_id),row);

 if(await displayTablesAvailable()){

  const [aliases]=await getPool().execute<RowDataPacket[]>(
   "SELECT t.access_hash,a.id AS application_id,a.reference AS internal_reference FROM application_display_references d JOIN applications a ON a.id=d.application_id JOIN applicant_tracking t ON t.application_id=a.id WHERE d.display_reference=?",
   [reference]
  );

  for(const row of aliases)
   candidates.set(String(row.application_id),row);
 }

 const rows=candidates.size===1
  ?[...candidates.values()]
  :[];
 const stored=String(rows[0]?.access_hash??"0".repeat(64)),actual=createHash("sha256").update(b.code.trim()).digest("hex");
 if(!/^[a-f0-9]{64}$/.test(stored)||!timingSafeEqual(Buffer.from(stored),Buffer.from(actual))||!rows.length)return reply({ok:false},404);
 // Only coarse progress indicators, and only when the institution enables their release.
 // Never expose internal notes, scores, officer identities or unreleased outcomes.
 if(process.env.SAMANJASYA_PROGRESS_UPDATES_ENABLED!=="true")return reply({ok:true,internalReference:String(rows[0].internal_reference),status:"Application received — contact the institution for further updates."});
 const id=rows[0].application_id;
 const [observations]=await getPool().execute<RowDataPacket[]>("SELECT message,recorded_at FROM applicant_observations WHERE application_id=? ORDER BY id DESC LIMIT 100",[id]);
 const [documents]=await getPool().execute<RowDataPacket[]>("SELECT category FROM application_documents WHERE application_id=?",[id]);
 const [cert]=await getPool().execute<RowDataPacket[]>("SELECT c.certificate_number FROM institutional_certificates c JOIN institutional_decisions d ON d.id=c.decision_id AND d.application_id=c.application_id WHERE c.application_id=? AND c.revoked_at IS NULL AND d.outcome=\x27approved\x27 AND UTC_DATE() BETWEEN d.starts_on AND d.ends_on",[id]);
 const [progress]=await getPool().execute<RowDataPacket[]>("SELECT (SELECT outcome FROM application_scrutiny WHERE application_id=? ORDER BY id DESC LIMIT 1) AS scrutiny,(SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1) AS eligibility,(SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1) AS assessment,(SELECT outcome FROM application_training_records WHERE application_id=? ORDER BY id DESC LIMIT 1) AS training,EXISTS(SELECT 1 FROM institutional_decisions WHERE application_id=?) AS decision_recorded",[id,id,id,id,id]);
 const p=progress[0];
 let status="Application received";
 if(p){
  if(Number(p.decision_recorded)===1||p.training==="completed")status="Institutional review — contact the institution for further updates.";
  else if(p.training||p.assessment==="passed"||p.assessment==="exempted")status="ODR training stage";
  else if(p.assessment||p.eligibility==="eligible")status="Assessment stage";
  else if(p.eligibility==="clarification_required"||(!p.eligibility&&p.scrutiny==="clarification_required"))status="Clarification required — contact contact@samanjasya.com with your application reference.";
  else if(p.eligibility||p.scrutiny==="ready_for_eligibility_review")status="Eligibility review";
  else if(p.scrutiny)status="Preliminary scrutiny";
 }
 const [revisions]=await getPool().execute<RowDataPacket[]>("SELECT EXISTS(SELECT 1 FROM application_revisions r WHERE r.application_id=? AND r.recorded_at>=COALESCE((SELECT MAX(recorded_at) FROM application_scrutiny WHERE application_id=?),\x271000-01-01\x27) AND r.recorded_at>=COALESCE((SELECT MAX(recorded_at) FROM application_eligibility_reviews WHERE application_id=?),\x271000-01-01\x27)) AS awaiting",[id,id,id]);
 const awaiting=Number(revisions[0].awaiting)===1;
 if(awaiting)status="Corrected application received — awaiting scrutiny";
 const certificateAvailable=process.env.SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED==="true"&&cert.length>0;
 if(certificateAvailable)status="Empanelled — certificate available";
 const assessmentEnabled=process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED==="true"&&process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED==="true";
 let examination: {state:string;attemptNumber:number}|undefined;
 if(assessmentEnabled&&!awaiting){const [attempts]=await getPool().execute<RowDataPacket[]>("SELECT state,attempt_number FROM official_assessment_attempts WHERE application_id=? ORDER BY attempt_number DESC LIMIT 1",[id]);const a=attempts[0];if(a&&["authorized","started","submitted","expired","revoked"].includes(a.state))examination={state:String(a.state),attemptNumber:Number(a.attempt_number)};}
 let correction:Awaited<ReturnType<typeof publicCorrectionJourney>>;
 if(correctionEnabled()){const c=await getPool().getConnection();try{await c.beginTransaction();const [verified]=await c.execute<RowDataPacket[]>("SELECT a.id FROM applications a JOIN applicant_tracking t ON t.application_id=a.id WHERE a.id=? AND t.access_hash=? FOR UPDATE",[id,actual]);if(!verified.length){await c.rollback();return reply({ok:false},404);}correction=await publicCorrectionJourney(c,String(id));await c.commit();}catch(e){await c.rollback();throw e;}finally{c.release();}}
 if(correction?.active){status=correction.active.state==="open"?"Correction requested":"Corrected application received — awaiting scrutiny";examination=undefined;}
 return reply({ok:true,internalReference:String(rows[0].internal_reference),status,correction,examination,observations,documents:documents.map(d=>String(d.category)),certificateAvailable,canUpload:correctionEnabled()?correction?.active?.state==="open":!awaiting&&(p?.scrutiny==="clarification_required"||p?.eligibility==="clarification_required")&&(!p.eligibility||["pending","clarification_required"].includes(p.eligibility))&&!p.assessment&&!p.training&&Number(p.decision_recorded)===0});
 }catch{return reply({ok:false},503);}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
