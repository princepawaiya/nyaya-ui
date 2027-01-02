import "server-only";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import type {PoolConnection,RowDataPacket,ResultSetHeader} from "mysql2/promise";
import type {Role,VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {mailWorkspaceMode,liveDispatchEnabled,mailDefaults,requireMailSession,canManageMail,validateOfficialSender,validateRecipient,requireDispatchAccess,subjectAndBody,reasonLabels,operationFingerprint,newDispatchOtp,otpDigest,verifyDispatchOtp,emailLookupHash,otpMaxAttempts,maxRecipients,type MailGrant,type MailReason,type ApprovedMessage} from "./v41-mail-policy";
import {renderMailDraft} from "./v41-mail-templates";
import {mailKeys,sealMail,openMail} from "./v41-mail-vault";
import {syntheticMessage,deliverTitanMessage,verifyTitanMailbox,smtpPassword,DispatchTransportError,type Attachment,type MailMessage} from "./v41-mail-smtp";
import {effectiveDocumentInventory,verifyEvidenceBytes} from "./effective-documents";
import {persistTrackingReset} from "./applicant-tracking-reset";

// The live workspace and worker require separate explicit configuration switches.
export function liveV41Workspace(){return mailWorkspaceMode()==="live";}
export function v41StoreEnabled(){return mailWorkspaceMode()!=="off"&&process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED==="true";}
const uuid=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const assertId=(id:unknown)=>{if(!uuid(id))throw Error("Invalid identifier");return id;};
const mask=(email:string)=>email[0]+"***@"+email.split("@")[1];
const manualReasons=["invitation","deficiency","correction","assessment_invitation","assessment_completed","training_invitation","training_completed","approved","rejected","certificate","general","recovery","team"] as const;
export const v41ManualReasons=manualReasons;
const manual=(v:unknown):v is MailReason=>typeof v==="string"&&(manualReasons as readonly string[]).includes(v);
const privileged=(s:VerifiedSession)=>s.roles.some(r=>r==="super_admin"||r==="registrar");
async function tx<T>(f:(c:PoolConnection)=>Promise<T>){
 if(!v41StoreEnabled())throw Error("V4.1 mail store disabled");
 mailKeys();
 const c=await getPool().getConnection();
 try{await c.beginTransaction();const v=await f(c);await c.commit();return v;}
 catch(e){await c.rollback();throw e;}finally{c.release();}
}
async function actor(c:PoolConnection,s:VerifiedSession){
 requireMailSession(s);
 const [r]=await c.execute<RowDataPacket[]>("SELECT r.role FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 FOR UPDATE",[s.userId]);
 const roles=r.map(x=>x.role as Role).filter(x=>s.roles.includes(x));
 if(!roles.length)throw Error("Access denied");
 return {...s,roles};
}
async function settings(c:PoolConnection){
 const [rows]=await c.query<RowDataPacket[]>("SELECT * FROM v41_mail_settings WHERE id=1 FOR UPDATE");
 const r=rows[0];if(!r||!r.authorization_verified_at)throw Error("Mail configuration unavailable");
 validateOfficialSender(r.authorization_address,mailWorkspaceMode());if(mailWorkspaceMode()==="live"&&r.authorization_address!==mailDefaults.authorization)throw Error("Approval mailbox mismatch");return r;
}
async function event(c:PoolConnection,op:string|null,message:string|null,actorId:string|null,name:string,reason:string){
 await c.execute("INSERT INTO v41_mail_events(operation_id,message_id,actor_id,event,reason_code) VALUES(?,?,?,?,?)",[op,message,actorId,name,reason]);
}
async function sender(c:PoolConnection,s:VerifiedSession,id:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM v41_mail_senders WHERE id=? AND enabled=1 AND verified_at IS NOT NULL FOR UPDATE",[assertId(id)]);
 const row=rows[0];if(!row)throw Error("Sender unavailable");
 const address=validateOfficialSender(row.address,mailWorkspaceMode());
 const [user]=await c.execute<RowDataPacket[]>("SELECT * FROM v41_mail_user_grants WHERE account_id=? AND sender_id=? FOR UPDATE",[s.userId,id]);
 const [role]=await c.execute<RowDataPacket[]>("SELECT * FROM v41_mail_role_grants WHERE sender_id=? FOR UPDATE",[id]);
 // Explicit user permission overrides inherited role permission, including explicit denial.
 const grants=user.length?user:role.filter(x=>s.roles.includes(x.role));
 const grant:MailGrant={senderId:id,individual:grants.some(x=>!!Number(x.individual_allowed)),bulk:grants.some(x=>!!Number(x.individual_allowed)&&!!Number(x.bulk_allowed)),attachments:grants.some(x=>!!Number(x.individual_allowed)&&!!Number(x.attachments_allowed))};
 return {address,grant};
}
async function contact(c:PoolConnection,s:VerifiedSession,id:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,a.reference,a.applicant_data,p.privacy_accepted FROM applications a JOIN application_acceptances p ON p.application_id=a.id WHERE a.id=? FOR UPDATE",[assertId(id)]);
 const r=rows[0];if(!r||Number(r.privacy_accepted)!==1)throw Error("Application unavailable");
 if(!privileged(s)){
  const [assigned]=await c.execute<RowDataPacket[]>("SELECT account_id FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[id,s.userId]);
  if(!assigned.length)throw Error("Access denied");
 }
 const data=typeof r.applicant_data==="string"?JSON.parse(r.applicant_data):r.applicant_data;
 return {recipient:validateRecipient(data?.email,mailWorkspaceMode()),name:String(data?.firstName??"Applicant")+" "+String(data?.lastName??""),reference:String(r.reference)};
}
async function teamContact(c:PoolConnection,s:VerifiedSession,id:string){
 if(!privileged(s))throw Error("Access denied");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id,email,display_name FROM admin_accounts WHERE id=? AND active=1 FOR UPDATE",[assertId(id)]);
 const r=rows[0];if(!r)throw Error("Team member unavailable");
 return {recipient:validateRecipient(r.email,mailWorkspaceMode()),name:String(r.display_name),reference:undefined};
}
export async function listSyntheticTeam(s:VerifiedSession){
 return tx(async c=>{
  const a=await actor(c,s);if(!privileged(a))throw Error("Access denied");
  const [rows]=await c.query<RowDataPacket[]>("SELECT id,email,display_name FROM admin_accounts WHERE active=1 ORDER BY display_name,id LIMIT 250");
  return rows.flatMap(r=>{try{return [{id:String(r.id),name:String(r.display_name),recipient:mask(validateRecipient(r.email,mailWorkspaceMode()))}];}catch{return [];}});
 });
}
async function documentRows(c:PoolConnection,s:VerifiedSession,id:string){
 if(!s.roles.some(r=>["super_admin","registrar","scrutiny_officer"].includes(r)))throw Error("Access denied");
 await contact(c,s,id);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id,category,storage_key,media_type,byte_count,sha256,review_status FROM application_documents WHERE application_id=? FOR UPDATE",[id]);
 return (await effectiveDocumentInventory(c,id,rows)).filter(r=>r.review_status==="scanned_clean"&&r.media_type==="application/pdf"&&Number(r.byte_count)>0&&Number(r.byte_count)<=5*1024*1024);
}
export async function listSyntheticDocuments(s:VerifiedSession,id:string,senderId:string){
 return tx(async c=>{const a=await actor(c,s);const {grant}=await sender(c,a,senderId);if(!grant.individual||!grant.attachments)throw Error("Access denied");
 return (await documentRows(c,a,id)).map(r=>({id:String(r.id),category:String(r.category)}));});
}
async function documents(c:PoolConnection,s:VerifiedSession,id:string,documentIds:string[]=[]):Promise<Attachment[]>{
 if(!Array.isArray(documentIds)||documentIds.length>3||new Set(documentIds).size!==documentIds.length||documentIds.some(x=>!uuid(x)))throw Error("Invalid attachments");
 if(!documentIds.length)return [];
 const rows=await documentRows(c,s,id);
 const result:Attachment[]=[];
 for(const doc of documentIds){const r=rows.find(x=>x.id===doc);if(!r)throw Error("Document unavailable");
  const bytes=await verifyEvidenceBytes(id,{id:r.id,byte_count:r.byte_count,sha256:r.sha256});if(bytes.subarray(0,5).toString()!=="%PDF-")throw Error("Invalid document");
  result.push({name:"document-"+doc+".pdf",bytes});}
 return result;
}
async function messageAttachments(c:PoolConnection,s:VerifiedSession,id:string,reason:MailReason,documentIds:string[]=[]){
 if(reason==="recovery"&&documentIds.length)throw Error("Recovery attachments not permitted");
 const result=await documents(c,s,id,documentIds);
 if(reason==="certificate")result.unshift(await certificate(c,id));
 if(result.length>3||result.reduce((n,x)=>n+x.bytes.length,0)>5*1024*1024)throw Error("Attachment limit exceeded");
 return result;
}
async function certificate(c:PoolConnection,id:string):Promise<Attachment>{
 const [rows]=await c.execute<RowDataPacket[]>("SELECT c.pdf FROM institutional_certificates c JOIN institutional_decisions d ON d.id=c.decision_id AND d.application_id=c.application_id WHERE c.application_id=? AND c.revoked_at IS NULL AND d.outcome='approved' AND DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)) BETWEEN d.starts_on AND d.ends_on AND d.id=(SELECT MAX(id) FROM institutional_decisions WHERE application_id=?) FOR UPDATE",[id,id]);
 if(rows.length!==1||!Buffer.isBuffer(rows[0].pdf)||rows[0].pdf.length>5*1024*1024||rows[0].pdf.subarray(0,5).toString()!=="%PDF-")throw Error("Current certificate unavailable");
 return {name:"empanelment-certificate.pdf",bytes:rows[0].pdf};
}
async function context(c:PoolConnection,id:string,reason:MailReason,recoveryId?:string){
 const attachmentHashes:string[]=[];
 if(reason==="approved"||reason==="rejected"){
  const [r]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE",[id]);
  if(r[0]?.outcome!==reason)throw Error("Decision unavailable");
 }
 if(reason==="certificate")attachmentHashes.push(createHash("sha256").update((await certificate(c,id)).bytes).digest("hex"));
 if(reason==="recovery"){
  const [r]=await c.execute<RowDataPacket[]>("SELECT r.id,t.access_hash FROM v41_applicant_recovery_requests r JOIN applicant_tracking t ON t.application_id=r.application_id WHERE r.id=? AND r.application_id=? AND r.state='pending' AND r.privacy_sha256=? FOR UPDATE",[assertId(recoveryId),id,process.env.SAMANJASYA_PRIVACY_SHA256??""]);
  if(r.length!==1||! /^[a-f0-9]{64}$/.test(r[0].access_hash))throw Error("Recovery unavailable");
  return {attachmentHashes,recoveryId,trackingHash:String(r[0].access_hash)};
 }
 return {attachmentHashes};
}
// Fixture addresses are fictional; live identities require verified SMTP authentication.
export async function configureSyntheticSender(s:VerifiedSession,input:{address:unknown;authorization:unknown;defaultSender:boolean}){
 return tx(async c=>{
  const a=await actor(c,s);if(!canManageMail(a))throw Error("Access denied");
  const address=validateOfficialSender(input.address,mailWorkspaceMode()),authorization=validateOfficialSender(input.authorization,mailWorkspaceMode());
  const live=mailWorkspaceMode()==="live";
  if(live){
   if(authorization!==mailDefaults.authorization)throw Error("Approval mailbox mismatch");
   await verifyTitanMailbox(address,smtpPassword(address));
   await verifyTitanMailbox(authorization,smtpPassword(authorization));
  }
  if(address===authorization||typeof input.defaultSender!=="boolean")throw Error("Invalid configuration");
  const [existing]=await c.query<RowDataPacket[]>("SELECT * FROM v41_mail_settings WHERE id=1 FOR UPDATE");
  const [same]=await c.execute<RowDataPacket[]>("SELECT id FROM v41_mail_senders WHERE address=? FOR UPDATE",[address]);
  const id=same[0]?.id??randomUUID();
  if(!same.length)await c.execute("INSERT INTO v41_mail_senders(id,address,credential_slot,enabled,verified_at) VALUES(?,?,?,1,UTC_TIMESTAMP(3))",[id,address,(live?"mailbox-":"fixture-")+id]);
  if(!existing.length){if(!input.defaultSender)throw Error("Select initial default sender");await c.execute("INSERT INTO v41_mail_settings(id,default_sender_id,authorization_address,authorization_verified_at) VALUES(1,?,?,UTC_TIMESTAMP(3))",[id,authorization]);}
  else await c.execute("UPDATE v41_mail_settings SET default_sender_id=?,authorization_address=?,authorization_verified_at=UTC_TIMESTAMP(3),revision=revision+1 WHERE id=1",[input.defaultSender?id:existing[0].default_sender_id,authorization]);
  await event(c,null,null,a.userId,"sender_configured",live?"smtp_auth_verified":"synthetic_identity_only");return {id,address};
 });
}
export async function setSyntheticGrant(s:VerifiedSession,input:{senderId:unknown;accountId?:unknown;role?:unknown;individual:unknown;bulk:unknown;attachments:unknown}){
 return tx(async c=>{
  const a=await actor(c,s);if(!canManageMail(a))throw Error("Access denied");await settings(c);
  const id=assertId(input.senderId);
  if([input.individual,input.bulk,input.attachments].some(v=>typeof v!=="boolean")||(!input.individual&&(input.bulk||input.attachments)))throw Error("Invalid permission");
  const params=[id,Number(input.individual),Number(input.bulk),Number(input.attachments)];
  if(input.accountId!==undefined&&input.role===undefined){
   const user=assertId(input.accountId);
   await c.execute("INSERT INTO v41_mail_user_grants(account_id,sender_id,individual_allowed,bulk_allowed,attachments_allowed) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE individual_allowed=VALUES(individual_allowed),bulk_allowed=VALUES(bulk_allowed),attachments_allowed=VALUES(attachments_allowed)",[user,...params]);
  }else if(input.accountId===undefined&&typeof input.role==="string"&&["super_admin","registrar","scrutiny_officer","assessment_officer","committee_member","audit_officer"].includes(input.role)){
   await c.execute("INSERT INTO v41_mail_role_grants(role,sender_id,individual_allowed,bulk_allowed,attachments_allowed) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE individual_allowed=VALUES(individual_allowed),bulk_allowed=VALUES(bulk_allowed),attachments_allowed=VALUES(attachments_allowed)",[input.role,...params]);
  }else throw Error("Invalid grant");
  await c.query("UPDATE v41_mail_settings SET revision=revision+1 WHERE id=1");
  await event(c,null,null,a.userId,"sender_grant_updated","permission_updated");return {ok:true};
 });
}
export async function draftSyntheticUpdate(s:VerifiedSession,input:{senderId:string;applicationId?:string;teamAccountId?:string;reason:unknown;recoveryId?:string;documentIds?:string[]}){
 return tx(async c=>{
  const a=await actor(c,s);await settings(c);
  if(!manual(input.reason))throw Error("Unsupported reason");
  const {grant}=await sender(c,a,input.senderId);
  const team=input.reason==="team";
  if(team&&(input.applicationId||input.recoveryId||input.documentIds?.length))throw Error("Invalid team target");
  const info=team?await teamContact(c,a,assertId(input.teamAccountId)):await contact(c,a,assertId(input.applicationId));
  const ctx=team?{attachmentHashes:[],recoveryId:undefined}:await context(c,assertId(input.applicationId),input.reason,input.recoveryId);
  if(!team)ctx.attachmentHashes=(await messageAttachments(c,a,assertId(input.applicationId),input.reason,input.documentIds)).map(x=>createHash("sha256").update(x.bytes).digest("hex"));
  requireDispatchAccess(a,grant,{reason:input.reason,count:1,attachments:ctx.attachmentHashes.length>0,assigned:true,recoveryGrant:!!ctx.recoveryId});
  return {...renderMailDraft(input.reason,info.name.trim(),info.reference),recipient:mask(info.recipient),attachment:ctx.attachmentHashes.length>0};
 });
}
type Draft={senderId:string;senderAddress:string;reason:MailReason;configVersion:number;messages:ApprovedMessage[]};
async function outbox(c:PoolConnection,op:string,app:string|null,actorId:string,senderId:string,from:string,to:string,reason:string,source:string,payload:object){
 const id=randomUUID();
 await c.execute("INSERT INTO v41_mail_outbox(id,operation_id,application_id,actor_id,sender_id,source_key,sender_address,recipient_hash,recipient_mask,reason,encrypted_payload,state) VALUES(?,?,?,?,?,?,?,?,?,?,?,'queued')",[id,op,app,actorId,senderId,source,from,emailLookupHash(mailKeys().lookup,to),mask(to),reason,sealMail(payload,id+":outbox")]);
 await event(c,op,id,actorId,"queued",mailWorkspaceMode()==="live"?"approved_queue":"synthetic_only");return id;
}
export async function requestSyntheticOtp(s:VerifiedSession,input:{senderId:string;reason:unknown;messages:{applicationId?:string;teamAccountId?:string;subject:unknown;body:unknown;recoveryId?:string;documentIds?:string[]}[]}){
 return tx(async c=>{
  const a=await actor(c,s),cfg=await settings(c);
  if(!manual(input.reason)||!Array.isArray(input.messages)||input.messages.length<1||input.messages.length>maxRecipients)throw Error("Invalid message operation");
  const {grant,address}=await sender(c,a,input.senderId);
  // Expire stale challenges before issuing another; never leave an expired code
  // or draft sealed indefinitely just because the operator abandoned the form.
  await c.query("UPDATE v41_mail_outbox m JOIN v41_mail_operations o ON o.id=m.operation_id SET m.encrypted_payload=NULL,m.state=IF(m.state='queued','suppressed',m.state),m.completed_at=COALESCE(m.completed_at,UTC_TIMESTAMP(3)) WHERE o.state='awaiting_otp' AND o.otp_expires_at<=UTC_TIMESTAMP(3) AND m.reason='dispatch_otp'");
  await c.query("UPDATE v41_mail_operations SET state='expired',otp_digest=NULL,encrypted_draft=X'' WHERE state='awaiting_otp' AND otp_expires_at<=UTC_TIMESTAMP(3)");
  const [recent]=await c.execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM v41_mail_operations WHERE actor_id=? AND created_at>DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 10 MINUTE)",[a.userId]);
  if(Number(recent[0].n)>=5)throw Error("Authorization rate limit");
  const messages:ApprovedMessage[]=[];
  for(const m of [...input.messages].sort((x,y)=>String(x.applicationId??x.teamAccountId).localeCompare(String(y.applicationId??y.teamAccountId)))){
   const team=input.reason==="team";
   if(team&&(m.applicationId||m.recoveryId||m.documentIds?.length)||!team&&m.teamAccountId)throw Error("Invalid target");
   const info=team?await teamContact(c,a,assertId(m.teamAccountId)):await contact(c,a,assertId(m.applicationId));
   const ctx=team?{attachmentHashes:[]}:await context(c,assertId(m.applicationId),input.reason,m.recoveryId);
   if(!team)ctx.attachmentHashes=(await messageAttachments(c,a,assertId(m.applicationId),input.reason,m.documentIds)).map(x=>createHash("sha256").update(x.bytes).digest("hex"));
   const recipient=info.recipient;
   const fields=input.reason==="recovery"?renderMailDraft("recovery",info.name.trim(),info.reference):subjectAndBody(m.subject,m.body);
   if(/\[(?:Details|Approved[^\]]*|Institutional update|Internal institutional update|Assessment schedule[^\]]*|Schedule[^\]]*)\]/.test(fields.body))throw Error("Complete the draft");
   messages.push({applicationId:m.applicationId??null,teamAccountId:m.teamAccountId,documentIds:m.documentIds??[],recipient,...fields,...ctx});
  }
  requireDispatchAccess(a,grant,{reason:input.reason,count:messages.length,attachments:messages.some(m=>m.attachmentHashes.length>0),assigned:true,recoveryGrant:messages.every(m=>!!m.recoveryId)});
  const d:Draft={senderId:input.senderId,senderAddress:address,reason:input.reason,configVersion:Number(cfg.revision),messages};
  const fp=operationFingerprint({...d,actor:a.userId}),id=randomUUID(),otp=newDispatchOtp();
  await c.execute("INSERT INTO v41_mail_operations(id,actor_id,sender_id,reason,fingerprint,otp_digest,otp_expires_at,encrypted_draft) VALUES(?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE),?)",[id,a.userId,d.senderId,d.reason,fp,otpDigest(mailKeys().otp,id,fp,otp),sealMail(d,id+":draft")]);
  for(const m of messages)if(m.applicationId)await c.execute("INSERT INTO v41_mail_operation_applications(operation_id,application_id) VALUES(?,?)",[id,m.applicationId]);
  await outbox(c,id,null,a.userId,String(cfg.default_sender_id),String((await senderAddress(c,String(cfg.default_sender_id)))),String(cfg.authorization_address),"dispatch_otp","otp:"+id,{roles:a.roles,actorExpiresAt:a.expiresAt,configVersion:Number(cfg.revision),subject:mailWorkspaceMode()==="live"?"Samanjasya dispatch authorization":"Synthetic dispatch authorization",body:"Authorization code: "+otp+"\nOperation "+id+"\nExpires in five minutes."});
  return {id,expiresIn:300,recipients:messages.length};
 });
}
async function senderAddress(c:PoolConnection,id:string){
 const [r]=await c.execute<RowDataPacket[]>("SELECT address FROM v41_mail_senders WHERE id=? AND enabled=1 AND verified_at IS NOT NULL FOR UPDATE",[id]);
 return validateOfficialSender(r[0]?.address,mailWorkspaceMode());
}
export async function authorizeSyntheticUpdate(s:VerifiedSession,id:string,otp:unknown){
 return tx(async c=>{
  const a=await actor(c,s),cfg=await settings(c);
  const [rows]=await c.execute<RowDataPacket[]>("SELECT *,UNIX_TIMESTAMP(otp_expires_at)*1000 AS expires_ms,UNIX_TIMESTAMP(UTC_TIMESTAMP(3))*1000 AS now_ms FROM v41_mail_operations WHERE id=? AND actor_id=? FOR UPDATE",[assertId(id),a.userId]);
  const r=rows[0];if(!r||r.state!=="awaiting_otp"||typeof otp!=="string")return {authorized:false};
  const [challenge]=await c.execute<RowDataPacket[]>("SELECT state FROM v41_mail_outbox WHERE operation_id=? AND reason='dispatch_otp' FOR UPDATE",[id]);
  if(challenge[0]?.state!=="accepted")return {authorized:false};
  const d=openMail<Draft>(Buffer.from(r.encrypted_draft),id+":draft");
  const {grant,address}=await sender(c,a,d.senderId);
  const messages:ApprovedMessage[]=[];
  for(const m of d.messages){
   if(d.reason==="team"){const info=await teamContact(c,a,assertId(m.teamAccountId));messages.push({...m,recipient:info.recipient});}
   else{const info=await contact(c,a,m.applicationId!);const ctx=await context(c,m.applicationId!,d.reason,m.recoveryId);ctx.attachmentHashes=(await messageAttachments(c,a,m.applicationId!,d.reason,m.documentIds)).map(x=>createHash("sha256").update(x.bytes).digest("hex"));messages.push({...m,recipient:info.recipient,...ctx});}
  }
  requireDispatchAccess(a,grant,{reason:d.reason,count:messages.length,attachments:messages.some(m=>m.attachmentHashes.length>0),assigned:true,recoveryGrant:messages.every(m=>!!m.recoveryId)});
  const fp=operationFingerprint({...d,actor:a.userId,messages,senderAddress:address,configVersion:Number(cfg.revision)});
  const attempts=Number(r.otp_attempts);
  const ok=verifyDispatchOtp({key:mailKeys().otp,operationId:id,fingerprint:r.fingerprint,currentFingerprint:fp,otp,storedDigest:r.otp_digest,expiresAt:Number(r.expires_ms),now:Number(r.now_ms),attempts,consumed:!!r.consumed_at});
  if(!ok){
   const expire=attempts+1>=otpMaxAttempts||Number(r.now_ms)>=Number(r.expires_ms)||fp!==r.fingerprint;
   await c.execute("UPDATE v41_mail_operations SET otp_attempts=otp_attempts+1,state=?,otp_digest=IF(?,NULL,otp_digest),encrypted_draft=IF(?,X'',encrypted_draft) WHERE id=?",[expire?"expired":"awaiting_otp",expire,expire,id]);
   if(expire)await c.execute("UPDATE v41_mail_outbox SET state=IF(state='queued','suppressed',state),encrypted_payload=NULL,completed_at=COALESCE(completed_at,UTC_TIMESTAMP(3)) WHERE operation_id=? AND reason='dispatch_otp'",[id]);
   await event(c,id,null,a.userId,"authorization_denied","invalid_or_expired");return {authorized:false};
  }
  await c.execute("UPDATE v41_mail_operations SET state='authorized',consumed_at=UTC_TIMESTAMP(3),otp_digest=NULL,encrypted_draft=X'' WHERE id=?",[id]);
  await c.execute("UPDATE v41_mail_outbox SET state=IF(state='queued','suppressed',state),encrypted_payload=NULL,completed_at=COALESCE(completed_at,UTC_TIMESTAMP(3)) WHERE operation_id=? AND reason='dispatch_otp'",[id]);
  for(const [i,m] of messages.entries()){
   const code=m.recoveryId?randomBytes(32).toString("base64url"):undefined;
   if(m.recoveryId)await c.execute("UPDATE v41_applicant_recovery_requests SET state='authorized' WHERE id=? AND state='pending'",[m.recoveryId]);
   await outbox(c,id,m.applicationId,a.userId,d.senderId,address,m.recipient,d.reason,"message:"+id+":"+i,{subject:m.subject,body:code?m.body.replace("[System-managed access details]","Access code: "+code+"\nKeep this code private."):m.body,roles:a.roles,actorExpiresAt:a.expiresAt,configVersion:d.configVersion,attachmentHashes:m.attachmentHashes,documentIds:m.documentIds,teamAccountId:m.teamAccountId,recoveryId:m.recoveryId,trackingHash:m.trackingHash,code,count:messages.length});
  }
  await event(c,id,null,a.userId,"authorized","single_use_otp");return {authorized:true,count:messages.length};
 });
}
export async function syntheticHistory(s:VerifiedSession,applicationId:string){
 return tx(async c=>{
  const a=await actor(c,s);await contact(c,a,applicationId);
  const [rows]=await c.execute<RowDataPacket[]>("SELECT m.id,m.sender_address,m.recipient_mask,m.reason,m.state,m.created_at,m.completed_at,m.actor_id,a.display_name AS actor_name FROM v41_mail_outbox m LEFT JOIN admin_accounts a ON a.id=m.actor_id WHERE application_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT 100",[applicationId]);
  return rows.map(x=>({id:x.id,sender:x.sender_address,recipient:x.recipient_mask,reason:reasonLabels[x.reason as MailReason]??x.reason,state:x.state,createdAt:x.created_at,completedAt:x.completed_at,actor:x.actor_name}));
 });
}
export async function listSyntheticSenders(s:VerifiedSession){
 return tx(async c=>{
  const a=await actor(c,s);
  const [all]=await c.query<RowDataPacket[]>("SELECT id,address FROM v41_mail_senders WHERE enabled=1 AND verified_at IS NOT NULL ORDER BY address");
  const result=[];
  for(const r of all){
   const {grant}=await sender(c,a,String(r.id));
   if(grant.individual||canManageMail(a))result.push({id:String(r.id),address:String(r.address),individual:grant.individual,bulk:grant.bulk,attachments:grant.attachments});
  }
  return {senders:result,canManage:canManageMail(a)};
 });
}
export async function syntheticRecoveryQueue(s:VerifiedSession){
 return tx(async c=>{
  const a=await actor(c,s);
  if(!privileged(a)&&!a.roles.includes("scrutiny_officer"))throw Error("Access denied");
  const [r]=await c.execute<RowDataPacket[]>("SELECT r.id,r.application_id,r.requested_at,a.reference FROM v41_applicant_recovery_requests r JOIN applications a ON a.id=r.application_id WHERE r.state='pending' AND (?=1 OR EXISTS(SELECT 1 FROM institutional_authorities x WHERE x.application_id=r.application_id AND x.account_id=? AND x.active=1)) ORDER BY r.requested_at LIMIT 100",[privileged(a)?1:0,a.userId]);
  return r.map(x=>({id:x.id,applicationId:x.application_id,reference:x.reference,requestedAt:x.requested_at}));
 });
}


