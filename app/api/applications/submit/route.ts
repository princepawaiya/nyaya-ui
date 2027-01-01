import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import { NextResponse } from "next/server";
import {documentCategories} from "../../../../lib/application-validation";
import { submitApplication } from "../../../../lib/submission-service";
import {createHash} from "node:crypto";
import type {RowDataPacket} from "mysql2";
import {scannerReady,scanDocument,scanDocuments} from "../../../../lib/clamav";
import { getPool,getDatabase } from "../../../../lib/mysql-pool";
import { approvedPolicies } from "../../../../lib/approved-policies";
import { reserve, markOutcome } from "../../../../lib/submission-requests";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
const submissionsAvailable=async()=>process.env.SAMANJASYA_SUBMISSIONS_ENABLED==="true"&&await scannerReady();
async function maintenanceOriginalGET(){return NextResponse.json({available:await submissionsAvailable()},{headers});}
async function maintenanceOriginalPOST(request:Request){
 if(process.env.SAMANJASYA_SUBMISSIONS_ENABLED!=="true") return NextResponse.json({success:false,message:"Applications are not open."},{status:503,headers});
 if(!await submissionsAvailable()) return NextResponse.json({success:false,message:"Application service unavailable."},{status:503,headers});
 if(!institutionalWriteOrigin(request.headers.get("origin"))||!request.headers.get("content-type")?.startsWith("multipart/form-data;"))return NextResponse.json({success:false},{status:403,headers});
 const size=Number(request.headers.get("content-length"));
 if(!Number.isSafeInteger(size)||size<=0||size>64*1024*1024) return NextResponse.json({success:false,message:"Invalid request size."},{status:413,headers});
 try {
  const c=await getPool().getConnection();
  try{await c.beginTransaction();const scope=createHash("sha256").update("submission-global").digest("hex"),window=Math.floor(Date.now()/60000);await c.execute("INSERT IGNORE INTO admin_login_limits(scope_hash,window_id,attempts) VALUES(?,?,0)",[scope,window]);const [rows]=await c.execute<RowDataPacket[]>("SELECT window_id,attempts FROM admin_login_limits WHERE scope_hash=? FOR UPDATE",[scope]);const n=Number(rows[0]?.window_id)===window?Number(rows[0].attempts):0;if(n>=2){await c.rollback();return NextResponse.json({success:false,message:"Service busy. Try again later."},{status:429,headers});}await c.execute("UPDATE admin_login_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,n+1,scope]);await c.commit();}catch(e){await c.rollback();throw e;}finally{c.release();}
  const reader=request.body?.getReader();if(!reader)throw Error("Missing body");const chunks:Uint8Array[]=[];let total=0;const deadline=Date.now()+30000;const timer=setTimeout(()=>{void reader.cancel().catch(()=>{});},30000);try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>size||total>64*1024*1024){await reader.cancel();throw Error("Upload too large");}chunks.push(value);}}finally{clearTimeout(timer);}if(total!==size||Date.now()>=deadline)throw Error("Incomplete upload");
  const input=await new Response(Buffer.concat(chunks),{headers:{"Content-Type":request.headers.get("content-type")!}}).formData();
  const count=request.headers.get("x-document-count");
  const actual=documentCategories.reduce((n,key)=>n+input.getAll(key).filter(v=>typeof v!=="string"&&v.size>0).length,0);
  if(!count||! /^[1-6]$/.test(count)||Number(count)!==actual)return NextResponse.json({ok:false,errors:["Document attachments are missing or incomplete. Please reselect your files."]},{status:400,headers});
  const rulesSha256=input.getAll("rulesSha256");
  const privacySha256=input.getAll("privacySha256");
  if(rulesSha256.length!==1||privacySha256.length!==1||typeof rulesSha256[0]!=="string"||typeof privacySha256[0]!=="string"||! /^[a-f0-9]{64}$/.test(rulesSha256[0])||! /^[a-f0-9]{64}$/.test(privacySha256[0])) return NextResponse.json({success:false,message:"Policy acceptance required."},{status:400,headers});
  input.delete("rulesSha256");
  input.delete("privacySha256");
  const result=await submitApplication({database:getDatabase(),approvedPolicies,reserve,markOutcome,scan:scanDocument,scanBatch:scanDocuments},input,request.headers.get("x-request-id")??"",{rulesSha256:rulesSha256[0],privacySha256:privacySha256[0]});
  return NextResponse.json(result,{status:result.ok?201:400,headers});
 } catch {
  return NextResponse.json({success:false,message:"Application could not be processed."},{status:503,headers});
 }
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
