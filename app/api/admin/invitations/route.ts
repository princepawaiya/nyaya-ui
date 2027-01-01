import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {invitationEnabled,listInvitationDrafts,readInvitationDraft,saveInvitationDraft,recordInvitationExemption} from "@/lib/invitation-drafts";
import {invitationAccess} from "@/lib/invitation-profile";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
async function sessionFor(req:NextRequest){
 if(!invitationEnabled()||process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;
 const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 try{invitationAccess(s);return s;}catch{return null;}
}
async function maintenanceOriginalGET(req:NextRequest){
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 try{const id=req.nextUrl.searchParams.get("id");return reply({ok:true,result:id?await readInvitationDraft(s,id):await listInvitationDrafts(s)});}catch{return reply({ok:false},503);}
}
async function maintenanceOriginalPOST(req:NextRequest){
 if(!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 try{
  const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);
  let size=0;const parts:Uint8Array[]=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();return reply({ok:false},413);}parts.push(value);}
  const b=JSON.parse(Buffer.concat(parts).toString("utf8"));
  if(!b||typeof b!=="object"||Array.isArray(b))return reply({ok:false},400);
  if(b.action==="save"){if(b.id!==undefined&&typeof b.id!=="string")return reply({ok:false},400);return reply({ok:true,result:await saveInvitationDraft(s,b.id,b.revision,b.profile)},201);}
  if(b.action==="exemption"){if(!s.roles.includes("registrar")||typeof b.id!=="string")return reply({ok:false},403);return reply({ok:true,result:await recordInvitationExemption(s,b.id,b.revision,b.evidence)},201);}
  return reply({ok:false},400);
 }catch(e){return reply({ok:false,message:e instanceof Error&&e.message==="Revision conflict"?"This record changed. Reload it before saving.":"Unable to save. Check the required fields and institutional configuration."},e instanceof Error&&e.message==="Revision conflict"?409:400);}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
