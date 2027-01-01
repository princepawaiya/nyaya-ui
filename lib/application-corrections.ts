import "server-only";
import {acceptedDocumentVersions,verifyEvidenceBytes} from "./effective-documents";
import {createHash,randomUUID} from "node:crypto";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {v4InstitutionalGuardsRequired,v4ProductionProtectionRequired} from "./invitation-isolation";
import {correctionEnabled,correctionScope,type CorrectionScope} from "./correction-policy";
import {referenceValid} from "./applicant-recovery";
import {readDocument} from "./private-document-storage";
import {validDraftId} from "./invitation-drafts";
import {pendingReopening,reopeningEnabled,assertBeforeProgress} from "./invitation-reopening-state";
type State="open"|"resubmitted"|"accepted"|"returned"|"cancelled";
type RequestRow=RowDataPacket&{id:string;state:State;scope_json:string|CorrectionScope;revision_id:string|null;public_message:string};
export const parsedScope=(r:RequestRow)=>correctionScope(typeof r.scope_json==="string"?JSON.parse(r.scope_json):r.scope_json);
export async function correctionSchema(c:PoolConnection){
 if(!v4InstitutionalGuardsRequired())return false;
 const [r]=await c.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_correction_requests','application_correction_replacements','application_correction_events')");
 const n=Number(r[0]?.n);if(n===0&&!v4ProductionProtectionRequired())return false;
 if(n!==3)throw Error("Incomplete correction schema");return true;
}
export async function activeCorrection(c:PoolConnection,appId:string){
 if(!await correctionSchema(c))return null;
 const [r]=await c.execute<RequestRow[]>("SELECT * FROM application_correction_requests WHERE application_id=? AND state IN ('open','resubmitted') FOR UPDATE",[appId]);
 if(r.length>1)throw Error("Conflicting correction requests");return r[0]??null;
}
export async function guardCorrectionProgress(c:PoolConnection,appId:string){
 if(await pendingReopening(c,appId))throw Error("Outstanding invitation reopening");
 await guardCorrectionRequests(c,appId);
}
export async function guardCorrectionRequests(c:PoolConnection,appId:string){
 if(!await correctionSchema(c))return;
 const [rows]=await c.execute<RowDataPacket[]>("SELECT r.state FROM application_correction_requests r JOIN application_correction_events e ON e.request_id=r.id AND e.event='open' WHERE r.application_id=? ORDER BY e.id DESC LIMIT 1",[appId]);
 if(await activeCorrection(c,appId)||rows[0]?.state==="returned")throw Error("Outstanding applicant correction review");
 await acceptedDocumentVersions(c,appId);
}
async function preReview(c:PoolConnection,id:string){
 const [r]=await c.execute<RowDataPacket[]>("SELECT (SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1) AS eligibility,EXISTS(SELECT 1 FROM application_assessment_records WHERE application_id=?) AS assessed,EXISTS(SELECT 1 FROM application_training_records WHERE application_id=?) AS trained,EXISTS(SELECT 1 FROM institutional_decisions WHERE application_id=?) AS decided,EXISTS(SELECT 1 FROM official_assessment_attempts WHERE application_id=?) AS attempted,EXISTS(SELECT 1 FROM invitation_handovers WHERE application_id=?) AS linked,EXISTS(SELECT 1 FROM institutional_certificates WHERE application_id=?) AS certified",Array(7).fill(id));
 const a=r[0];if(Number(a.linked)){if(!reopeningEnabled()||!await pendingReopening(c,id))throw Error("Correction locked at later or linked workflow stage");await assertBeforeProgress(c,id);return;}if(a.eligibility&&!["pending","clarification_required"].includes(a.eligibility)||["assessed","trained","decided","attempted","linked","certified"].some(k=>Number(a[k])))throw Error("Correction locked at later or linked workflow stage");
}
export async function revisionCorrection(c:PoolConnection,id:string){
 const r=await activeCorrection(c,id);
 if(!correctionEnabled()){if(r)throw Error("Correction workflow disabled");return null;}
 if(!r||r.state!=="open")return null;await preReview(c,id);return r;
}
export function correctionAccess(s:VerifiedSession|null){
 if(!correctionEnabled()||!s?.active||!s.mfaVerified||!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now()||!s.userId||!s.roles.some(r=>r==="registrar"||r==="scrutiny_officer"))throw Error("Access denied");
}
async function lock(c:PoolConnection,s:VerifiedSession,ref:string){
 correctionAccess(s);if(!referenceValid(ref))throw Error("Invalid reference");
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[ref]);if(!apps.length)throw Error("Unavailable");
 const id=String(apps[0].id);
 const [roles]=await c.execute<RowDataPacket[]>("SELECT a.display_name,r.role FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 FOR UPDATE",[s.userId]);
 const role=roles.find(r=>r.role==="registrar"&&s.roles.includes("registrar"))??roles.find(r=>r.role==="scrutiny_officer"&&s.roles.includes("scrutiny_officer"));if(!role)throw Error("Access denied");
 if(role.role==="scrutiny_officer"){const [assigned]=await c.execute<RowDataPacket[]>("SELECT account_id FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[id,s.userId]);if(!assigned.length)throw Error("Access denied");}
 return {id,name:String(role.display_name)};
}
async function tx<T>(f:(c:PoolConnection)=>Promise<T>){const c=await getPool().getConnection();try{await c.beginTransaction();const r=await f(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
const message=(v:unknown)=>{if(typeof v!=="string"||!v.trim()||v.length>2000)throw Error("Applicant-facing message required");return v.trim();};
async function event(c:PoolConnection,id:string,actor:string|null,name:string|null,kind:State|"evidence_viewed",text:string|null){await c.execute("INSERT INTO application_correction_events(request_id,actor_id,actor_name,event,public_message) VALUES(?,?,?,?,?)",[id,actor,name,kind,text]);}
export async function openCorrection(s:VerifiedSession,ref:string,raw:unknown,note:unknown){
 const scope=correctionScope(raw),publicMessage=message(note);
 return tx(async c=>{const a=await lock(c,s,ref);await preReview(c,a.id);if(await activeCorrection(c,a.id))throw Error("A correction is already active");
 const id=randomUUID();await c.execute("INSERT INTO application_correction_requests(id,application_id,scope_json,public_message,created_by) VALUES(?,?,?,?,?)",[id,a.id,JSON.stringify(scope),publicMessage,s.userId]);
 await c.execute("INSERT INTO application_scrutiny(application_id,officer_id,outcome,notes) VALUES(?,?,'clarification_required',?)",[a.id,s.userId,"Targeted correction request "+id]);
 await event(c,id,s.userId,a.name,"open",publicMessage);await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'targeted_correction_opened')",[a.id,s.userId]);return {id};});
}
export async function completeCorrectionRevision(c:PoolConnection,r:RequestRow,appId:string,revisionId:string){
 const [result]=await c.execute<import("mysql2").ResultSetHeader>("UPDATE application_correction_requests SET state='resubmitted',revision_id=? WHERE id=? AND application_id=? AND state='open'",[revisionId,r.id,appId]);if(result.affectedRows!==1)throw Error("Correction request changed");
 await event(c,r.id,null,null,"resubmitted","Corrected application received for scrutiny.");
}
export async function resolveCorrection(s:VerifiedSession,ref:string,id:string,action:unknown,note:unknown,confirmed:unknown){
 if(!validDraftId(id)||!["accepted","returned","cancelled"].includes(String(action))||confirmed!==true)throw Error("Invalid correction decision");
 const state=action as "accepted"|"returned"|"cancelled",publicMessage=message(note);
 return tx(async c=>{const a=await lock(c,s,ref);await preReview(c,a.id);const r=await activeCorrection(c,a.id);
 if(!r||r.id!==id||(state==="cancelled"?r.state!=="open":r.state!=="resubmitted"))throw Error("Correction state changed");
 // Require reviewer to open each replacement attachment before marking accepted.
 if(state==="accepted"){
  const [docs]=await c.execute<RowDataPacket[]>("SELECT id,category,sha256,byte_count FROM application_correction_replacements WHERE request_id=?",[id]);
  for(const d of docs){const [seen]=await c.execute<RowDataPacket[]>("SELECT id FROM application_correction_events WHERE request_id=? AND actor_id=? AND event='evidence_viewed' AND public_message=?",[id,s.userId,String(d.id)]);if(!seen.length)throw Error("Review each replacement document first");await verifyEvidenceBytes(a.id,{id:d.id,byte_count:d.byte_count,sha256:d.sha256});}
  const [revision]=await c.execute<RowDataPacket[]>("SELECT revised_documents FROM application_revisions WHERE id=? AND application_id=?",[r.revision_id,a.id]);if(!revision.length)throw Error("Revision evidence unavailable");
  const uploads=typeof revision[0].revised_documents==="string"?JSON.parse(revision[0].revised_documents):revision[0].revised_documents;
  if(!Array.isArray(uploads)||uploads.length!==parsedScope(r).documents.length)throw Error("Revision evidence unavailable");
  for(const u of uploads){
   if(docs.some(d=>d.id===u.id))continue;
   const [received]=await c.execute<RowDataPacket[]>("SELECT id,byte_count,sha256 FROM application_documents WHERE application_id=? AND id=? AND category=? AND review_status='scanned_clean' FOR UPDATE",[a.id,u.id,u.category]);
   const d=received[0];if(!d||d.sha256!==u.sha256)throw Error("Revision evidence unavailable");
   const [verification]=await c.execute<RowDataPacket[]>("SELECT outcome FROM document_verifications WHERE document_id=? ORDER BY id DESC LIMIT 1",[d.id]);if(verification[0]?.outcome!=="verified")throw Error("Verify each newly received document first");
   await verifyEvidenceBytes(a.id,{id:d.id,byte_count:d.byte_count,sha256:d.sha256});
  }
 }
 await c.execute("UPDATE application_correction_requests SET state=? WHERE id=?",[state,id]);
 await c.execute("INSERT INTO application_scrutiny(application_id,officer_id,outcome,notes) VALUES(?,?,?,?)",[a.id,s.userId,state==="accepted"?"ready_for_eligibility_review":"clarification_required","Targeted correction "+state+" "+id]);
 await event(c,id,s.userId,a.name,state,publicMessage);await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[a.id,s.userId,"targeted_correction_"+state]);return {state};});
}
export async function correctionWorkspace(s:VerifiedSession,ref:string){
 return tx(async c=>{const a=await lock(c,s,ref);const [rows]=await c.execute<RequestRow[]>("SELECT * FROM application_correction_requests WHERE application_id=? ORDER BY created_at DESC,id LIMIT 100",[a.id]);
 const [events]=await c.execute<RowDataPacket[]>("SELECT e.* FROM application_correction_events e JOIN application_correction_requests r ON r.id=e.request_id WHERE r.application_id=? ORDER BY e.id DESC LIMIT 500",[a.id]);
 const [docs]=await c.execute<RowDataPacket[]>("SELECT d.id,d.request_id,d.category,d.original_document_id,d.media_type,d.byte_count,d.sha256 FROM application_correction_replacements d JOIN application_correction_requests r ON r.id=d.request_id WHERE r.application_id=?",[a.id]);
 const [revisions]=await c.execute<RowDataPacket[]>("SELECT v.id,v.previous_data,v.revised_data,v.revised_documents FROM application_revisions v JOIN application_correction_requests r ON r.revision_id=v.id WHERE r.application_id=?",[a.id]);
 const json=(v:unknown)=>typeof v==="string"?JSON.parse(v):v;
 return {reference:ref,requests:rows.map(r=>{const v=revisions.find(v=>v.id===r.revision_id),before=v?json(v.previous_data):{},after=v?json(v.revised_data):{};return {id:r.id,state:r.state,scope:parsedScope(r),message:r.public_message,revisionId:r.revision_id,changes:v?parsedScope(r).fields.map(field=>({field,before:before?.[field]??null,after:after?.[field]??null})):[],uploaded:v?(json(v.revised_documents) as {id:string;category:string;sha256:string}[]).map(d=>({id:d.id,category:d.category,sha256:d.sha256})):[],createdAt:r.created_at,events:events.filter(e=>e.request_id===r.id&&e.event!=="evidence_viewed").map(e=>({event:e.event,message:e.public_message,actorName:e.actor_name,recordedAt:e.recorded_at})),documents:docs.filter(d=>d.request_id===r.id).map(d=>({id:d.id,category:d.category,originalId:d.original_document_id,mediaType:d.media_type,byteCount:d.byte_count,sha256:d.sha256}))};})};});
}
export async function downloadCorrectionEvidence(s:VerifiedSession,ref:string,id:string){
 if(!validDraftId(id))throw Error("Unavailable");
 return tx(async c=>{const a=await lock(c,s,ref);const [rows]=await c.execute<RowDataPacket[]>("SELECT d.* FROM application_correction_replacements d JOIN application_correction_requests r ON r.id=d.request_id WHERE r.application_id=? AND d.id=?",[a.id,id]);const d=rows[0];if(!d)throw Error("Unavailable");
 const bytes=await readDocument(a.id,id);if(bytes.length!==Number(d.byte_count)||createHash("sha256").update(bytes).digest("hex")!==d.sha256)throw Error("Evidence integrity check failed");
 await event(c,String(d.request_id),s.userId,a.name,"evidence_viewed",id);return {bytes,type:String(d.media_type)};});
}
export async function publicCorrectionJourney(c:PoolConnection,id:string){
 if(!correctionEnabled())return undefined;
 const [r]=await c.execute<RequestRow[]>("SELECT * FROM application_correction_requests WHERE application_id=? ORDER BY created_at DESC,id LIMIT 100",[id]);
 const [e]=await c.execute<RowDataPacket[]>("SELECT e.event,e.public_message,e.recorded_at FROM application_correction_events e JOIN application_correction_requests r ON r.id=e.request_id WHERE r.application_id=? AND e.event<>'evidence_viewed' ORDER BY e.id ASC LIMIT 500",[id]);
 const active=r.find(x=>x.state==="open"||x.state==="resubmitted");
 // Only intentionally published comments, no officer identity, internal notes or document storage path.
 return {active:active?{id:active.id,state:active.state,scope:parsedScope(active),message:active.public_message}:null,events:e.map(x=>({event:x.event,message:x.public_message,recordedAt:x.recorded_at}))};
}
