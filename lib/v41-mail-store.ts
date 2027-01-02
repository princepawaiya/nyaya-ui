import "server-only";
import {randomUUID} from "node:crypto";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import type {Role,VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {mailMode,requireMailSession,canManageMail,validateOfficialSender,validateRecipient,requireDispatchAccess,subjectAndBody,reasonLabels,operationFingerprint,newDispatchOtp,otpDigest,verifyDispatchOtp,emailLookupHash,otpMaxAttempts,maxRecipients,type MailGrant,type MailReason,type ApprovedMessage} from "./v41-mail-policy";
import {renderMailDraft} from "./v41-mail-templates";
import {mailKeys,sealMail,openMail} from "./v41-mail-vault";

// This increment is intentionally synthetic-only: not even the live mode can open this store.
export function v41StoreEnabled(){return mailMode()==="synthetic"&&process.env.DB_USER==="sam_ci"&&process.env.DB_PASSWORD==="synthetic-only"&&process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED==="true";}
const uuid=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const assertId=(id:unknown)=>{if(!uuid(id))throw Error("Invalid identifier");return id;};
const mask=(email:string)=>email[0]+"***@"+email.split("@")[1];
const manualReasons=["invitation","deficiency","correction","assessment_invitation","assessment_completed","training_invitation","training_completed","general"] as const;
export const v41ManualReasons=manualReasons;
const manual=(v:unknown):v is MailReason=>typeof v==="string"&&(manualReasons as readonly string[]).includes(v);
const privileged=(s:VerifiedSession)=>s.roles.some(r=>r==="super_admin"||r==="registrar");
async function tx<T>(f:(c:PoolConnection)=>Promise<T>){
 if(!v41StoreEnabled())throw Error("V4.1 synthetic store disabled");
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
 validateOfficialSender(r.authorization_address,"synthetic");return r;
}
async function event(c:PoolConnection,op:string|null,message:string|null,actorId:string|null,name:string,reason:string){
 await c.execute("INSERT INTO v41_mail_events(operation_id,message_id,actor_id,event,reason_code) VALUES(?,?,?,?,?)",[op,message,actorId,name,reason]);
}
async function sender(c:PoolConnection,s:VerifiedSession,id:string){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM v41_mail_senders WHERE id=? AND enabled=1 AND verified_at IS NOT NULL FOR UPDATE",[assertId(id)]);
 const row=rows[0];if(!row)throw Error("Sender unavailable");
 const address=validateOfficialSender(row.address,"synthetic");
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
 return {recipient:validateRecipient(data?.email,"synthetic"),name:String(data?.firstName??"Applicant")+" "+String(data?.lastName??""),reference:String(r.reference)};
}
// Verified addresses in this synthetic lab are forced to .invalid; no real mailbox is provisioned.
export async function configureSyntheticSender(s:VerifiedSession,input:{address:unknown;authorization:unknown;defaultSender:boolean}){
 return tx(async c=>{
  const a=await actor(c,s);if(!canManageMail(a))throw Error("Access denied");
  const address=validateOfficialSender(input.address,"synthetic"),authorization=validateOfficialSender(input.authorization,"synthetic");
  if(address===authorization||typeof input.defaultSender!=="boolean")throw Error("Invalid configuration");
  const [existing]=await c.query<RowDataPacket[]>("SELECT * FROM v41_mail_settings WHERE id=1 FOR UPDATE");
  const [same]=await c.execute<RowDataPacket[]>("SELECT id FROM v41_mail_senders WHERE address=? FOR UPDATE",[address]);
  const id=same[0]?.id??randomUUID();
  if(!same.length)await c.execute("INSERT INTO v41_mail_senders(id,address,credential_slot,enabled,verified_at) VALUES(?,?,?,1,UTC_TIMESTAMP(3))",[id,address,"fixture-"+id]);
  if(!existing.length){if(!input.defaultSender)throw Error("Select initial default sender");await c.execute("INSERT INTO v41_mail_settings(id,default_sender_id,authorization_address,authorization_verified_at) VALUES(1,?,?,UTC_TIMESTAMP(3))",[id,authorization]);}
  else await c.execute("UPDATE v41_mail_settings SET default_sender_id=?,authorization_address=?,authorization_verified_at=UTC_TIMESTAMP(3),revision=revision+1 WHERE id=1",[input.defaultSender?id:existing[0].default_sender_id,authorization]);
  await event(c,null,null,a.userId,"sender_configured","synthetic_identity_only");return {id,address};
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
  await event(c,null,null,a.userId,"sender_grant_updated","synthetic_permission");return {ok:true};
 });
}
export async function draftSyntheticUpdate(s:VerifiedSession,input:{senderId:string;applicationId:string;reason:unknown}){
 return tx(async c=>{
  const a=await actor(c,s);await settings(c);
  if(!manual(input.reason))throw Error("Unsupported reason");
  const {grant}=await sender(c,a,input.senderId);
  const info=await contact(c,a,input.applicationId);
  requireDispatchAccess(a,grant,{reason:input.reason,count:1,attachments:false,assigned:true,recoveryGrant:false});
  return {...renderMailDraft(input.reason,info.name.trim(),info.reference),recipient:mask(info.recipient)};
 });
}
type Draft={senderId:string;senderAddress:string;reason:MailReason;configVersion:number;messages:ApprovedMessage[]};
async function outbox(c:PoolConnection,op:string,app:string|null,actorId:string,senderId:string,from:string,to:string,reason:string,source:string,payload:object){
 const id=randomUUID();
 await c.execute("INSERT INTO v41_mail_outbox(id,operation_id,application_id,actor_id,sender_id,source_key,sender_address,recipient_hash,recipient_mask,reason,encrypted_payload,state) VALUES(?,?,?,?,?,?,?,?,?,?,?,'queued')",[id,op,app,actorId,senderId,source,from,emailLookupHash(mailKeys().lookup,to),mask(to),reason,sealMail(payload,id+":outbox")]);
 await event(c,op,id,actorId,"queued","synthetic_only");return id;
}
export async function requestSyntheticOtp(s:VerifiedSession,input:{senderId:string;reason:unknown;messages:{applicationId:string;subject:unknown;body:unknown}[]}){
 return tx(async c=>{
  const a=await actor(c,s),cfg=await settings(c);
  if(!manual(input.reason)||!Array.isArray(input.messages)||input.messages.length<1||input.messages.length>maxRecipients)throw Error("Invalid message operation");
  const {grant,address}=await sender(c,a,input.senderId);
  const [recent]=await c.execute<RowDataPacket[]>("SELECT COUNT(*) AS n FROM v41_mail_operations WHERE actor_id=? AND created_at>DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 10 MINUTE)",[a.userId]);
  if(Number(recent[0].n)>=5)throw Error("Authorization rate limit");
  const messages:ApprovedMessage[]=[];
  for(const m of [...input.messages].sort((x,y)=>String(x.applicationId).localeCompare(String(y.applicationId)))){
   const {recipient}=await contact(c,a,m.applicationId);
   const fields=subjectAndBody(m.subject,m.body);
   if(/\[(?:Details|Approved[^\]]*|Institutional update|Assessment schedule[^\]]*|Schedule[^\]]*)\]/.test(fields.body))throw Error("Complete the draft");
   messages.push({applicationId:m.applicationId,recipient,...fields,attachmentHashes:[]});
  }
  requireDispatchAccess(a,grant,{reason:input.reason,count:messages.length,attachments:false,assigned:true,recoveryGrant:false});
  const d:Draft={senderId:input.senderId,senderAddress:address,reason:input.reason,configVersion:Number(cfg.revision),messages};
  const fp=operationFingerprint({...d,actor:a.userId}),id=randomUUID(),otp=newDispatchOtp();
  await c.execute("INSERT INTO v41_mail_operations(id,actor_id,sender_id,reason,fingerprint,otp_digest,otp_expires_at,encrypted_draft) VALUES(?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE),?)",[id,a.userId,d.senderId,d.reason,fp,otpDigest(mailKeys().otp,id,fp,otp),sealMail(d,id+":draft")]);
  await outbox(c,id,null,a.userId,String(cfg.default_sender_id),String((await senderAddress(c,String(cfg.default_sender_id)))),String(cfg.authorization_address),"dispatch_otp","otp:"+id,{subject:"Synthetic dispatch authorization",body:"Authorization code: "+otp+"\nOperation "+id+"\nExpires in five minutes."});
  return {id,expiresIn:300,recipients:messages.length};
 });
}
async function senderAddress(c:PoolConnection,id:string){
 const [r]=await c.execute<RowDataPacket[]>("SELECT address FROM v41_mail_senders WHERE id=? AND enabled=1 AND verified_at IS NOT NULL FOR UPDATE",[id]);
 return validateOfficialSender(r[0]?.address,"synthetic");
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
   const info=await contact(c,a,m.applicationId!);messages.push({...m,recipient:info.recipient});
  }
  requireDispatchAccess(a,grant,{reason:d.reason,count:messages.length,attachments:false,assigned:true,recoveryGrant:false});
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
  for(const [i,m] of messages.entries())await outbox(c,id,m.applicationId,a.userId,d.senderId,address,m.recipient,d.reason,"message:"+id+":"+i,{subject:m.subject,body:m.body,configVersion:d.configVersion});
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
// The isolated acceptance runner is the only consumer. No SMTP/network call, no HTTP
// entrypoint, no live transport. "accepted" here means accepted by the synthetic sink.
export async function acceptSyntheticOutbox(s:VerifiedSession,id:string){
 return tx(async c=>{
  const a=await actor(c,s),cfg=await settings(c);
  const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM v41_mail_outbox WHERE id=? AND actor_id=? FOR UPDATE",[assertId(id),a.userId]);
  const r=rows[0];if(!r||r.state!=="queued")throw Error("Message unavailable");
  const [ops]=await c.execute<RowDataPacket[]>("SELECT state,otp_expires_at>UTC_TIMESTAMP(3) AS unexpired FROM v41_mail_operations WHERE id=? AND actor_id=? FOR UPDATE",[r.operation_id,a.userId]);
  const op=ops[0];
  let ok=false;
  try{
   if(r.reason==="dispatch_otp"){
    ok=op?.state==="awaiting_otp"&&Number(op.unexpired)===1&&r.sender_id===cfg.default_sender_id&&r.sender_address===await senderAddress(c,String(r.sender_id))&&r.recipient_hash===emailLookupHash(mailKeys().lookup,cfg.authorization_address);
   }else if(op?.state==="authorized"&&manual(r.reason)){
    const p=openMail<{configVersion:number}>(Buffer.from(r.encrypted_payload),id+":outbox");
    const info=await contact(c,a,String(r.application_id));
    const {grant,address}=await sender(c,a,String(r.sender_id));
    requireDispatchAccess(a,grant,{reason:r.reason,count:1,attachments:false,assigned:true,recoveryGrant:false});
    ok=p.configVersion===Number(cfg.revision)&&address===r.sender_address&&r.recipient_hash===emailLookupHash(mailKeys().lookup,info.recipient);
   }
  }catch{ok=false;}
  await c.execute("UPDATE v41_mail_outbox SET state=?,completed_at=UTC_TIMESTAMP(3),encrypted_payload=IF(?,encrypted_payload,NULL) WHERE id=?",[ok?"accepted":"suppressed",ok&&r.reason==="dispatch_otp",id]);
  await event(c,String(r.operation_id),id,a.userId,ok?"synthetic_accepted":"suppressed",ok?"no_network_dispatch":"stale_or_denied");
  return {state:ok?"synthetic_accepted":"suppressed"};
 });
}
export async function listSyntheticSenders(s:VerifiedSession){
 return tx(async c=>{
  const a=await actor(c,s);
  const [all]=await c.query<RowDataPacket[]>("SELECT id,address FROM v41_mail_senders WHERE enabled=1 AND verified_at IS NOT NULL ORDER BY address");
  const result=[];
  for(const r of all){
   const {grant}=await sender(c,a,String(r.id));
   if(grant.individual||canManageMail(a))result.push({id:String(r.id),address:String(r.address),individual:grant.individual,bulk:grant.bulk});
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
