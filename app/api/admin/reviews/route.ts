import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {recordReview} from "../../../../lib/review-records";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 const reply=(status:number)=>NextResponse.json({ok:status===201},{status,headers:{"Cache-Control":"no-store"}});
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"||req.headers.get("origin")!=="https://samanjasya-odr-empanelment.samanjasya.com")return reply(403);
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="assessment_officer"))return reply(403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply(415);
 const reader=req.body?.getReader();if(!reader)return reply(400);
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>24000){await reader.cancel();return reply(413);}chunks.push(value);}}catch{return reply(400);}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{return reply(400);}
 if(!data||typeof data.reference!=="string"||!data.review||typeof data.review!=="object"||Array.isArray(data.review)||!["eligibility","assessment","training"].includes(data.review.kind))return reply(400);
 try{await recordReview(session,data.reference,data.review);return reply(201);}catch{return reply(422);}
}
