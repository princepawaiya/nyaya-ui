import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {invitationEnabled} from "@/lib/invitation-drafts";
import {reviewAccess,listReviewDrafts,listRecommendationMembers,assignRecommendationMember,reviewWorkspace,recordInvitationReview} from "@/lib/invitation-review";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
async function sessionFor(req:NextRequest){
 if(!invitationEnabled()||process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;
 const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 try{reviewAccess(s);return s;}catch{return null;}
}
function failure(e:unknown){
 const msg=e instanceof Error?e.message:"";
 if(msg==="Review changed")return reply({ok:false,message:"Record changed. Reload before recording a decision."},409);
 if(msg==="Access denied"||msg==="Not found")return reply({ok:false,message:"Record unavailable or access restricted."},403);
 if(msg==="Incomplete verification"||msg==="Recommendation required")return reply({ok:false,message:"The current profile, document verification or independent recommendation prerequisites are incomplete."},422);
 return reply({ok:false,message:"Unable to record review. Check the assigned role, required reasons and current prerequisites."},400);
}
async function maintenanceOriginalGET(req:NextRequest){
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 const params=req.nextUrl.searchParams,id=params.get("draft");
 try{return reply({ok:true,result:params.get("members")==="1"?await listRecommendationMembers(s):id?await reviewWorkspace(s,id):await listReviewDrafts(s)});}catch(e){return failure(e);}
}
async function maintenanceOriginalPOST(req:NextRequest){
 if(!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 try{
  const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);
  let size=0;const chunks:Uint8Array[]=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
  const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if(!b||typeof b!=="object"||Array.isArray(b)||typeof b.id!=="string")return reply({ok:false},400);
  if(b.action==="assign"){await assignRecommendationMember(s,b.id,b.token,b.memberId,b.authority);return reply({ok:true},201);}
  if(b.action==="record"){const result=await recordInvitationReview(s,b.id,b.token,b.stage,b.outcome,b.reasons);return reply({ok:true,result},201);}
  return reply({ok:false},400);
 }catch(e){return failure(e);}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
