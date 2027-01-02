import {createHash,randomUUID,timingSafeEqual} from "node:crypto";
import {mailMode,validateRecipient,validateOfficialSender,emailLookupHash} from "./v41-mail-policy";
import {mailKeys,sealMail} from "./v41-mail-vault";
import type {MysqlConnection} from "./mysql-adapter";
// Narrow, shared guard for synthetic applicant features and acknowledgement.
// No production database or SMTP delivery can be reached by this code.
export function v41FixtureEnabled(){
 return mailMode()==="synthetic"&&process.env.DB_USER==="sam_ci"&&process.env.DB_PASSWORD==="synthetic-only";
}
type Rows=Array<Record<string,unknown>>;
const rows=async(c:MysqlConnection,sql:string,p:unknown[]=[])=>((await c.query(sql,p)) as [Rows,unknown])[0];
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
// Called within the successful application persistence transaction, never a
// separate post-commit HTTP call. Failure rolls back the isolated submission.
export async function queueSyntheticAcknowledgement(c:MysqlConnection,input:{id:string;reference:string;email:unknown;code:string;consent:boolean}){
 if(!v41FixtureEnabled())return;
 if(!input.consent)return;
 let email:string;try{email=validateRecipient(input.email,"synthetic");}catch{return;}
 if(!/^(?:[A-Za-z0-9_-]{43}|[A-Za-z0-9]{12})$/.test(input.code))throw Error("Invalid acknowledgement credential");
 const keys=mailKeys();
 const cfg=(await rows(c,"SELECT s.id,s.address FROM v41_mail_settings m JOIN v41_mail_senders s ON s.id=m.default_sender_id WHERE m.id=1 AND s.enabled=1 AND s.verified_at IS NOT NULL FOR UPDATE"))[0];
 if(!cfg)throw Error("Synthetic acknowledgement configuration missing");
 const from=validateOfficialSender(cfg.address,"synthetic"),hash=emailLookupHash(keys.lookup,email),id=randomUUID();
 await c.query("INSERT INTO v41_applicant_email_index(application_id,email_hash) VALUES(?,?)",[input.id,hash]);
 const payload=sealMail({subject:"Application received | Samanjasya ODR",body:"Your application was received.\nApplication reference: "+input.reference+"\nAccess code: "+input.code+"\nKeep these details private."},id+":outbox");
 await c.query("INSERT INTO v41_mail_outbox(id,application_id,sender_id,source_key,sender_address,recipient_hash,recipient_mask,reason,encrypted_payload,state) VALUES(?,?,?,?,?,?,?,'acknowledgement',?,'queued')",[id,input.id,cfg.id,"acknowledgement:"+input.id,from,hash,email[0]+"***@"+email.split("@")[1],payload]);
 await c.query("INSERT INTO v41_mail_events(message_id,event,reason_code) VALUES(?,'queued','synthetic_acknowledgement')",[id]);
}
// Caller must hold a transaction; no success is returned for unknown, ambiguous,
// unconsented, stale-email or invalid-code records.
export async function matchSyntheticApplicant(c:MysqlConnection,input:{email:unknown;code:unknown;consent:unknown;privacyHash:unknown}){
 if(!v41FixtureEnabled())throw Error("Applicant email tracking disabled");
 if(input.consent!==true||typeof input.privacyHash!=="string"||! /^[a-f0-9]{64}$/.test(input.privacyHash)||input.privacyHash!==process.env.SAMANJASYA_PRIVACY_SHA256||typeof input.code!=="string"||! /^(?:[A-Za-z0-9_-]{43}|[A-Za-z0-9]{12})$/.test(input.code))return null;
 let email:string;try{email=validateRecipient(input.email,"synthetic");}catch{return null;}
 const hash=emailLookupHash(mailKeys().lookup,email);
 const found=await rows(c,"SELECT a.id,a.reference,a.applicant_data,t.access_hash,p.privacy_accepted FROM applications a LEFT JOIN v41_applicant_email_index i ON a.id=i.application_id JOIN applicant_tracking t ON t.application_id=a.id JOIN application_acceptances p ON p.application_id=a.id WHERE (i.email_hash=? OR (i.application_id IS NULL AND LOWER(TRIM(JSON_UNQUOTE(JSON_EXTRACT(a.applicant_data,'$.email'))))=?)) LIMIT 100 FOR UPDATE",[hash,email]);
 const actual=Buffer.from(digest(input.code),"hex"),matches=found.filter(x=>{
  const stored=String(x.access_hash??"");if(!/^[a-f0-9]{64}$/.test(stored)||!timingSafeEqual(actual,Buffer.from(stored,"hex"))||Number(x.privacy_accepted)!==1)return false;
  try{const data=typeof x.applicant_data==="string"?JSON.parse(x.applicant_data):x.applicant_data;return validateRecipient(data?.email,"synthetic")===email;}catch{return false;}
 });
 if(found.length>=100||matches.length!==1)return null;
 const match=matches[0];
 await c.query("INSERT INTO v41_applicant_access_consents(application_id,purpose,privacy_sha256) VALUES(?,'status',?)",[match.id,input.privacyHash]);
 return {reference:String(match.reference)};
}
// Recovery intake is deliberately non-enumerating. A request alone cannot reset credentials.
export async function requestSyntheticRecovery(c:MysqlConnection,input:{email:unknown;consent:unknown;privacyHash:unknown}){
 if(!v41FixtureEnabled())throw Error("Applicant email recovery disabled");
 if(input.consent!==true||typeof input.privacyHash!=="string"||! /^[a-f0-9]{64}$/.test(input.privacyHash)||input.privacyHash!==process.env.SAMANJASYA_PRIVACY_SHA256)return;
 let email:string;try{email=validateRecipient(input.email,"synthetic");}catch{return;}
 const hash=emailLookupHash(mailKeys().lookup,email);
 const found=await rows(c,"SELECT a.id,a.applicant_data,p.privacy_accepted FROM applications a LEFT JOIN v41_applicant_email_index i ON a.id=i.application_id JOIN application_acceptances p ON p.application_id=a.id WHERE (i.email_hash=? OR (i.application_id IS NULL AND LOWER(TRIM(JSON_UNQUOTE(JSON_EXTRACT(a.applicant_data,'$.email'))))=?)) LIMIT 2 FOR UPDATE",[hash,email]);
 if(found.length!==1||Number(found[0].privacy_accepted)!==1)return;
 const a=found[0];
 try{const data=typeof a.applicant_data==="string"?JSON.parse(a.applicant_data):a.applicant_data;if(validateRecipient(data?.email,"synthetic")!==email)return;}catch{return;}
 const pending=await rows(c,"SELECT id FROM v41_applicant_recovery_requests WHERE application_id=? AND state IN ('pending','authorized') LIMIT 1 FOR UPDATE",[a.id]);
 if(pending.length)return;
 await c.query("INSERT INTO v41_applicant_recovery_requests(id,application_id,privacy_sha256) VALUES(?,?,?)",[randomUUID(),a.id,input.privacyHash]);
 await c.query("INSERT INTO v41_applicant_access_consents(application_id,purpose,privacy_sha256) VALUES(?,'recovery',?)",[a.id,input.privacyHash]);
}
