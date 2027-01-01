import {invitationListLabels} from "./invitation-drafts";
import "server-only";
import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from "node:crypto";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {invitationEnabled,validDraftId} from "./invitation-drafts";
import {invitationKey,openInvitation,sealInvitation} from "./invitation-profile";
import {validateInvitationDocument,MAX_DOCUMENT_VERSIONS,documentChecklist,type InvitationCategory} from "./invitation-document-policy";
import {scanDocument} from "./clamav";

type Action="manage"|"view"|"verify"|"assign";
export function documentRole(session:VerifiedSession|null,action:Action){
 if(!invitationEnabled()||!session?.active||!session.mfaVerified||!session.userId||session.expiresAt<=Date.now()||!Number.isFinite(session.expiresAt))throw Error("Access denied");
 const allowed=action==="assign"?["registrar"]:action==="verify"?["scrutiny_officer"]:action==="manage"?["registrar","super_admin"]:["registrar","super_admin","scrutiny_officer"];
 const role=allowed.find(r=>session.roles.some(s=>s===r));
 if(!role)throw Error("Access denied");return role;
}
async function actor(c:PoolConnection,s:VerifiedSession,action:Action){
 const role=documentRole(s,action);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.display_name FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 AND r.role=? FOR UPDATE",[s.userId,role]);
 if(!rows.length||!String(rows[0].display_name).trim())throw Error("Access denied");
 return {id:s.userId,name:String(rows[0].display_name),role};
}
async function draft(c:PoolConnection,id:string,a:{id:string;role:string}){
 if(!validDraftId(id))throw Error("Invalid draft");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT payload FROM invitation_drafts WHERE id=? FOR UPDATE",[id]);
 if(!rows.length)throw Error("Not found");
 if(a.role==="scrutiny_officer"){
  const [assignments]=await c.execute<RowDataPacket[]>("SELECT officer_id FROM invitation_document_assignments WHERE draft_id=? ORDER BY id DESC LIMIT 1",[id]);
  if(assignments[0]?.officer_id!==a.id)throw Error("Access denied");
 }
 return rows[0];
}
async function transaction<T>(fn:(c:PoolConnection)=>Promise<T>){
 const c=await getPool().getConnection();
 try{await c.beginTransaction();const result=await fn(c);await c.commit();return result;}catch(e){await c.rollback();throw e;}finally{c.release();}
}
const hash=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
function encrypt(bytes:Buffer,context:string){
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",invitationKey(),iv);cipher.setAAD(Buffer.from(context));
 const data=Buffer.concat([cipher.update(bytes),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]);
}
function decrypt(bytes:Buffer,context:string){
 if(bytes.length<29)throw Error("Invalid document");
 const decipher=createDecipheriv("aes-256-gcm",invitationKey(),bytes.subarray(0,12));
 decipher.setAAD(Buffer.from(context));decipher.setAuthTag(bytes.subarray(12,28));return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]);
}
const context=(draftId:string,documentId:string)=>draftId+":"+documentId+":invitation-document";
export async function listDocumentDrafts(s:VerifiedSession){
 return transaction(async c=>{const a=await actor(c,s,"view");
 const [rows]=await c.execute<RowDataPacket[]>(a.role==="scrutiny_officer"?"SELECT d.id FROM invitation_drafts d JOIN invitation_document_assignments a ON a.id=(SELECT MAX(x.id) FROM invitation_document_assignments x WHERE x.draft_id=d.id) WHERE a.officer_id=? ORDER BY d.updated_at DESC LIMIT 100":"SELECT id FROM invitation_drafts ORDER BY updated_at DESC LIMIT 100",a.role==="scrutiny_officer"?[a.id]:[]);
 return invitationListLabels(c,rows.map(r=>String(r.id)));});
}
export async function listScrutinyOfficers(s:VerifiedSession){
 return transaction(async c=>{await actor(c,s,"assign");const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,a.display_name FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.active=1 AND r.role='scrutiny_officer' ORDER BY a.display_name");return rows.map(r=>({id:String(r.id),name:String(r.display_name)}));});
}
export async function assignDocumentOfficer(s:VerifiedSession,draftId:string,officerId:string){
 return transaction(async c=>{const a=await actor(c,s,"assign");await draft(c,draftId,a);
 if(!validDraftId(officerId)||officerId===a.id)throw Error("Invalid officer");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 AND r.role='scrutiny_officer' FOR UPDATE",[officerId]);if(!rows.length)throw Error("Invalid officer");
 await c.execute("INSERT INTO invitation_document_assignments(draft_id,officer_id,registrar_id,registrar_name) VALUES(?,?,?,?)",[draftId,officerId,a.id,a.name]);});
}
export async function documentWorkspace(s:VerifiedSession,draftId:string){
 return transaction(async c=>{const a=await actor(c,s,"view");const d=await draft(c,draftId,a);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT d.id,d.category,d.version,d.media_type,d.byte_count,d.uploaded_at,e.id AS event_id,e.outcome,e.actor_name,e.actor_role,e.recorded_at,e.encrypted_notes FROM invitation_documents d LEFT JOIN invitation_document_events e ON e.id=(SELECT MAX(x.id) FROM invitation_document_events x WHERE x.document_id=d.id AND x.action='verification') WHERE d.draft_id=? ORDER BY d.category,d.version DESC",[draftId]);
 const docs=rows.map(r=>({id:String(r.id),category:String(r.category),version:Number(r.version),mediaType:String(r.media_type),byteCount:Number(r.byte_count),uploadedAt:r.uploaded_at,outcome:r.outcome??null,verifiedBy:r.actor_name??null,verifiedRole:r.actor_role??null,verifiedAt:r.recorded_at??null,notes:r.encrypted_notes?openInvitation(Buffer.from(r.encrypted_notes),String(r.id)+":verification"):null}));
 const current=docs.filter((r,i)=>docs.findIndex(x=>x.category===r.category)===i);
 const [assigned]=await c.execute<RowDataPacket[]>("SELECT officer_id,registrar_name,recorded_at FROM invitation_document_assignments WHERE draft_id=? ORDER BY id DESC LIMIT 1",[draftId]);
 const profile=openInvitation(Buffer.from(d.payload),draftId+":profile") as Record<string,unknown>;
 const profileFields=["title","firstName","lastName","email","phone","postalAddress","city","state","pinCode","country","category","qualification","barStatus","experienceYears","organisation","designation","panel"];
 if(profile.barStatus==="Enrolled")profileFields.push("barCouncil","barRegistration");
 const [events]=await c.execute<RowDataPacket[]>("SELECT e.id,e.document_id,e.actor_name,e.actor_role,e.action,e.outcome,e.encrypted_notes,e.recorded_at FROM invitation_document_events e JOIN invitation_documents d ON d.id=e.document_id WHERE d.draft_id=? AND e.action='verification' ORDER BY e.id DESC LIMIT 100",[draftId]);
 return {draftId,current,versions:docs,assignment:assigned[0]?{officerId:assigned[0].officer_id,assignedBy:assigned[0].registrar_name,assignedAt:assigned[0].recorded_at}:null,checklist:documentChecklist(profile,current),missingProfileFields:profileFields.filter(k=>typeof profile[k]!=="string"||!String(profile[k]).trim()),verificationHistory:events.map(e=>({id:String(e.id),documentId:String(e.document_id),actorName:String(e.actor_name),actorRole:String(e.actor_role),outcome:e.outcome,notes:e.encrypted_notes?openInvitation(Buffer.from(e.encrypted_notes),String(e.document_id)+":verification"):null,recordedAt:e.recorded_at}))};
 });
}
// Scanner dependency is internal server-side only. The HTTP route never accepts a scan result.
export async function uploadInvitationDocument(s:VerifiedSession,draftId:string,category:InvitationCategory,bytes:Buffer,scanner=scanDocument){
 documentRole(s,"manage");const mediaType=validateInvitationDocument(category,bytes);
 // Check the actor and draft before expensive scanning; recheck inside the commit transaction.
 await transaction(async c=>{const a=await actor(c,s,"manage");await draft(c,draftId,a);});
 const result=await scanner(bytes);if(result!=="clean")throw Error(result==="infected"?"Infected document":"Scanner unavailable");
 return transaction(async c=>{const a=await actor(c,s,"manage");await draft(c,draftId,a);
 const [versions]=await c.execute<RowDataPacket[]>("SELECT COALESCE(MAX(version),0) AS v FROM invitation_documents WHERE draft_id=? AND category=?",[draftId,category]);
 const version=Number(versions[0].v)+1;if(version>MAX_DOCUMENT_VERSIONS)throw Error("Version limit reached");
 const id=randomUUID();await c.execute("INSERT INTO invitation_documents(id,draft_id,category,version,encrypted_bytes,sha256,media_type,byte_count,uploaded_by) VALUES(?,?,?,?,?,?,?,?,?)",[id,draftId,category,version,encrypt(bytes,context(draftId,id)),hash(bytes),mediaType,bytes.length,a.id]);
 await c.execute("INSERT INTO invitation_document_events(document_id,actor_id,actor_name,actor_role,action) VALUES(?,?,?,?,'uploaded')",[id,a.id,a.name,a.role]);return {id,version};});
}
export async function downloadInvitationDocument(s:VerifiedSession,draftId:string,id:string){
 return transaction(async c=>{const a=await actor(c,s,"view");await draft(c,draftId,a);if(!validDraftId(id))throw Error("Invalid document");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT encrypted_bytes,sha256,media_type,byte_count FROM invitation_documents WHERE id=? AND draft_id=?",[id,draftId]);if(!rows.length)throw Error("Not found");
 const r=rows[0],bytes=decrypt(Buffer.from(r.encrypted_bytes),context(draftId,id));if(bytes.length!==Number(r.byte_count)||hash(bytes)!==r.sha256)throw Error("Integrity failure");
 await c.execute("INSERT INTO invitation_document_events(document_id,actor_id,actor_name,actor_role,action) VALUES(?,?,?,?,'downloaded')",[id,a.id,a.name,a.role]);return {bytes,mediaType:String(r.media_type)};});
}
export async function verifyInvitationDocument(s:VerifiedSession,draftId:string,id:string,outcome:unknown,notes:unknown){
 if(typeof outcome!=="string"||!["verified","clarification_required","not_verified"].includes(outcome)||typeof notes!=="string"||notes.trim().length<3||notes.length>1500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(notes))throw Error("Verification reasons required");
 return transaction(async c=>{const a=await actor(c,s,"verify");await draft(c,draftId,a);if(!validDraftId(id))throw Error("Invalid document");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT d.id,d.uploaded_by FROM invitation_documents d WHERE d.id=? AND d.draft_id=? AND d.version=(SELECT MAX(x.version) FROM invitation_documents x WHERE x.draft_id=d.draft_id AND x.category=d.category)",[id,draftId]);if(!rows.length||rows[0].uploaded_by===a.id)throw Error("Cannot verify superseded or own upload");
 const [downloads]=await c.execute<RowDataPacket[]>("SELECT id FROM invitation_document_events WHERE document_id=? AND actor_id=? AND action='downloaded' LIMIT 1",[id,a.id]);if(!downloads.length)throw Error("Review download required");
 await c.execute("INSERT INTO invitation_document_events(document_id,actor_id,actor_name,actor_role,action,outcome,encrypted_notes) VALUES(?,?,?,?,'verification',?,?)",[id,a.id,a.name,a.role,outcome,sealInvitation(notes.trim(),id+":verification")]);});
}
