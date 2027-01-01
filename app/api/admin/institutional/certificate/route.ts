import {maintenanceRoute} from "../../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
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
async function maintenanceOriginalPOST(req:NextRequest){
 const reply=(status:number)=>NextResponse.json({ok:status===201},{status,headers});
 if(!institutionalWriteOrigin(req.headers.get("origin")))return reply(403);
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
 }catch(error){
 const messages:Record<string,string>={"Invalid certificate state":"A certificate already exists or its current state does not permit this action.","Approved decision required":"Record final approval before previewing or issuing a certificate.","Tenure inactive":"The approved tenure is not currently active.","Select two to four signatories":"Select two to four signing authorities.","Invalid signatory":"Check each signing authority name and designation.","Duplicate signatory":"Signing authority names must be distinct.","Certificate text exceeds layout":"Certificate text exceeds the available space.","Applicant name unavailable":"Applicant name is missing or too long.","Unavailable":"The certificate service or application is unavailable."};
 const key=error instanceof Error?error.message:"";
 const message=Object.prototype.hasOwnProperty.call(messages,key)?messages[key]:"Certificate generation failed. Check the server runtime log.";
 if(!Object.prototype.hasOwnProperty.call(messages,key))console.error("Certificate action failed",{code:(error as {code?:string})?.code??"unknown"});
 return NextResponse.json({ok:false,message},{status:422,headers});
 }
}
async function maintenanceOriginalGET(req:NextRequest){
 const session=await sessionFor(req);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="super_admin"))return NextResponse.json({ok:false},{status:403,headers});
 try{
 const bytes=await downloadCertificate(session,req.nextUrl.searchParams.get("reference")??"");
 return new NextResponse(Buffer.from(bytes),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=empanelment-certificate.pdf","X-Content-Type-Options":"nosniff"}});
 }catch{return NextResponse.json({ok:false},{status:404,headers});}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);

export const GET=maintenanceRoute(maintenanceOriginalGET);
