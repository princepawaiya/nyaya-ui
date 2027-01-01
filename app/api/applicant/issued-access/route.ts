import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {NextResponse} from "next/server";
import {communicationOrigin} from "@/lib/communication-isolation";
import {allowRecoveryAttempt,redeemIssuedAccess} from "@/lib/application-communications";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
async function maintenanceOriginalPOST(req:Request){
 if(process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED!=="true"||!communicationOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 try{
 if(!await allowRecoveryAttempt())return reply({ok:false},429);
 const r=req.body?.getReader();if(!r)return reply({ok:false},400);let n=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await r.read();if(done)break;n+=value.length;if(n>1024){await r.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(!b||typeof b.reference!=="string"||typeof b.token!=="string")return reply({ok:false},400);
 return reply({ok:true,result:await redeemIssuedAccess(b.reference,b.token)});
 }catch{return reply({ok:false,message:"Recovery link is invalid, expired or already used."},404);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
