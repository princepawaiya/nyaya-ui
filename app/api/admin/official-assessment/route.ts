import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {authorizeOfficialAssessment} from "@/lib/official-assessment";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
async function maintenanceOriginalPOST(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin")))return reply({message:"Official assessment unavailable"},403);
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session||!session.roles.includes("registrar"))return reply({message:"Access denied"},403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({message:"JSON required"},415);
 try{
 const reader=req.body?.getReader();if(!reader)return reply({message:"Missing body"},400);
 const chunks:Uint8Array[]=[];let n=0;
 while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2048){await reader.cancel();return reply({message:"Request too large"},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(typeof b?.reference!=="string"||b.confirmed!==true)return reply({message:"Explicit authorization required"},400);
 return reply(await authorizeOfficialAssessment(session,b.reference,b.reattemptReason,b.previousAttemptId),201);
 }catch(e){const m=e instanceof Error?e.message:"";return reply({message:["Official assessment unavailable","Invalid reference","Application unavailable","Eligibility prerequisite not met","Rules version mismatch","Assessment already determined","Reattempt not permitted","Reattempt reason required","Assessment stage locked","Official attempt already authorized","Bank capacity exceeded","Duplicate approved question"].includes(m)||m.startsWith("Insufficient approved questions: ")?m:"Unable to authorize official assessment"},422);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
