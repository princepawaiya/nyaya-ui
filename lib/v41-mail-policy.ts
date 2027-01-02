// V4.1 communication policy. No database, browser or network side effects.
import {createHash,createHmac,randomInt,timingSafeEqual} from "node:crypto";
import type {VerifiedSession,Role} from "./admin-authorization";

export const reasonLabels={
 invitation:"Invitation to be an Arbitrator",
 deficiency:"Missing information or documents",
 correction:"Applicant profile correction",
 assessment_invitation:"Arbitration assessment invitation",
 assessment_completed:"Assessment completion",
 training_invitation:"Training programme invitation",
 training_completed:"Training completion",
 approved:"Application approval",
 rejected:"Application rejection",
 certificate:"Empanelment certificate",
 general:"Applicant update",
 team:"Internal team update",
 acknowledgement:"Application acknowledgement",
 recovery:"Access code recovery",
} as const;
export type MailReason=keyof typeof reasonLabels;
export type MailMode="off"|"synthetic"|"live";
export const mailDefaults={sender:"empanelment@samanjasya.com",authorization:"contact@samanjasya.com"} as const;
export const maxRecipients=25;
export const otpLifetimeMs=5*60*1000;
export const otpMaxAttempts=5;
export function mailMode(e:Record<string,string|undefined>=process.env):MailMode{
 const fixture=e.DB_HOST==="127.0.0.1"&&e.DB_PORT==="33078"&&e.DB_NAME==="sam_ci_invitation";
 if(fixture&&e.SAMANJASYA_V41_MAIL_MODE==="synthetic"&&(e.SAMANJASYA_INVITATION_ORIGIN==="https://synthetic.example.invalid"||(e.SAMANJASYA_PROTECTED_FIXTURE==="true"&&e.SAMANJASYA_INVITATION_ORIGIN==="https://127.0.0.1:3443")))return "synthetic";
 // Separate from the legacy synthetic flag. Live activation requires a later, explicit release gate.
 if(!fixture&&e.NODE_ENV==="production"&&e.SAMANJASYA_V41_MAIL_MODE==="live"&&e.SAMANJASYA_V41_MAIL_ACTIVATED==="true"&&
 e.SAMANJASYA_V4_PRODUCTION_MODE==="true"&&e.SAMANJASYA_INVITATION_ORIGIN==="https://samanjasya-odr-empanelment.samanjasya.com"&&
 !!e.DB_HOST&&!!e.DB_USER&&!!e.DB_PASSWORD&&!!e.DB_NAME&&e.DB_NAME===e.SAMANJASYA_V4_PRODUCTION_DB_NAME&&!/^sam_ci(?:_|$)/i.test(e.DB_NAME)&&
 e.SAMANJASYA_ADMIN_LOGIN_ENABLED==="true"&&e.SAMANJASYA_CLAMAV_ENABLED==="true"&&e.SAMANJASYA_COMMUNICATIONS_ENABLED!=="true"&&e.SAMANJASYA_SYNTHETIC_SMTP_ENABLED!=="true"&&e.SAMANJASYA_PROTECTED_FIXTURE!=="true")return "live";
 return "off";
}
// Explicit workspace and worker switches are independent of the existing production gates.
export function mailWorkspaceMode(e:Record<string,string|undefined>=process.env):MailMode{
 const mode=mailMode(e);
 if(mode==="synthetic"&&e.DB_USER==="sam_ci"&&e.DB_PASSWORD==="synthetic-only")return mode;
 if(mode==="live"&&e.SAMANJASYA_V41_MAIL_WORKSPACE_ENABLED==="true")return mode;
 return "off";
}
export function liveDispatchEnabled(e:Record<string,string|undefined>=process.env){
 return mailWorkspaceMode(e)==="live"&&e.SAMANJASYA_V41_DISPATCH_WORKER_ENABLED==="true"&&e.SAMANJASYA_V41_SMTP_PROBE_ONLY!=="true";
}
export function normalizeMailAddress(raw:unknown):string{
 if(typeof raw!=="string")throw Error("Invalid email address");
 const v=raw.trim().toLowerCase();
 if(v.length>254||! /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(v)||v.split("@")[0].startsWith(".")||v.split("@")[0].endsWith(".")||v.includes(".."))throw Error("Invalid email address");
 return v;
}
export function validateRecipient(raw:unknown,mode:MailMode){
 const v=normalizeMailAddress(raw);
 if(mode==="off"||(mode==="synthetic"&&!v.endsWith(".invalid"))||(mode==="live"&&v.endsWith(".invalid")))throw Error("Recipient not eligible");
 return v;
}
export function validateOfficialSender(raw:unknown,mode:MailMode){
 const v=validateRecipient(raw,mode);
 if(mode==="live"&&!v.endsWith("@samanjasya.com"))throw Error("Official domain required");
 return v;
}
export function requireMailSession(s:VerifiedSession|null){
 if(!s?.active||!s.mfaVerified||!s.userId||!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now())throw Error("Access denied");
 return s;
}
export function canManageMail(s:VerifiedSession|null){return requireMailSession(s).roles.includes("super_admin");}
export type MailGrant={senderId:string;individual:boolean;bulk:boolean;attachments:boolean};
const allowed:Partial<Record<Role,readonly MailReason[]>>={
 super_admin:["invitation","deficiency","correction","assessment_invitation","assessment_completed","training_invitation","training_completed","approved","rejected","certificate","general","team","recovery"],
 registrar:["invitation","deficiency","correction","assessment_invitation","assessment_completed","training_invitation","training_completed","approved","rejected","certificate","general","team","recovery"],
 scrutiny_officer:["deficiency","correction","general","recovery"],
 assessment_officer:["assessment_invitation","assessment_completed","training_invitation","training_completed"],
};
export function requireDispatchAccess(s:VerifiedSession|null,grant:MailGrant|undefined,scope:{reason:MailReason;count:number;attachments:boolean;assigned:boolean;recoveryGrant:boolean}){
 const session=requireMailSession(s);
 if(!Number.isInteger(scope.count)||scope.count<1||scope.count>maxRecipients||!grant||!grant.individual||(scope.count>1&&!grant.bulk)||(scope.attachments&&!grant.attachments))throw Error("Access denied");
 if(!session.roles.some(r=>allowed[r]?.includes(scope.reason)))throw Error("Access denied");
 const privileged=session.roles.some(r=>r==="super_admin"||r==="registrar");
 if(!privileged&&(!scope.assigned||(scope.reason==="recovery"&&!scope.recoveryGrant)))throw Error("Access denied");
 if(scope.reason==="recovery"&&scope.count!==1)throw Error("Individual recovery required");
 return session.userId;
}
export function subjectAndBody(subject:unknown,body:unknown){
 if(typeof subject!=="string"||!subject.trim()||Buffer.byteLength(subject,"utf8")>200||/[\r\n\u0000-\u001f\u007f]/.test(subject))throw Error("Invalid subject");
 if(typeof body!=="string"||!body.trim()||Buffer.byteLength(body,"utf8")>16000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body))throw Error("Invalid body");
 return {subject:subject.trim(),body:body.replace(/\r\n?/g,"\n")};
}
export type ApprovedMessage={recipient:string;applicationId:string|null;subject:string;body:string;attachmentHashes:string[];documentIds?:string[];teamAccountId?:string;recoveryId?:string;trackingHash?:string};
export function operationFingerprint(input:{actor:string;senderId:string;senderAddress:string;reason:MailReason;configVersion:number;messages:ApprovedMessage[]}){
 if(!input.messages.length||input.messages.length>maxRecipients||new Set(input.messages.map(m=>m.recipient+"\0"+m.applicationId)).size!==input.messages.length)throw Error("Invalid approved messages");
 // Explicit canonical field order. Every recipient, message and attachment is bound to the approval.
 const payload=[input.actor,input.senderId,input.senderAddress,input.reason,input.configVersion,input.messages.map(m=>[m.recipient,m.applicationId,m.subject,m.body,[...m.attachmentHashes],m.recoveryId??null,m.trackingHash??null,m.teamAccountId??null,m.documentIds??[]])];
 return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}
