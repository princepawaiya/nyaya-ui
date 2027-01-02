import {NextRequest,NextResponse} from "next/server";
import {maintenanceRoute} from "@/lib/maintenance-route";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {v41StoreEnabled,listSyntheticSenders,configureSyntheticSender,retireSyntheticSender,setSyntheticGrant,draftSyntheticUpdate,requestSyntheticOtp,authorizeSyntheticUpdate,syntheticHistory,syntheticRecoveryQueue,listSyntheticTeam,listSyntheticDocuments,syntheticTeamHistory} from "@/lib/v41-mail-store";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
async function session(req:NextRequest){
 if(!v41StoreEnabled())return null;
 return verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
}
async function get(req:NextRequest){
 const s=await session(req);if(!s)return reply({ok:false},403);
 try{
  if(req.nextUrl.searchParams.get("view")==="recovery")return reply({ok:true,result:await syntheticRecoveryQueue(s)});
  const id=req.nextUrl.searchParams.get("applicationId");
  const view=req.nextUrl.searchParams.get("view");
  if(view==="team")return reply({ok:true,result:await listSyntheticTeam(s)});
  if(view==="team-history")return reply({ok:true,result:await syntheticTeamHistory(s)});
  if(view==="documents")return reply({ok:true,result:await listSyntheticDocuments(s,id??"",req.nextUrl.searchParams.get("senderId")??"")});
  return reply({ok:true,result:id?await syntheticHistory(s,id):await listSyntheticSenders(s)});
 }catch{return reply({ok:false,message:"Mail workspace unavailable."},422);}
}
async function post(req:NextRequest){
 if(req.headers.get("origin")!==process.env.SAMANJASYA_INVITATION_ORIGIN||req.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({ok:false},403);
 const s=await session(req);if(!s)return reply({ok:false},403);
 try{
  const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);
  let n=0;const chunks:Uint8Array[]=[];
  while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>450000){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
  const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if(!b||typeof b!=="object"||Array.isArray(b))return reply({ok:false},400);
  let result:unknown;
  switch(b.action){
   case "configure":result=await configureSyntheticSender(s,b);break;
   case "retire":result=await retireSyntheticSender(s,b.senderId);break;
   case "grant":result=await setSyntheticGrant(s,b);break;
   case "draft":result=await draftSyntheticUpdate(s,b);break;
   case "request":result=await requestSyntheticOtp(s,b);break;
   case "authorize":result=await authorizeSyntheticUpdate(s,b.id,b.otp);break;
   default:return reply({ok:false},400);
  }
  return reply({ok:true,result});
 }catch{return reply({ok:false,message:"Operation unavailable or not authorized. Review the draft and permissions."},422);}
}
export const GET=maintenanceRoute(get);
export const POST=maintenanceRoute(post);
