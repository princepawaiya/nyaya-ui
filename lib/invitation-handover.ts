import "server-only";
import {effectiveDocumentInventory} from "./effective-documents";
import {guardCorrectionProgress,guardCorrectionRequests} from "./application-corrections";
import {createHash,randomUUID} from "node:crypto";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {invitationEnabled,validDraftId} from "./invitation-drafts";
import {approvedInvitationState} from "./invitation-review";
import {openInvitation,sealInvitation,validateExemption} from "./invitation-profile";
import {reviewReason} from "./invitation-review-policy";
import {invitationIsolatedDb as isolated} from "./invitation-isolation";

// No lookup against the production schema, even if this candidate is built there.
// The synthetic database always enforces linked record guards, including when the UI flag is off.
import {reopeningEnabled,reopeningSchema,pendingReopening,effectiveHandover,assertBeforeProgress} from "./invitation-reopening-state";
const enabled=()=>invitationEnabled()&&isolated();
const validReference=(ref:unknown):ref is string=>typeof ref==="string"&&/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(ref);
const hash=(x:unknown)=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const norm=(x:unknown)=>typeof x==="string"?x.trim().normalize("NFKC").toLowerCase():"";
const canonical=(x:unknown):unknown=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):x;
export function matchingIdentity(profile:Record<string,unknown>,application:Record<string,unknown>){
 return ["firstName","lastName","email","phone","panel"].every(k=>!!norm(profile[k])&&norm(profile[k])===norm(application[k]));
}
export function handoverAccess(s:VerifiedSession|null){
 if(!enabled()||!s?.active||!s.mfaVerified||!s.userId||!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now()||!s.roles.includes("registrar"))throw Error("Access denied");
}
async function activeRegistrar(c:PoolConnection,s:VerifiedSession){
 handoverAccess(s);const [rows]=await c.execute<RowDataPacket[]>("SELECT a.display_name FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 AND r.role='registrar' FOR UPDATE",[s.userId]);if(!rows[0]?.display_name)throw Error("Access denied");return String(rows[0].display_name);
}
async function tx<T>(f:(c:PoolConnection)=>Promise<T>){const c=await getPool().getConnection();try{await c.beginTransaction();const r=await f(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function application(c:PoolConnection,id:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id,reference,applicant_data,status FROM applications WHERE id=? FOR UPDATE",[id]);const r=rows[0];if(!r||r.status!=="received")throw Error("Application unavailable");
 const data=typeof r.applicant_data==="string"?JSON.parse(r.applicant_data):r.applicant_data;
 const [accept]=await c.execute<RowDataPacket[]>("SELECT rules_version,rules_sha256,privacy_version,privacy_sha256,truth_accepted,discretion_accepted,rules_accepted,privacy_accepted FROM application_acceptances WHERE application_id=?",[id]);const a=accept[0];
 if(!a||typeof a.rules_version!=="string"||!a.rules_version||!a.privacy_version||! /^[a-f0-9]{64}$/i.test(a.rules_sha256)||! /^[a-f0-9]{64}$/i.test(a.privacy_sha256)||["truth_accepted","discretion_accepted","rules_accepted","privacy_accepted"].some(k=>Number(a[k])!==1))throw Error("Applicant acceptance required");
 const [baseDocs]=await c.execute<RowDataPacket[]>("SELECT id,category,sha256,byte_count,review_status FROM application_documents WHERE application_id=? ORDER BY category,id",[id]);
 const docs=await effectiveDocumentInventory(c,id,baseDocs);
 if(!docs.some(d=>d.category==="cv"&&d.review_status==="scanned_clean"))throw Error("Applicant CV required");
 return {reference:String(r.reference),data:data as Record<string,unknown>,rulesVersion:String(a.rules_version),snapshot:hash([canonical(data),canonical(a),canonical(docs)])};
}
async function exemption(c:PoolConnection,id:string,revision:number,version:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id,actor_id,actor_role,encrypted_detail FROM invitation_draft_events WHERE draft_id=? AND event_type='assessment_exemption_evidence' ORDER BY id DESC LIMIT 1",[id]);const r=rows[0];if(!r||r.actor_role!=="registrar")return null;
 const detail=openInvitation(Buffer.from(r.encrypted_detail),id+":event") as {revision:unknown;evidence:unknown};
 const e=validateExemption(detail.evidence);
 if(e.outcome!=="authorized"||detail.revision!==revision)return null;
 const [actor]=await c.execute<RowDataPacket[]>("SELECT a.id FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 AND r.role='registrar' FOR UPDATE",[r.actor_id]);if(!actor.length)return null;
 return {eventId:String(r.id),rulesVersion:version,authorityReference:e.authorityReference,reasons:"Rule provision: "+e.ruleReference+" — "+e.reasons};
}
export async function linkInvitation(s:VerifiedSession,id:string,token:unknown,reference:unknown,consent:unknown,confirmedRulesVersion:unknown){
 if(!validDraftId(id)||!validReference(reference))throw Error("Invalid reference");const legal=reviewReason(consent);
 return tx(async c=>{const name=await activeRegistrar(c,s);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);if(!rows.length)throw Error("Application unavailable");const appId=String(rows[0].id);
 await guardCorrectionProgress(c,appId);
 const st=await approvedInvitationState(c,id);if(token!==st.token)throw Error("Review changed");
 if(s.userId===st.officerId||s.userId===st.memberId)throw Error("Independent registrar required");
 const app=await application(c,appId);if(!matchingIdentity(st.profile,app.data))throw Error("Applicant identity or panel mismatch");
 if(confirmedRulesVersion!==app.rulesVersion)throw Error("Accepted Rules version mismatch");
 // Never attach an invitation retrospectively to a progressed application.
 for(const table of ["application_eligibility_reviews","application_assessment_records","application_training_records","institutional_decisions","institutional_certificates","official_assessment_attempts"]){
  const [existing]=await c.execute<RowDataPacket[]>("SELECT 1 FROM "+table+" WHERE application_id=? LIMIT 1",[appId]);if(existing.length)throw Error("Application already progressed");
 }
 const e=await exemption(c,id,st.revision,app.rulesVersion);
 await c.execute("INSERT INTO invitation_handovers(draft_id,application_id,approval_event_id,snapshot,application_snapshot,exemption_event_id,registrar_id,registrar_name,encrypted_consent_reference) VALUES(?,?,?,?,?,?,?,?,?)",[id,appId,st.approvalId,st.snapshot,app.snapshot,e?.eventId??null,s.userId,name,sealInvitation(legal,id+":handover")]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'invitation_handover_linked')",[appId,s.userId]);
 return {reference:app.reference};});
}
type GuardAction={kind:"review";review:{kind:string;outcome:string;rulesVersion?:string;authorityReference?:string;reasons?:string}}|{kind:"decision";panel:unknown}|{kind:"certificate"};
// Call inside the existing application transaction AFTER locking the application row.
// Only linked synthetic applications receive additional gates. Unlinked legacy records are unchanged.
export async function guardInvitationHandover(c:PoolConnection,s:VerifiedSession,appId:string,action:GuardAction){
 if(!isolated())return;
 const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM invitation_handovers WHERE application_id=?",[appId]);const original=rows[0];if(!original)return;
 if(await pendingReopening(c,appId))throw Error("Outstanding invitation reopening");const link=await effectiveHandover(c,original);
 if(!enabled())throw Error("Invitation workflow disabled");
 const st=await approvedInvitationState(c,String(link.draft_id));const app=await application(c,appId);
 if(st.approvalId!==link.approval_event_id||st.snapshot!==link.snapshot||app.snapshot!==link.application_snapshot||!matchingIdentity(st.profile,app.data))throw Error("Invitation or application changed; controlled review required");
 const e=await exemption(c,String(link.draft_id),st.revision,app.rulesVersion);
 const formal=e&&String(link.exemption_event_id)===e.eventId?e:null;
 if(action.kind==="review"){
  if(action.review.kind==="assessment"&&action.review.outcome==="exempted"){
   await activeRegistrar(c,s);
   const [prior]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[appId]);if(prior.length&&prior[0].outcome!=="pending")throw Error("Assessment already determined");
   if(!formal||action.review.rulesVersion!==formal.rulesVersion||action.review.authorityReference!==formal.authorityReference||action.review.reasons!==formal.reasons||s.userId===st.officerId||s.userId===st.memberId)throw Error("Current formal exemption evidence required");
  }
  return;
 }
 await activeRegistrar(c,s);
 if(s.userId===st.officerId||s.userId===st.memberId)throw Error("Independent registrar required");
 if(action.kind==="decision"&&action.panel!==st.profile.panel)throw Error("Approved panel mismatch");
 const [elig]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1",[appId]);
 const [assess]=await c.execute<RowDataPacket[]>("SELECT outcome,rules_version,authority_reference,reasons FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[appId]);
 const [training]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_training_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[appId]);
 const a=assess[0];
 if(elig[0]?.outcome!=="eligible"||training[0]?.outcome!=="completed"||!["passed","exempted"].includes(a?.outcome))throw Error("Prerequisites incomplete");
 if(a.outcome==="exempted"&&(!formal||a.rules_version!==formal.rulesVersion||a.authority_reference!==formal.authorityReference||a.reasons!==formal.reasons))throw Error("Formal exemption mismatch");
}
// Lock the existing application before any mutation of its reopening ledger.
async function lockedLink(c:PoolConnection,id:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM invitation_handovers WHERE draft_id=?",[id]);if(!rows.length)throw Error("Linked application required");
 const link=rows[0];await application(c,String(link.application_id));return link;
}
async function correctionAnchor(c:PoolConnection,appId:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT COALESCE(MAX(e.id),0) AS anchor FROM application_correction_events e JOIN application_correction_requests r ON r.id=e.request_id WHERE r.application_id=?",[appId]);return String(rows[0].anchor);
}
export async function openLinkedReopening(s:VerifiedSession,id:string,token:unknown,reason:unknown){
 if(!reopeningEnabled()||!validDraftId(id))throw Error("Reopening disabled");const note=reviewReason(reason);
 return tx(async c=>{if(!await reopeningSchema(c))throw Error("Reopening schema unavailable");const original=await lockedLink(c,id),appId=String(original.application_id),name=await activeRegistrar(c,s);
 await assertBeforeProgress(c,appId);await guardCorrectionProgress(c,appId);
 const l=await effectiveHandover(c,original),app=await application(c,appId),st=await approvedInvitationState(c,id);
 if(token!==st.token)throw Error("Review changed");
 if(s.userId===st.officerId||s.userId===st.memberId)throw Error("Independent registrar required");
 if(app.snapshot!==l.application_snapshot||!matchingIdentity(st.profile,app.data))throw Error("Application snapshot changed");
 const reopeningId=randomUUID();
 await c.execute("INSERT INTO invitation_reopenings(reopening_id,draft_id,application_id,prior_approval_id,prior_application_snapshot,correction_anchor,registrar_id,registrar_name,encrypted_reason) VALUES(?,?,?,?,?,?,?,?,?)",[reopeningId,id,appId,st.approvalId,app.snapshot,await correctionAnchor(c,appId),s.userId,name,sealInvitation(note,id+":"+reopeningId+":reopening")]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'invitation_reopening_opened')",[appId,s.userId]);return {reopeningId};
 });
}
export async function reattestLinkedReopening(s:VerifiedSession,id:string,reopeningId:unknown,token:unknown,consent:unknown,confirmedRulesVersion:unknown){
 if(!reopeningEnabled()||!validDraftId(id)||!validDraftId(reopeningId))throw Error("Reopening disabled");const legal=reviewReason(consent);
 return tx(async c=>{const original=await lockedLink(c,id),appId=String(original.application_id),name=await activeRegistrar(c,s);
 await assertBeforeProgress(c,appId);const r=await pendingReopening(c,appId);if(!r||r.reopening_id!==reopeningId||r.draft_id!==id)throw Error("Reopening changed");
 await guardCorrectionRequests(c,appId);
 const [corrections]=await c.execute<RowDataPacket[]>("SELECT r.state,r.id,e.id AS open_id,(SELECT MAX(x.id) FROM application_correction_events x WHERE x.request_id=r.id AND x.event='accepted') AS accepted_id,(SELECT MAX(x.recorded_at) FROM application_correction_events x WHERE x.request_id=r.id AND x.event='accepted') AS accepted_at FROM application_correction_requests r JOIN application_correction_events e ON e.request_id=r.id AND e.event='open' WHERE r.application_id=? AND e.id>? ORDER BY e.id DESC LIMIT 1",[appId,r.correction_anchor]);
 const correction=corrections[0];if(!correction||correction.state!=="accepted"||!correction.accepted_id)throw Error("Fresh accepted correction required");
 const app=await application(c,appId),st=await approvedInvitationState(c,id);
 if(token!==st.token)throw Error("Review changed");
 if(st.approvalId===r.prior_approval_id)throw Error("Fresh invitation approval required");
 // Every stage in the new approval chain must have been recorded after the accepted correction.
 const [fresh]=await c.execute<RowDataPacket[]>("SELECT a.id FROM invitation_review_events a JOIN invitation_review_events m ON m.id=a.prior_event_id JOIN invitation_review_events o ON o.id=m.prior_event_id JOIN invitation_review_events olda ON olda.id=? JOIN invitation_review_events oldm ON oldm.id=olda.prior_event_id WHERE a.id=? AND a.draft_id=? AND m.draft_id=? AND o.draft_id=? AND m.id<>oldm.id AND o.id<>oldm.prior_event_id AND a.recorded_at>=? AND m.recorded_at>=? AND o.recorded_at>=?",[r.prior_approval_id,st.approvalId,id,id,id,correction.accepted_at,correction.accepted_at,correction.accepted_at]);if(!fresh.length)throw Error("Fresh invitation review required");
 if(s.userId===st.officerId||s.userId===st.memberId)throw Error("Independent registrar required");
 if(!matchingIdentity(st.profile,app.data)||confirmedRulesVersion!==app.rulesVersion)throw Error("Applicant identity or accepted Rules mismatch");
 const e=await exemption(c,id,st.revision,app.rulesVersion);
 // Previous formal evidence is not carried forward; a newly authorized revision is necessary.
 const prior=await effectiveHandover(c,original);
 const [newEvidence]=e?await c.execute<RowDataPacket[]>("SELECT id FROM invitation_draft_events WHERE id=? AND draft_id=? AND recorded_at>=?",[e.eventId,id,correction.accepted_at]):[[]];
 const formal=e&&String(prior.exemption_event_id)!==e.eventId&&newEvidence.length?e:null;
 await c.execute("INSERT INTO invitation_reattestations(reopening_id,approval_event_id,snapshot,application_snapshot,exemption_event_id,correction_event_id,registrar_id,registrar_name,encrypted_consent_reference) VALUES(?,?,?,?,?,?,?,?,?)",[reopeningId,st.approvalId,st.snapshot,app.snapshot,formal?.eventId??null,correction.accepted_id,s.userId,name,sealInvitation(legal,id+":"+reopeningId+":reattestation")]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'invitation_reopening_reattested')",[appId,s.userId]);return {reference:app.reference};
 });
}
export async function handoverWorkspace(s:VerifiedSession,id:string){
 if(!validDraftId(id))throw Error("Invalid draft");
 return tx(async c=>{await activeRegistrar(c,s);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT h.*,a.reference FROM invitation_handovers h JOIN applications a ON a.id=h.application_id WHERE h.draft_id=?",[id]);
 const l=rows[0];
 if(!l){const st=await approvedInvitationState(c,id);return {id,token:st.token,linked:false as const};}
 // Read current evidence without altering any records.
 const app=await application(c,String(l.application_id)),effective=await effectiveHandover(c,l),pending=await pendingReopening(c,String(l.application_id));
 let st:Awaited<ReturnType<typeof approvedInvitationState>>|null=null;
 try{st=await approvedInvitationState(c,id);}catch(e){if(!(e instanceof Error)||e.message!=="Current invitation approval required")throw e;}
 const current=!!st&&!pending&&st.approvalId===effective.approval_event_id&&st.snapshot===effective.snapshot&&app.snapshot===effective.application_snapshot&&matchingIdentity(st.profile,app.data);
 const e=st?await exemption(c,id,st.revision,app.rulesVersion):null;
 let canOpen=false;if(reopeningEnabled()&&await reopeningSchema(c)&&!pending&&st&&app.snapshot===effective.application_snapshot){try{await assertBeforeProgress(c,String(l.application_id));await guardCorrectionRequests(c,String(l.application_id));canOpen=true;}catch{/* locked */}}
 return {id,linked:true as const,reference:app.reference,current,recordedAt:effective.recorded_at,registrarName:effective.registrar_name,token:st?.token??null,canOpen,reopeningEnabled:reopeningEnabled(),pending:pending?{id:String(pending.reopening_id),openedAt:pending.recorded_at,openedBy:pending.registrar_name}:null,formalExemption:current&&e&&String(effective.exemption_event_id)===e.eventId?e:null};
 });
}