export function newDispatchOtp(){return String(randomInt(0,1000000)).padStart(6,"0");}
function otpKey(key:string){if(!/^[a-f0-9]{64}$/i.test(key)||/^([a-f0-9]{2})\1{31}$/i.test(key))throw Error("Independent mail OTP key required");return Buffer.from(key,"hex");}
export function otpDigest(key:string,operationId:string,fingerprint:string,otp:string){
 if(!/^[a-f0-9-]{36}$/i.test(operationId)||! /^[a-f0-9]{64}$/.test(fingerprint)||! /^\d{6}$/.test(otp))throw Error("Invalid authorization");
 return createHmac("sha256",otpKey(key)).update(JSON.stringify([operationId,fingerprint,otp])).digest("hex");
}
export function verifyDispatchOtp(input:{key:string;operationId:string;fingerprint:string;currentFingerprint:string;otp:string;storedDigest:string;expiresAt:number;attempts:number;consumed:boolean;now:number}){
 if(input.consumed||!Number.isFinite(input.expiresAt)||input.now>=input.expiresAt||!Number.isInteger(input.attempts)||input.attempts<0||input.attempts>=otpMaxAttempts||input.fingerprint!==input.currentFingerprint||! /^[a-f0-9]{64}$/.test(input.storedDigest))return false;
 try{return timingSafeEqual(Buffer.from(input.storedDigest,"hex"),Buffer.from(otpDigest(input.key,input.operationId,input.fingerprint,input.otp),"hex"));}catch{return false;}
}
export function emailLookupHash(key:string,email:unknown){return createHmac("sha256",otpKey(key)).update("lookup\0"+normalizeMailAddress(email)).digest("hex");}
