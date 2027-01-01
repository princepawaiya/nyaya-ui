import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {recordReview} from "../../../../lib/review-records";
export const runtime="nodejs";
async function maintenanceOriginalPOST(req:NextRequest){
 const reply=(status:number,message?:string)=>NextResponse.json({ok:status===201,message},{status,headers:{"Cache-Control":"no-store"}});
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin")))return reply(403,"Review recording is disabled or request origin is invalid.");
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="assessment_officer"))return reply(403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply(415);
 const reader=req.body?.getReader();if(!reader)return reply(400);
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>24000){await reader.cancel();return reply(413);}chunks.push(value);}}catch{return reply(400);}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{return reply(400);}
 if(!data||typeof data.reference!=="string"||!data.review||typeof data.review!=="object"||Array.isArray(data.review)||!["eligibility","assessment","training"].includes(data.review.kind))return reply(400);
 try{await recordReview(session,data.reference,data.review);return reply(201);}catch(e){const safe=["Review recording unavailable","Invalid reference","Registrar eligibility authority required","Invalid review","Invalid assessment","Invalid score","Score required","Score not permitted for exemption","Invalid training","Invalid completion date","Completion date required","Completion date only permitted when completed","Application unavailable","Final institutional decision recorded","Rules version mismatch","Eligibility stage locked","Eligibility prerequisite not met","Assessment stage locked","Assessment prerequisite not met","Supporting CV required"];const m=e instanceof Error?e.message:"";return reply(422,safe.includes(m)?m:"Database could not record review. Contact administrator.");}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
