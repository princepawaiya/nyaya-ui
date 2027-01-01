import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {correctionEnabled,correctionOrigin} from "@/lib/correction-policy";
import {correctionAccess,correctionWorkspace,openCorrection,resolveCorrection,downloadCorrectionEvidence} from "@/lib/application-corrections";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const reply=(v:unknown,status=200)=>NextResponse.json(v,{status,headers});
async function session(req:NextRequest){if(!correctionEnabled()||process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);try{correctionAccess(s);return s;}catch{return null;}}
async function maintenanceOriginalGET(req:NextRequest){
 const s=await session(req);if(!s)return reply({ok:false},403);
 try{return reply({ok:true,result:await correctionWorkspace(s,req.nextUrl.searchParams.get("reference")??"")});}catch{return reply({ok:false,message:"Application unavailable or outside your authority."},404);}
}
async function maintenanceOriginalPOST(req:NextRequest){
 if(!correctionOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const s=await session(req);if(!s)return reply({ok:false},403);
 try{
 const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(typeof b.reference!=="string")return reply({ok:false},400);
 if(b.action==="download"){if(process.env.SAMANJASYA_DOCUMENT_DOWNLOAD_ENABLED!=="true")return reply({ok:false},403);const d=await downloadCorrectionEvidence(s,b.reference,b.id);return new Response(new Uint8Array(d.bytes),{headers:{...headers,"Content-Type":d.type,"Content-Disposition":"attachment; filename=correction-evidence"+(d.type==="application/pdf"?".pdf":d.type==="image/png"?".png":".jpg")}});}
 const result=b.action==="open"?await openCorrection(s,b.reference,b.scope,b.message):await resolveCorrection(s,b.reference,b.id,b.action,b.message,b.confirmed);return reply({ok:true,result});
 }catch(e){const m=e instanceof Error?e.message:"";const safe=["Invalid correction scope","Select at least one correction","Applicant-facing message required","A correction is already active","Correction locked at later or linked workflow stage","Correction state changed","Review each replacement document first","Verify each newly received document first","Revision evidence unavailable","Document integrity check failed"];return reply({ok:false,message:safe.includes(m)?m:"Correction action could not be confirmed."},422);}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
