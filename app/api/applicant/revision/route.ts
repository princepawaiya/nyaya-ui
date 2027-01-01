import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {parsedScope} from "../../../../lib/application-corrections";
import {NextResponse} from "next/server";
import {getPool} from "../../../../lib/mysql-pool";
import {loadRevisionState,reviseApplication} from "../../../../lib/application-revision";
import {digest,referenceValid,codeValid} from "../../../../lib/applicant-recovery";
import {scannerReady,scanDocuments} from "../../../../lib/clamav";
import {approvedPolicies} from "../../../../lib/approved-policies";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function maintenanceOriginalPOST(req:Request){
 if(process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED!=="true"||process.env.SAMANJASYA_PROGRESS_UPDATES_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin")))return reply({ok:false},403);
 try{
 const reference=(req.headers.get("x-application-reference")??"").trim().toUpperCase(),code=req.headers.get("x-application-code")??"";if(!referenceValid(reference)||!codeValid(code))return reply({ok:false},400);
 const c=await getPool().getConnection();try{await c.beginTransaction();const window=Math.floor(Date.now()/60000);for(const [key,limit] of [["revision:global",20],["revision:"+reference,5]] as const){const scope=digest(key);await c.execute("INSERT IGNORE INTO admin_login_limits(scope_hash,window_id,attempts) VALUES(?,?,0)",[scope,window]);const [r]=await c.execute<RowDataPacket[]>("SELECT window_id,attempts FROM admin_login_limits WHERE scope_hash=? FOR UPDATE",[scope]);const n=Number(r[0].window_id)===window?Number(r[0].attempts):0;if(n>=limit){await c.rollback();return reply({ok:false},429);}await c.execute("UPDATE admin_login_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,n+1,scope]);}await c.commit();await c.beginTransaction();const s=await loadRevisionState(c,reference,code);await c.commit();if(s&&req.headers.get("x-revision-action")==="check"){const [rows]=await getPool().execute<RowDataPacket[]>("SELECT id,recorded_at FROM application_revisions WHERE application_id=? AND id=?",[s.id,req.headers.get("x-request-id")??""]);return reply({ok:true,committed:rows.length>0,canEdit:s.allowed,documentCount:s.docs.length});}if(!s?.allowed)return reply({ok:false,message:"No open correction request."},403);if(req.headers.get("x-revision-action")==="load")return reply({ok:true,data:s.data,documents:s.docs.map(d=>String(d.category)),correction:s.correction?{scope:parsedScope(s.correction),message:s.correction.public_message}:undefined});}catch(e){await c.rollback();throw e;}finally{c.release();}
 if(process.env.SAMANJASYA_SUBMISSIONS_ENABLED!=="true"||!await scannerReady()||!req.headers.get("content-type")?.startsWith("multipart/form-data;"))return reply({ok:false},503);
 const size=Number(req.headers.get("content-length"));if(!Number.isSafeInteger(size)||size<1||size>64*1024*1024)return reply({ok:false},413);
 const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);let n=0;const chunks:Uint8Array[]=[];const deadline=Date.now()+30000;const timer=setTimeout(()=>{void reader.cancel().catch(()=>{});},30000);try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>size){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}}finally{clearTimeout(timer);}if(n!==size||Date.now()>=deadline)return reply({ok:false},400);
 const form=await new Response(Buffer.concat(chunks),{headers:{"Content-Type":req.headers.get("content-type")!}}).formData();const rulesSha256=form.get("rulesSha256"),privacySha256=form.get("privacySha256");if(typeof rulesSha256!=="string"||typeof privacySha256!=="string")return reply({ok:false},400);form.delete("rulesSha256");form.delete("privacySha256");const result=await reviseApplication(reference,code,form,await approvedPolicies(),{rulesSha256,privacySha256},req.headers.get("x-request-id")??"",scanDocuments);return reply(result,result.ok?201:400);
 }catch(e){const message=e instanceof Error?e.message:"";const safe=["Revision unavailable","Invalid revision request","Registered contact details cannot be changed here","Existing documents cannot be replaced here; contact the Registrar","Application changed during screening","Policy changed; applicant must review and accept again","Unsupported document format","Unrequested application field changed","Upload only all requested documents","No requested correction made","Photograph must be JPEG or PNG"];if(safe.includes(message))return reply({ok:false,errors:[message]},400);console.error("Revision failure",String((e as {code?:string})?.code??"unknown"));return reply({ok:false,message:"Revision could not be confirmed."},503);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
