import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {recordInstitutionalDecision} from "../../../../lib/institutional-decision";
export const runtime="nodejs";
async function maintenanceOriginalPOST(req:NextRequest){
 const reply=(status:number)=>NextResponse.json({ok:status===201},{status,headers:{"Cache-Control":"no-store"}});
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin")))return reply(403);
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
 }catch(error){
 const allowed:Record<string,string>={"Authority role mismatch":"Selected authority does not match your assigned role.","Official assessment workflow locked":"An official assessment attempt is still authorized or in progress. Complete or revoke it before recording the decision.","Prerequisites incomplete":"Eligibility, assessment or training prerequisites are incomplete.","Final decision already exists":"A final decision already exists. Refresh the record before retrying.","Invalid decision selection":"Check the selected decision reason, conflict declaration and authority.","Resolution reference required":"Enter the governing authority resolution reference.","Invalid panel":"Select a valid approved panel.","Approver identity unavailable":"Your administrator display name is missing.","Unavailable":"The application or institutional recording service is unavailable.","Invalid field":"A required decision field is missing or invalid.","Access denied":"Your session is not authorized to record decisions."};
 const key=error instanceof Error?error.message:"";
 const message=Object.prototype.hasOwnProperty.call(allowed,key)?allowed[key]:"The decision could not be saved. Check the server runtime log before retrying.";
 if(!Object.prototype.hasOwnProperty.call(allowed,key))console.error("Institutional decision write failed",{code:(error as {code?:string})?.code??"unknown"});
 return NextResponse.json({ok:false,message},{status:422,headers:{"Cache-Control":"no-store"}});
 }
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
