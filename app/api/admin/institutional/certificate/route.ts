import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../../lib/mysql-admin-session";
import {certificateAction,downloadCertificate} from "../../../../../lib/institutional-certificate";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
async function sessionFor(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;
 return verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
}
export async function POST(req:NextRequest){
 const reply=(status:number)=>NextResponse.json({ok:status===201},{status,headers});
 if(req.headers.get("origin")!=="https://samanjasya-odr-empanelment.samanjasya.com")return reply(403);
 const session=await sessionFor(req);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="super_admin"))return reply(403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply(415);
 const reader=req.body?.getReader();if(!reader)return reply(400);
 try{
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();return reply(413);}chunks.push(value);}
 const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(!body||typeof body.reference!=="string"||!body.input||typeof body.input!=="object"||Array.isArray(body.input))return reply(400);
 const pdf=await certificateAction(session,body.reference,body.input);
 if(body.input.action==="preview"&&pdf)return new NextResponse(Buffer.from(pdf),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":"inline; filename=certificate-preview.pdf","X-Content-Type-Options":"nosniff"}});
 return reply(201);
 }catch{return reply(422);}
}
export async function GET(req:NextRequest){
 const session=await sessionFor(req);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="super_admin"))return NextResponse.json({ok:false},{status:403,headers});
 try{
 const bytes=await downloadCertificate(session,req.nextUrl.searchParams.get("reference")??"");
 return new NextResponse(Buffer.from(bytes),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=empanelment-certificate.pdf","X-Content-Type-Options":"nosniff"}});
 }catch{return NextResponse.json({ok:false},{status:404,headers});}
}
