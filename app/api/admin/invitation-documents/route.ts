import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {invitationEnabled} from "@/lib/invitation-drafts";
import {documentRole,listDocumentDrafts,listScrutinyOfficers,assignDocumentOfficer,documentWorkspace,uploadInvitationDocument,downloadInvitationDocument,verifyInvitationDocument} from "@/lib/invitation-documents";
import {isInvitationCategory,MAX_INVITATION_DOCUMENT} from "@/lib/invitation-document-policy";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers});
async function sessionFor(req:NextRequest){
 if(!invitationEnabled()||process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;
 const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 try{documentRole(s,"view");return s;}catch{return null;}
}
async function body(req:NextRequest,max:number){
 const r=req.body?.getReader();if(!r)throw Error("Missing body");
 let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await r.read();if(done)break;size+=value.byteLength;if(size>max){await r.cancel();throw Error("Upload too large");}chunks.push(value);}
 return Buffer.concat(chunks);
}
function fail(e:unknown){
 const msg=e instanceof Error?e.message:"";
 if(msg==="Access denied"||msg==="Not found")return reply({ok:false,message:"Access denied or record unavailable."},403);
 if(msg==="Scanner unavailable")return reply({ok:false,message:"Document scanner unavailable. No document was saved."},503);
 if(msg==="Infected document")return reply({ok:false,message:"Document failed malware screening. No document was saved."},422);
 if(msg==="Upload too large")return reply({ok:false,message:"Document exceeds the 4 MB limit."},413);
 return reply({ok:false,message:"Unable to complete document action. Check the file format, version limit, assignment and required details."},400);
}
async function maintenanceOriginalGET(req:NextRequest){
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 const q=req.nextUrl.searchParams,draftId=q.get("draft"),id=q.get("download");
 // Download is a POST because it writes an audit event.
 if(id)return reply({ok:false},405);
 try{
  const result=q.get("officers")==="1"?await listScrutinyOfficers(s):draftId?await documentWorkspace(s,draftId):await listDocumentDrafts(s);
  return reply({ok:true,result});
 }catch(e){return fail(e);}
}
async function maintenanceOriginalPOST(req:NextRequest){
 if(!institutionalWriteOrigin(req.headers.get("origin")))return reply({ok:false},403);
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 try{
  const q=req.nextUrl.searchParams,action=q.get("action"),draftId=q.get("draft")??"",type=req.headers.get("content-type")??"";
  if(action==="upload"){
   documentRole(s,"manage");const category=q.get("category");
   if(!isInvitationCategory(category)||type!=="application/octet-stream")return reply({ok:false},400);
   const result=await uploadInvitationDocument(s,draftId,category,await body(req,MAX_INVITATION_DOCUMENT));
   return reply({ok:true,result},201);
  }
  if(!type.startsWith("application/json"))return reply({ok:false},400);
  const b=JSON.parse((await body(req,8192)).toString("utf8"));
  if(!b||typeof b!=="object"||Array.isArray(b))return reply({ok:false},400);
  if(action==="assign"&&typeof b.officerId==="string"){await assignDocumentOfficer(s,draftId,b.officerId);return reply({ok:true},201);}
  if(action==="verify"&&typeof b.id==="string"){await verifyInvitationDocument(s,draftId,b.id,b.outcome,b.notes);return reply({ok:true},201);}
  if(action==="download"&&typeof b.id==="string"){
   const d=await downloadInvitationDocument(s,draftId,b.id),ext=d.mediaType==="application/pdf"?"pdf":d.mediaType==="image/png"?"png":"jpg";
   return new NextResponse(new Uint8Array(d.bytes),{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":"attachment; filename=invitation-document."+ext,"Content-Security-Policy":"sandbox; default-src 'none'"}});
  }
  return reply({ok:false},400);
 }catch(e){return fail(e);}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
