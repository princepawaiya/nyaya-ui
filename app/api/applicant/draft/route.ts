import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {approvedPolicies} from "../../../../lib/approved-policies";
import {createHash} from "node:crypto";
import {getPool} from "../../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
import {NextResponse} from "next/server";
import {createDraft,saveDraft,getDraft,deleteDraft,draftsEnabled} from "../../../../lib/applicant-drafts";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
const response=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});

// Fixed global budget bounds anonymous requests without trusting forwarded IP headers.
async function reserveDraftRequest(){
 const scope=createHash("sha256").update("applicant-draft:global").digest("hex");
 const c=await getPool().getConnection();
 try{
  await c.beginTransaction();
  const window=Math.floor(Date.now()/60000);
  await c.execute("INSERT IGNORE INTO admin_login_limits(scope_hash,window_id,attempts) VALUES(?,?,0)",[scope,window]);
  const [rows]=await c.execute<RowDataPacket[]>("SELECT window_id,attempts FROM admin_login_limits WHERE scope_hash=? FOR UPDATE",[scope]);
  if(!rows[0])throw Error("Request counter unavailable");
  const count=Number(rows[0].window_id)===window?Number(rows[0].attempts):0;
  if(count>=30){await c.rollback();return false;}
  await c.execute("UPDATE admin_login_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,count+1,scope]);
  await c.commit();return true;
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
async function maintenanceOriginalPOST(request:Request){
 if(!draftsEnabled())return response({ok:false,message:"Draft service unavailable."},503);
 if(!institutionalWriteOrigin(request.headers.get("origin"))||!request.headers.get("content-type")?.startsWith("application/json"))return response({ok:false},403);
 try{
  if(!await reserveDraftRequest())return response({ok:false,message:"Please try again later."},429);
  const reader=request.body?.getReader();if(!reader)return response({ok:false},400);
  const parts:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>140000){await reader.cancel();return response({ok:false},413);}parts.push(value);}
  const body=JSON.parse(Buffer.concat(parts).toString("utf8"));
  if(body.action==="create"||body.action==="save"){
   const policies=await approvedPolicies();
   const hash=createHash("sha256").update(policies.privacy.bytes).digest("hex");
   if(body.privacyAcknowledged!==true||body.privacySha256!==hash)return response({ok:false,message:"Current privacy notice acknowledgement required."},400);
  }
  if(body.action==="create")return response({ok:true,...await createDraft(body.data)},201);
  if(typeof body.token!=="string")return response({ok:false},400);
  if(body.action==="delete")return await deleteDraft(body.token)?response({ok:true}):response({ok:false},404);
  if(body.action==="resume"){const draft=await getDraft(body.token);return draft?response({ok:true,...draft}):response({ok:false},404);}
  if(body.action==="save")return await saveDraft(body.token,body.data)?response({ok:true}):response({ok:false},404);
  return response({ok:false},400);
 }catch{return response({ok:false,message:"Draft request could not be processed."},400);}
}

async function maintenanceOriginalGET(){return response({available:draftsEnabled()});}

export const POST=maintenanceRoute(maintenanceOriginalPOST);

export const GET=maintenanceRoute(maintenanceOriginalGET);
