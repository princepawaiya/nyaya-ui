import "server-only";
import {getDisplayReference} from "./application-reference-lookup";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {validDraftId} from "./invitation-drafts";
import {sealInvitation,openInvitation} from "./invitation-profile";
import {communicationEnabled,communicationOrigin,communicationSender,syntheticRecipient} from "./communication-isolation";
import {codeValid,referenceValid} from "./applicant-recovery";
import {deliverySchema,deliveryClaim} from "./communication-delivery-state";
import {syntheticSmtpEnabled} from "./synthetic-mail-isolation";
import {transmitSyntheticMail,type SyntheticMail} from "./synthetic-smtp";
type Kind="access_reset"|"certificate_issued"|"certificate_reissued";
const digest=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
const subject=(kind:Kind)=>kind==="access_reset"?"Samanjasya ODR — access recovery":kind==="certificate_reissued"?"Samanjasya ODR — replacement empanelment certificate":"Welcome to Samanjasya ODR — empanelment certificate";
const mask=(email:string)=>email[0]+"***@"+email.split("@")[1];
async function contact(c:PoolConnection,id:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.reference,a.applicant_data,p.privacy_accepted FROM applications a LEFT JOIN application_acceptances p ON p.application_id=a.id WHERE a.id=?",[id]);const a=rows[0];if(!a)throw Error("Application unavailable");
 let data:Record<string,unknown>={};try{data=typeof a.applicant_data==="string"?JSON.parse(a.applicant_data):a.applicant_data??{};}catch{}
 const email=typeof data.email==="string"?data.email.trim().toLowerCase():"";
 const reference=String(a.reference);
 const displayReference=await getDisplayReference(id,reference,c);
 return {reference,displayReference,email:syntheticRecipient(email)&&Number(a.privacy_accepted)===1?email:null};
}
async function event(c:PoolConnection,id:string,actor:string|null,name:string|null,kind:"queued"|"simulated"|"suppressed"|"redeemed"|"superseded",reason:string){
 await c.execute("INSERT INTO application_communication_events(communication_id,actor_id,actor_name,event,reason_code) VALUES(?,?,?,?,?)",[id,actor,name,kind,reason]);
}
async function actorName(c:PoolConnection,id:string){const [rows]=await c.execute<RowDataPacket[]>("SELECT display_name FROM admin_accounts WHERE id=?",[id]);return String(rows[0]?.display_name??"Institutional officer");}
async function queue(c:PoolConnection,appId:string,actor:string,source:string,kind:Kind,attachment?:{number:string;sha256:string},resetCode?:string){
 if(!communicationEnabled())return null;
 const {reference,displayReference,email}=await contact(c,appId),id=randomUUID(),name=await actorName(c,actor);
 let payload:object|null=null;let token:string|null=null;
 const origin=process.env.SAMANJASYA_INVITATION_ORIGIN??"";
 const permitted=!!email&&communicationOrigin(origin);
 if(permitted&&email){
  if(kind==="access_reset"){
   if(!resetCode||!codeValid(resetCode))throw Error("Invalid reset credential");
   token=randomBytes(32).toString("base64url");
   payload={to:email,from:communicationSender,subject:subject(kind),body:"Application reference: "+displayReference+"\nA replacement access code has been generated. Use the private, single-use recovery link within 15 minutes: "+origin+"/access-recovery#token="+encodeURIComponent(token)+"&reference="+encodeURIComponent(reference)+"\nDo not share this link. Contact "+communicationSender+" if you did not request recovery."};
  }else payload={to:email,from:communicationSender,subject:subject(kind),body:"Application reference: "+displayReference+"\n"+(kind==="certificate_reissued"?"Your replacement empanelment certificate is attached.":"Welcome to Samanjasya ODR. Your empanelment certificate is attached.")+"\nFor assistance contact "+communicationSender+".",attachment:{filename:"empanelment-certificate.pdf",certificateNumber:attachment?.number,sha256:attachment?.sha256}};
 }
 await c.execute("INSERT INTO application_communications(id,application_id,source_key,kind,recipient_mask,recipient_hash,subject,encrypted_payload,attachment_certificate_number,attachment_sha256,state,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",[id,appId,source,kind,permitted&&email?mask(email):null,permitted&&email?digest(email):null,subject(kind),payload?sealInvitation(payload,id+":communication"):null,attachment?.number??null,attachment?.sha256??null,permitted?"queued":"suppressed",actor]);
 if(token&&resetCode){
  await c.execute("INSERT INTO application_communication_grants(token_hash,communication_id,application_id,access_hash,encrypted_code,expires_at) VALUES(?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 15 MINUTE))",[digest(token),id,appId,digest(resetCode),sealInvitation(resetCode,id+":recovery-code")]);
 }
 await event(c,id,actor,name,permitted?"queued":"suppressed",permitted?"synthetic_queue":"recipient_or_configuration_not_eligible");
 return id;
}
export async function enqueueResetNotice(c:PoolConnection,appId:string,actor:string,resetId:string,code:string){
 if(!communicationEnabled())return null;
 // Prior links are invalid after tracking reset; retain metadata/event history but erase recoverable secrets.
 const [old]=await c.execute<RowDataPacket[]>("SELECT g.communication_id,m.state FROM application_communication_grants g JOIN application_communications m ON m.id=g.communication_id WHERE g.application_id=? AND g.consumed_at IS NULL AND g.revoked_at IS NULL FOR UPDATE",[appId]);
 for(const r of old){
  await c.execute("UPDATE application_communication_grants SET revoked_at=UTC_TIMESTAMP(3),encrypted_code=NULL WHERE communication_id=?",[r.communication_id]);
  await c.execute("UPDATE application_communications SET encrypted_payload=NULL,state=IF(state='queued','suppressed',state) WHERE id=?",[r.communication_id]);
  await event(c,String(r.communication_id),actor,await actorName(c,actor),"superseded","new_reset");
 }
 return queue(c,appId,actor,"reset:"+resetId,"access_reset",undefined,code);
}
export async function enqueueCertificateNotice(c:PoolConnection,appId:string,actor:string,number:string,pdf:Buffer,reissued:boolean){
 if(!communicationEnabled())return null;
 if(!validDraftId(number)||pdf.subarray(0,5).toString()!=="%PDF-")throw Error("Invalid certificate attachment");
 return queue(c,appId,actor,"certificate:"+number,reissued?"certificate_reissued":"certificate_issued",{number,sha256:digest(pdf)});
}
function permitted(s:VerifiedSession|null){
 if(!communicationEnabled()||!s?.active||!s.mfaVerified||!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now()||!s.userId||!s.roles.some(r=>r==="registrar"||r==="super_admin"))throw Error("Access denied");
}
export function communicationAccess(s:VerifiedSession|null){permitted(s);}
async function authorize(c:PoolConnection,s:VerifiedSession,simulate=false){
 permitted(s);
 const [roles]=await c.execute<RowDataPacket[]>("SELECT a.display_name,r.role FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.active=1 AND a.id=? FOR UPDATE",[s.userId]);
 if(!roles.some(r=>s.roles.includes(r.role)&&[...(simulate?["registrar"]:["registrar","super_admin"])].includes(r.role)))throw Error("Access denied");
 return String(roles[0].display_name);
}
async function tx<T>(f:(c:PoolConnection)=>Promise<T>){const c=await getPool().getConnection();try{await c.beginTransaction();const r=await f(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
export async function communicationRegister(s:VerifiedSession,reference:string){
 if(!referenceValid(reference))throw Error("Invalid reference");
 return tx(async c=>{await authorize(c,s);
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=?",[reference]);if(!apps.length)throw Error("Unavailable");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id,kind,recipient_mask,subject,attachment_certificate_number,attachment_sha256,state,created_at FROM application_communications WHERE application_id=? ORDER BY created_at DESC,id DESC LIMIT 100",[apps[0].id]);
 const [events]=await c.execute<RowDataPacket[]>("SELECT e.communication_id,e.actor_name,e.event,e.reason_code,e.recorded_at FROM application_communication_events e JOIN application_communications m ON m.id=e.communication_id WHERE m.application_id=? ORDER BY e.id DESC LIMIT 500",[apps[0].id]);
 const delivery=await deliverySchema(c);const [attempts]=delivery?await c.execute<RowDataPacket[]>("SELECT t.communication_id,t.state FROM application_communication_deliveries t JOIN application_communications m ON m.id=t.communication_id WHERE m.application_id=?",[apps[0].id]):[[]];
 return {reference,sender:communicationSender,mode:syntheticSmtpEnabled()?"loopback_smtp":"synthetic_only",messages:rows.map(r=>({deliveryState:attempts.find(t=>t.communication_id===r.id)?.state??null,id:String(r.id),kind:r.kind,recipient:r.recipient_mask,subject:r.subject,attachmentNumber:r.attachment_certificate_number,attachmentSha256:r.attachment_sha256,state:r.state,createdAt:r.created_at,events:events.filter(e=>e.communication_id===r.id).map(e=>({actorName:e.actor_name,event:e.event,reason:e.reason_code,recordedAt:e.recorded_at}))}))};});
}
async function validQueued(c:PoolConnection,m:RowDataPacket){
 const a=await contact(c,String(m.application_id));if(!a.email||digest(a.email)!==m.recipient_hash||!m.encrypted_payload)return "recipient_changed";
 const payload=openInvitation(Buffer.from(m.encrypted_payload),String(m.id)+":communication") as {to:unknown;from:unknown;subject:unknown};
 if(payload.to!==a.email||payload.from!==communicationSender||payload.subject!==m.subject)return "payload_invalid";
 if(m.kind==="access_reset"){
  const [g]=await c.execute<RowDataPacket[]>("SELECT g.encrypted_code,g.access_hash,(g.expires_at>UTC_TIMESTAMP(3)) AS unexpired,g.revoked_at,g.consumed_at,t.access_hash AS current_hash FROM application_communication_grants g JOIN applicant_tracking t ON t.application_id=g.application_id WHERE g.communication_id=? FOR UPDATE",[m.id]);
  if(!g[0]||!Number(g[0].unexpired)||g[0].revoked_at||g[0].consumed_at||!g[0].encrypted_code||g[0].access_hash!==g[0].current_hash)return "reset_expired_or_superseded";
 }else{
  const [cert]=await c.execute<RowDataPacket[]>("SELECT c.pdf FROM institutional_certificates c JOIN institutional_decisions d ON d.id=c.decision_id AND d.application_id=c.application_id WHERE c.application_id=? AND c.certificate_number=? AND c.revoked_at IS NULL AND d.outcome='approved' AND DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 330 MINUTE)) BETWEEN d.starts_on AND d.ends_on",[m.application_id,m.attachment_certificate_number]);
  if(!cert.length||digest(Buffer.from(cert[0].pdf))!==m.attachment_sha256)return "certificate_not_current";
 }
 return null;
}
export async function simulateCommunication(s:VerifiedSession,reference:string,id:string){
 if(!referenceValid(reference)||!validDraftId(id))throw Error("Invalid message");
 return tx(async c=>{const name=await authorize(c,s,true);
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);if(!apps.length)throw Error("Unavailable");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM application_communications WHERE id=? AND application_id=? FOR UPDATE",[id,apps[0].id]);const m=rows[0];if(!m||m.state!=="queued")throw Error("Message not queued");
 if(syntheticSmtpEnabled()||await deliveryClaim(c,id))throw Error("Manual simulation unavailable for transport-managed messages");
 const reason=await validQueued(c,m);
 if(reason){
  await c.execute("UPDATE application_communications SET state='suppressed',encrypted_payload=NULL WHERE id=?",[id]);
  await c.execute("UPDATE application_communication_grants SET revoked_at=UTC_TIMESTAMP(3),encrypted_code=NULL WHERE communication_id=? AND consumed_at IS NULL",[id]);
  await event(c,id,s.userId,name,"suppressed",reason);return {state:"suppressed"};
 }
 // Intentional no-op transport: no SMTP/network call, no external recipient and no assertion of real delivery.
 await c.execute("UPDATE application_communications SET state='simulated' WHERE id=?",[id]);await event(c,id,s.userId,name,"simulated","no_external_delivery");return {state:"simulated"};
 });
}
// The worker has no HTTP entrypoint and only connects to the fixed loopback capture port.
async function claimSyntheticDelivery(id:string,appId:string){
 return tx(async c=>{
  if(!syntheticSmtpEnabled()||!await deliverySchema(c))throw Error("Synthetic delivery disabled");
  const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE id=? FOR UPDATE",[appId]);if(!apps.length)return false;
  const [rows]=await c.execute<RowDataPacket[]>("SELECT state FROM application_communications WHERE id=? AND application_id=? FOR UPDATE",[id,appId]);
  if(rows[0]?.state!=="queued"||await deliveryClaim(c,id))return false;
  await c.execute("INSERT INTO application_communication_deliveries(communication_id,state) VALUES(?,'claimed')",[id]);return true;
 });
}
async function finishSyntheticDelivery(c:PoolConnection,id:string,state:"accepted"|"suppressed"|"uncertain",reason:string){
 await c.execute("UPDATE application_communication_deliveries SET state=?,reason_code=?,completed_at=UTC_TIMESTAMP(3) WHERE communication_id=? AND state='claimed'",[state,reason,id]);
 if(state==="accepted"){
  await c.execute("UPDATE application_communications SET state='simulated' WHERE id=? AND state='queued'",[id]);
  await event(c,id,null,null,"simulated",reason);
 }else{
  await c.execute("UPDATE application_communications SET state='suppressed',encrypted_payload=NULL WHERE id=? AND state='queued'",[id]);
  await c.execute("UPDATE application_communication_grants SET revoked_at=UTC_TIMESTAMP(3),encrypted_code=NULL WHERE communication_id=? AND consumed_at IS NULL AND revoked_at IS NULL",[id]);
  await event(c,id,null,null,"suppressed",reason);
 }
}
async function dispatchClaim(id:string,appId:string){
 return tx<"accepted"|"suppressed"|"uncertain">(async c=>{
  if(!syntheticSmtpEnabled()||!await deliverySchema(c))throw Error("Synthetic delivery disabled");
  // Holding the same application lock used by resets/certificate revocation prevents stale sends.
  await c.execute("SELECT id FROM applications WHERE id=? FOR UPDATE",[appId]);
  const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM application_communications WHERE id=? AND application_id=? FOR UPDATE",[id,appId]);const m=rows[0];
  if(!m||await deliveryClaim(c,id)!=="claimed")throw Error("Delivery claim unavailable");
  if(m.state!=="queued"){await finishSyntheticDelivery(c,id,"suppressed","superseded_before_dispatch");return "suppressed";}
  let mail:SyntheticMail;
  try{
   const reason=await validQueued(c,m);if(reason){await finishSyntheticDelivery(c,id,"suppressed",reason);return "suppressed";}
   const payload=openInvitation(Buffer.from(m.encrypted_payload),id+":communication") as {to:string;subject:string;body:string;attachment?:{certificateNumber:string;sha256:string}};
   const contactInfo=await contact(c,appId);
   if(typeof payload.body!=="string"||
 ![contactInfo.reference,contactInfo.displayReference].some(
  ref=>payload.body.startsWith("Application reference: "+ref+"\n")
 ))throw Error("Payload invalid");
   mail={id,to:payload.to,subject:payload.subject,body:payload.body};
   if(m.kind==="access_reset"){
    const token=payload.body.match(/https:\/\/synthetic\.example\.invalid\/access-recovery#token=([A-Za-z0-9_-]{43})&reference=([^\s]+)/);
    if(!token||decodeURIComponent(token[2])!==contactInfo.reference)throw Error("Recovery payload invalid");
    const [grants]=await c.execute<RowDataPacket[]>("SELECT token_hash,encrypted_code FROM application_communication_grants WHERE communication_id=?",[id]);
    if(!grants[0]||digest(token[1])!==grants[0].token_hash)throw Error("Recovery payload invalid");
    const code=openInvitation(Buffer.from(grants[0].encrypted_code),id+":recovery-code");if(typeof code!=="string"||payload.body.includes(code))throw Error("Recovery payload invalid");
   }else{
    if(payload.attachment?.certificateNumber!==m.attachment_certificate_number||payload.attachment?.sha256!==m.attachment_sha256)throw Error("Attachment metadata invalid");
    const [cert]=await c.execute<RowDataPacket[]>("SELECT pdf FROM institutional_certificates WHERE application_id=? AND certificate_number=? AND revoked_at IS NULL",[appId,m.attachment_certificate_number]);if(!cert.length)throw Error("Attachment unavailable");
    mail.pdf=Buffer.from(cert[0].pdf);mail.sha256=String(m.attachment_sha256);if(digest(mail.pdf)!==mail.sha256)throw Error("Attachment changed");
   }
  }catch{await finishSyntheticDelivery(c,id,"suppressed","payload_or_evidence_invalid");return "suppressed";}
  try{await transmitSyntheticMail(mail);}catch{
   // The peer may have accepted DATA before connection loss. Do not retry or disclose secrets.
   await finishSyntheticDelivery(c,id,"uncertain","loopback_smtp_uncertain");return "uncertain";
  }
  await finishSyntheticDelivery(c,id,"accepted","loopback_smtp_accepted");return "accepted";
 });
}
export async function dispatchSyntheticBatch(limit=20){
 if(!syntheticSmtpEnabled()||!Number.isInteger(limit)||limit<1||limit>25)throw Error("Synthetic delivery disabled");
 const candidates=await tx(async c=>{
  if(!await deliverySchema(c))throw Error("Synthetic delivery schema unavailable");
  const [r]=await c.execute<RowDataPacket[]>("SELECT m.id,m.application_id FROM application_communications m LEFT JOIN application_communication_deliveries t ON t.communication_id=m.id WHERE m.state='queued' AND t.communication_id IS NULL ORDER BY m.created_at,m.id LIMIT "+limit);return r;
 });
 const result={accepted:0,suppressed:0,uncertain:0,skipped:0};
 for(const m of candidates){
  const id=String(m.id),appId=String(m.application_id);
  if(!await claimSyntheticDelivery(id,appId)){result.skipped++;continue;}
  try{const state=await dispatchClaim(id,appId);result[state]++;}catch{
   // If a transaction aborts or process dies, retain the durable claim. No retry.
   result.uncertain++;
  }
 }
 return result;
}
export async function allowRecoveryAttempt(){
 if(!communicationEnabled())return false;
 return tx(async c=>{const scope=digest("synthetic-recovery-global"),window=Math.floor(Date.now()/60000);
 await c.execute("INSERT IGNORE INTO application_communication_limits(scope_hash,window_id,attempts) VALUES(?,?,0)",[scope,window]);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT window_id,attempts FROM application_communication_limits WHERE scope_hash=? FOR UPDATE",[scope]);
 const n=Number(rows[0].window_id)===window?Number(rows[0].attempts):0;
 if(n>=30)return false;await c.execute("UPDATE application_communication_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,n+1,scope]);return true;});
}
export async function redeemIssuedAccess(reference:string,token:string){
 if(!communicationEnabled()||!referenceValid(reference)||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error("Recovery unavailable");
 return tx(async c=>{
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);if(!apps.length)throw Error("Recovery unavailable");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT g.*,m.state,m.recipient_hash,(g.expires_at>UTC_TIMESTAMP(3)) AS unexpired,t.access_hash AS current_hash FROM application_communication_grants g JOIN application_communications m ON m.id=g.communication_id JOIN applicant_tracking t ON t.application_id=g.application_id WHERE g.token_hash=? AND g.application_id=? FOR UPDATE",[digest(token),apps[0].id]);const g=rows[0];
 if(!g||g.state!=="simulated"||!Number(g.unexpired)||g.consumed_at||g.revoked_at||!g.encrypted_code||g.current_hash!==g.access_hash)throw Error("Recovery unavailable");
 const a=await contact(c,String(apps[0].id));if(!a.email||digest(a.email)!==g.recipient_hash)throw Error("Recovery unavailable");
 const code=openInvitation(Buffer.from(g.encrypted_code),String(g.communication_id)+":recovery-code");if(typeof code!=="string"||!codeValid(code)||digest(code)!==g.access_hash)throw Error("Recovery unavailable");
 await c.execute("UPDATE application_communication_grants SET consumed_at=UTC_TIMESTAMP(3),encrypted_code=NULL WHERE token_hash=?",[digest(token)]);
 await c.execute("UPDATE application_communications SET encrypted_payload=NULL WHERE id=?",[g.communication_id]);
 await event(c,String(g.communication_id),null,null,"redeemed","single_use_recovery");
 return {reference,code};
 });
}
