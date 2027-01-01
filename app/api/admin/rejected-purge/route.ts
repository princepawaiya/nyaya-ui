import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {purgeRejected,finishRejectedPurge} from "@/lib/rejected-purge";
export const runtime="nodejs";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function maintenanceOriginalPOST(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_REJECTED_PURGE_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session?.roles.includes("super_admin"))return reply({ok:false},403);
 try{
 const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);
 const chunks:Uint8Array[]=[];let n=0;while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>8192){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(b.action==="retry_cleanup")return reply({ok:true,...await finishRejectedPurge(session)});
 if(b.action!=="delete")return reply({ok:false},400);
 return reply({ok:true,...await purgeRejected(session,b.references,b.confirmation,b.retentionConfirmed,b.reason)});
 }catch{return reply({ok:false,message:"Deletion not confirmed. Check retention, legal holds, current register and pending cleanup before retrying."},422);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
