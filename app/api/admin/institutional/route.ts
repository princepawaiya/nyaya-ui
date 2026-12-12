import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {recordInstitutionalDecision} from "../../../../lib/institutional-decision";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 const reply=(status:number)=>NextResponse.json({ok:status===201},{status,headers:{"Cache-Control":"no-store"}});
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||req.headers.get("origin")!=="https://samanjasya-odr-empanelment.samanjasya.com")return reply(403);
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="super_admin"))return reply(403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply(415);
 const reader=req.body?.getReader();if(!reader)return reply(400);
 const chunks:Uint8Array[]=[];let size=0;
 try{
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>24000){await reader.cancel();return reply(413);}chunks.push(value);}
 const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(!body||typeof body.reference!=="string"||!body.input||typeof body.input!=="object"||Array.isArray(body.input))return reply(400);
 await recordInstitutionalDecision(session,body.reference,body.input);
 return reply(201);
 }catch{return reply(422);}
}