export async function retireSyntheticSender(s:VerifiedSession,id:string){
 return tx(async c=>{
  const a=await actor(c,s);if(!canManageMail(a))throw Error("Access denied");
  const cfg=await settings(c);assertId(id);
  if(id===cfg.default_sender_id)throw Error("Select another verified default sender first");
  await senderAddress(c,id);
  await c.execute("UPDATE v41_mail_senders SET enabled=0,revision=revision+1 WHERE id=?",[id]);
  await c.query("UPDATE v41_mail_settings SET revision=revision+1 WHERE id=1");
  await event(c,null,null,a.userId,"sender_retired","synthetic_identity_only");return {ok:true};
 });
}

export async function syntheticTeamHistory(s:VerifiedSession){
 return tx(async c=>{const a=await actor(c,s);if(!privileged(a))throw Error("Access denied");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id,sender_address,recipient_mask,state,created_at,completed_at FROM v41_mail_outbox WHERE reason='team' AND actor_id=? ORDER BY created_at DESC,id DESC LIMIT 100",[a.userId]);
 return rows.map(r=>({id:r.id,sender:r.sender_address,recipient:r.recipient_mask,state:r.state,createdAt:r.created_at,completedAt:r.completed_at}));});
}

// One permanent claim per message. No transition ever changes claimed/terminal
// back to queued. SMTP and current authority validation run with the row locked;
// the claim is committed separately before any transport is invoked.
type Payload={subject:string;body:string;roles?:Role[];actorExpiresAt?:number;configVersion?:number;attachmentHashes?:string[];documentIds?:string[];teamAccountId?:string;recoveryId?:string;trackingHash?:string;code?:string;count:number};
type Outcome="accepted"|"failed"|"uncertain"|"suppressed";
type Delivery=(m:MailMessage)=>Promise<void>;
async function claim(id:string,actorId?:string|null){
 return tx(async c=>{
  const [rows]=await c.execute<RowDataPacket[]>("SELECT id,actor_id,operation_id FROM v41_mail_outbox WHERE id=? AND state='queued' FOR UPDATE",[assertId(id)]);
  const r=rows[0];if(!r||(actorId!==undefined&&r.actor_id!==actorId))return false;
  const [updated]=await c.execute<ResultSetHeader>("UPDATE v41_mail_outbox SET state='claimed',claimed_at=UTC_TIMESTAMP(3) WHERE id=? AND state='queued'",[id]);
  if(updated.affectedRows!==1)throw Error("Claim conflict");
  await event(c,r.operation_id,id,r.actor_id,"claimed","single_attempt");
  return true;
 });
}
async function finish(c:PoolConnection,r:RowDataPacket,p:Payload|undefined,outcome:Outcome){
 if(r.reason==="recovery"&&p?.recoveryId){
  // Only confirmed SMTP acceptance permits rotation. Uncertain or failed
  // delivery preserves the previous hash; a fresh recovery request is needed.
  if(outcome==="accepted")await persistTrackingReset(c,String(r.application_id),String(r.actor_id),"Authorized V4.1 email recovery",p.code!);
  await c.execute("UPDATE v41_applicant_recovery_requests SET state=?,completed_at=UTC_TIMESTAMP(3) WHERE id=? AND application_id=? AND state='authorized'",[outcome==="accepted"?"completed":"failed",p.recoveryId,r.application_id]);
 }
 if(r.reason==="dispatch_otp"&&outcome!=="accepted"){
  await c.execute("UPDATE v41_mail_operations SET state='cancelled',otp_digest=NULL,encrypted_draft=X'' WHERE id=? AND state='awaiting_otp'",[r.operation_id]);
 }
 const [changed]=await c.execute<ResultSetHeader>("UPDATE v41_mail_outbox SET state=?,completed_at=UTC_TIMESTAMP(3),encrypted_payload=IF(?,encrypted_payload,NULL) WHERE id=? AND state='claimed'",[outcome,outcome==="accepted"&&r.reason==="dispatch_otp",r.id]);
 if(changed.affectedRows!==1)throw Error("Claim lost");
 const synthetic=mailWorkspaceMode()==="synthetic";
 await event(c,r.operation_id,r.id,r.actor_id,outcome==="accepted"&&synthetic?"synthetic_accepted":outcome,outcome==="accepted"?(synthetic?"no_network_dispatch":"smtp_accepted"):outcome==="uncertain"?"manual_review_no_retry":outcome==="failed"?"transport_rejected":"stale_or_denied");
}
async function authorizedMessage(c:PoolConnection,r:RowDataPacket,p:Payload):Promise<MailMessage>{
 const cfg=await settings(c);
 let to="",attachments:Attachment[]=[];
 if(r.reason==="acknowledgement"&&r.actor_id===null&&r.operation_id===null){
  const [apps]=await c.execute<RowDataPacket[]>("SELECT a.applicant_data,t.access_hash,p.privacy_accepted FROM applications a JOIN applicant_tracking t ON t.application_id=a.id JOIN application_acceptances p ON p.application_id=a.id WHERE a.id=? FOR UPDATE",[r.application_id]);
  const app=apps[0],d=typeof app?.applicant_data==="string"?JSON.parse(app.applicant_data):app?.applicant_data;
  to=validateRecipient(d?.email,mailWorkspaceMode());
  const code=/^Access code: ([A-Za-z0-9_-]+)$/m.exec(p.body)?.[1];
  if(!code||Number(app?.privacy_accepted)!==1||createHash("sha256").update(code).digest("hex")!==app.access_hash||r.sender_id!==cfg.default_sender_id||r.sender_address!==await senderAddress(c,String(r.sender_id)))throw Error("Acknowledgement stale");
 }else{
  // This is a persisted authorization from a verified MFA session, not an HTTP
  // session or user-provided role. Intersect its original roles with current DB roles.
  if(!r.actor_id||!Array.isArray(p.roles)||!Number.isFinite(p.actorExpiresAt)||p.actorExpiresAt!<=Date.now()||p.configVersion!==Number(cfg.revision))throw Error("Authorization stale");
  const a=await actor(c,{userId:String(r.actor_id),roles:p.roles,active:true,mfaVerified:true,expiresAt:p.actorExpiresAt!});
  const [ops]=await c.execute<RowDataPacket[]>("SELECT state,sender_id,reason,otp_expires_at>UTC_TIMESTAMP(3) AS unexpired,consumed_at>DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 15 MINUTE) AS fresh FROM v41_mail_operations WHERE id=? AND actor_id=? FOR UPDATE",[r.operation_id,a.userId]);
  const op=ops[0];if(!op)throw Error("Operation unavailable");
  if(r.reason==="dispatch_otp"){
   to=String(cfg.authorization_address);
   const {grant}=await sender(c,a,String(op.sender_id));
   if(!grant.individual||op.state!=="awaiting_otp"||Number(op.unexpired)!==1||r.sender_id!==cfg.default_sender_id||r.sender_address!==await senderAddress(c,String(r.sender_id)))throw Error("Challenge stale");
  }else{
   if(op.state!=="authorized"||Number(op.fresh)!==1||op.sender_id!==r.sender_id||op.reason!==r.reason||!manual(r.reason))throw Error("Operation stale");
   const info=r.reason==="team"?await teamContact(c,a,assertId(p.teamAccountId)):await contact(c,a,String(r.application_id));to=info.recipient;
   const {grant,address}=await sender(c,a,String(r.sender_id));
   if(r.reason!=="team"){if(r.reason!=="recovery")await context(c,String(r.application_id),r.reason);attachments=await messageAttachments(c,a,String(r.application_id),r.reason,p.documentIds);}
   requireDispatchAccess(a,grant,{reason:r.reason,count:p.count,attachments:attachments.length>0,assigned:true,recoveryGrant:!!p.recoveryId});
   if(address!==r.sender_address||JSON.stringify(p.attachmentHashes)!==JSON.stringify(attachments.map(x=>createHash("sha256").update(x.bytes).digest("hex"))))throw Error("Message changed");
   if(r.reason==="recovery"){
    const [rr]=await c.execute<RowDataPacket[]>("SELECT t.access_hash FROM v41_applicant_recovery_requests r JOIN applicant_tracking t ON t.application_id=r.application_id WHERE r.id=? AND r.application_id=? AND r.state='authorized' AND r.privacy_sha256=? FOR UPDATE",[p.recoveryId,r.application_id,process.env.SAMANJASYA_PRIVACY_SHA256??""]);
    if(rr.length!==1||rr[0].access_hash!==p.trackingHash||typeof p.code!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(p.code)||process.env.SAMANJASYA_COMMUNICATIONS_ENABLED==="true")throw Error("Recovery stale");
   }
  }
 }
 if(r.recipient_hash!==emailLookupHash(mailKeys().lookup,to))throw Error("Recipient changed");
 return {from:r.sender_address,to,subject:p.subject,body:p.body,attachments};
}
async function processClaim(id:string,deliver:Delivery):Promise<Outcome>{
 return tx(async c=>{
  const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM v41_mail_outbox WHERE id=? AND state='claimed' FOR UPDATE",[id]);
  if(!rows.length)throw Error("Claim unavailable");
  const r=rows[0];let p:Payload|undefined,message:MailMessage;
  try{p=openMail<Payload>(Buffer.from(r.encrypted_payload),id+":outbox");message=await authorizedMessage(c,r,p);}
  catch(e){if(e&&typeof e==="object"&&"sqlState" in e)throw e;await finish(c,r,p,"suppressed");return "suppressed";}
  let outcome:Outcome;
  try{await deliver(message);outcome="accepted";}
  catch(e){outcome=e instanceof DispatchTransportError?e.outcome:"uncertain";}
  // If DB commit or credential rotation fails after DATA, rollback leaves the
  // separately committed claim intact; stale recovery will mark it uncertain.
  await finish(c,r,p,outcome);return outcome;
 });
}
async function syntheticSink(m:MailMessage){
 await syntheticMessage({async command(){},async data(content){if(!content.includes("MIME-Version: 1.0"))throw Error("Invalid MIME");}},m,randomBytes(24).toString("hex"));
}
export async function acceptSyntheticOutbox(s:VerifiedSession,id:string,simulate?:"failed"|"uncertain"){
 if(mailWorkspaceMode()!=="synthetic")throw Error("Synthetic sink disabled");
 const a=await tx(c=>actor(c,s));
 if(!await claim(id,a.userId))throw Error("Message unavailable");
 const outcome=await processClaim(id,simulate?async()=>{throw new DispatchTransportError(simulate);}:syntheticSink);
 return {state:outcome==="accepted"?"synthetic_accepted":outcome};
}
export async function acceptSyntheticAcknowledgement(id:string){
 if(mailWorkspaceMode()!=="synthetic")throw Error("Synthetic sink disabled");
 if(!await claim(id,null))throw Error("Message unavailable");
 const outcome=await processClaim(id,syntheticSink);
 return {state:outcome==="accepted"?"synthetic_accepted":outcome};
}
// Expired claims are terminal, even if the prior process may have transmitted.
// No retry, no credential rotation, no retained plaintext in the audit trail.
export async function expireV41Claims(){
 return tx(async c=>{
  const [rows]=await c.query<RowDataPacket[]>("SELECT * FROM v41_mail_outbox WHERE state='claimed' AND claimed_at<DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 2 MINUTE) ORDER BY claimed_at LIMIT 25 FOR UPDATE");
  for(const r of rows){
   let p:Payload|undefined;try{p=openMail<Payload>(Buffer.from(r.encrypted_payload),r.id+":outbox");}catch{/* corrupt payload remains untrusted */}
   await finish(c,r,p,"uncertain");
  }
  return rows.length;
 });
}
// CLI worker only; no browser route calls this function. The maintenance lease
// is enforced by getPool and the CLI entrypoint. No fixture can reach SMTP.
export async function dispatchLiveV41Batch(){
 if(!liveDispatchEnabled())throw Error("Live worker disabled");
 const result={accepted:0,failed:0,uncertain:await expireV41Claims(),suppressed:0};
 const ids=await tx(async c=>{const [r]=await c.query<RowDataPacket[]>("SELECT id,sender_address FROM v41_mail_outbox WHERE state='queued' ORDER BY CASE WHEN reason='dispatch_otp' THEN 0 ELSE 1 END,created_at LIMIT 10");return r;});
 for(const row of ids){
  if(!liveDispatchEnabled())break;
  // Validate credential availability before consuming the one-time claim.
  let password:string;try{password=smtpPassword(row.sender_address);}catch{continue;}
  if(!await claim(String(row.id)))continue;
  const outcome=await processClaim(String(row.id),async m=>{await deliverTitanMessage(m,randomBytes(24).toString("hex"),password);});
  result[outcome]++;
 }
 return result;
}
