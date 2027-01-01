import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";

import {choices,profileFields,parseSpecializations,type ProfileField,type InvitationProfile} from "./invitation-fields";
const fields=new Set<string>(profileFields);
const validDate=(x:string)=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x&&x<=new Date().toISOString().slice(0,10);
export function validateInvitationProfile(raw:unknown):InvitationProfile {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid profile");
 const result:InvitationProfile={};
 for(const [k,v] of Object.entries(raw)) {
  if(!fields.has(k)||typeof v!=="string"||v.length>(["address","postalAddress","experienceSummary","recommendationReasons","specialization"].includes(k)?2000:255)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))throw Error("Invalid profile field");
  if(v.trim())result[k as ProfileField]=v.trim();
 }
 if(!result.firstName||!result.lastName||!result.email||!result.phone)throw Error("Name, email and phone required");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)||result.email.length>254)throw Error("Invalid email");
 result.email=result.email.toLowerCase();
 for(const field of ["phone","alternatePhone"] as const)if(result[field]&&!/^\+?[0-9 ()-]{7,25}$/.test(result[field]!))throw Error("Invalid phone");
 if(result.pan){result.pan=result.pan.toUpperCase();if(!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(result.pan))throw Error("Invalid PAN");}
 for(const field of ["dob","barEnrollmentDate","recommendationDate"] as const)if(result[field]&&!validDate(result[field]!))throw Error("Invalid date");
 if(result.experienceYears&&(!/^\d{1,2}$/.test(result.experienceYears)||Number(result.experienceYears)>90))throw Error("Invalid experience");
 if(result.specialization){
  const values=parseSpecializations(result.specialization);
  if(!values.length||values.length>25||values.some(x=>x.length>120||/[\\u0000-\\u001f]/.test(x)))throw Error("Invalid specialization");
  result.specialization=values.join("; ");
 }
 for(const key of Object.keys(choices) as (keyof typeof choices)[]){
  if(key==="specialization")continue;
  if(result[key]&&!(choices[key] as readonly string[]).includes(result[key]!))throw Error("Invalid selection");
 }
 if(result.barStatus==="Not applicable"&&(result.barRegistration||result.barEnrollmentDate))throw Error("Inconsistent Bar enrolment");
 return result;
}
export type ExemptionEvidence={scope:"assessment";outcome:"recommended"|"authorized"|"refused";ruleReference:string;authorityReference:string;reasons:string};
export function validateExemption(raw:unknown):ExemptionEvidence {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid exemption");
 const r=raw as Record<string,unknown>;
 if(Object.keys(r).some(k=>!["scope","outcome","ruleReference","authorityReference","reasons"].includes(k))||r.scope!=="assessment"||!["recommended","authorized","refused"].includes(String(r.outcome)))throw Error("Invalid scope or outcome");
 const str=(k:string,max:number)=>{const x=r[k];if(typeof x!=="string"||!x.trim()||x.length>max||/[\u0000-\u001f]/.test(x.trim()))throw Error("Required exemption evidence");return x.trim();};
 return {scope:"assessment",outcome:r.outcome as ExemptionEvidence["outcome"],ruleReference:str("ruleReference",255),authorityReference:str("authorityReference",255),reasons:str("reasons",2000)};
}
export function invitationAccess(session:{active:boolean;mfaVerified:boolean;expiresAt:number;roles:readonly string[];userId:string}|null,action:"draft"|"exemption"="draft"){
 if(!session?.active||!session.mfaVerified||!session.userId||!Number.isFinite(session.expiresAt)||session.expiresAt<=Date.now()||!session.roles.some(r=>r==="registrar"||(action==="draft"&&r==="super_admin")))throw Error("Access denied");
 return session.userId;
}
export function invitationKey(value:string|undefined=process.env.SAMANJASYA_INVITATION_KEY){
 if(!value||!/^([a-f0-9]{64})$/i.test(value))throw Error("Invitation encryption not configured");
 return Buffer.from(value,"hex");
}
export function sealInvitation(value:unknown,context:string,key=invitationKey()){
 const iv=randomBytes(12), cipher=createCipheriv("aes-256-gcm",key,iv);
 cipher.setAAD(Buffer.from(context,"utf8"));
 const body=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),body]);
}
export function openInvitation(blob:Buffer,context:string,key=invitationKey()):unknown{
 if(blob.length<29)throw Error("Invalid encrypted record");
 const decipher=createDecipheriv("aes-256-gcm",key,blob.subarray(0,12));
 decipher.setAAD(Buffer.from(context,"utf8"));decipher.setAuthTag(blob.subarray(12,28));
 return JSON.parse(Buffer.concat([decipher.update(blob.subarray(28)),decipher.final()]).toString("utf8"));
}
