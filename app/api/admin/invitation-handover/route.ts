import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {invitationEnabled} from "@/lib/invitation-drafts";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {handoverAccess,handoverWorkspace,linkInvitation,openLinkedReopening,reattestLinkedReopening} from "@/lib/invitation-handover";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {recordReview} from "@/lib/review-records";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
async function sessionFor(req:NextRequest){
 if(!invitationEnabled()||process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;
 const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 try{handoverAccess(s);return s;}catch{return null;}
}
function failure(e:unknown){
 const m=e instanceof Error?e.message:"";
 return reply({ok:false,message:m==="Review changed"?"Reload the current invitation review.":m==="Current invitation approval required"?"Current independent invitation approval required.":m==="Accepted Rules version mismatch"?"Enter the applicant's accepted Rules version exactly.":"Handover unavailable. Check consent, applicant identity, accepted policies, current approval and prerequisites."},m==="Review changed"?409:422);
}
async function maintenanceOriginalGET(req:NextRequest){
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 try{return reply({ok:true,result:await handoverWorkspace(s,req.nextUrl.searchParams.get("draft")??"")});}catch(e){return failure(e);}
}
async function maintenanceOriginalPOST(req:NextRequest){
 if(!invitationEnabled()||!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 try{
 const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);
 let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(!b||typeof b!=="object"||Array.isArray(b)||typeof b.id!=="string")return reply({ok:false},400);
 if(b.action==="link"&&b.confirmed===true)return reply({ok:true,result:await linkInvitation(s,b.id,b.token,b.reference,b.consent,b.rulesVersion)},201);
 if(b.action==="reopen"&&b.confirmed===true)return reply({ok:true,result:await openLinkedReopening(s,b.id,b.token,b.reason)},201);
 if(b.action==="reattest"&&b.confirmed===true)return reply({ok:true,result:await reattestLinkedReopening(s,b.id,b.reopeningId,b.token,b.consent,b.rulesVersion)},201);
 if(b.action==="exempt"&&b.confirmed===true){
 const w=await handoverWorkspace(s,b.id);
 if(!w.linked||!w.current||!w.formalExemption)throw Error("Current formal exemption evidence required");
 const e=w.formalExemption;
 await recordReview(s,w.reference,{kind:"assessment",outcome:"exempted",rulesVersion:e.rulesVersion,authorityReference:e.authorityReference,reasons:e.reasons,score:null,maximumScore:null});
 return reply({ok:true},201);
 }
 return reply({ok:false},400);
 }catch(e){return failure(e);}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
