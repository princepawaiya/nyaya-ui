// Dedicated keys, authenticated per-row encrypted payloads. Never log decrypted contents.
import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
export function mailKeys(e:Record<string,string|undefined>=process.env){
 const values=[e.SAMANJASYA_V41_PAYLOAD_KEY,e.SAMANJASYA_V41_OTP_KEY,e.SAMANJASYA_V41_LOOKUP_KEY];
 const others=[e.SAMANJASYA_STORAGE_KEY,e.SAMANJASYA_INVITATION_KEY,e.SAMANJASYA_ADMIN_MFA_KEY,e.SAMANJASYA_DRAFT_KEY,e.SAMANJASYA_REFERENCE_SEQUENCE_KEY].filter(Boolean).map(x=>x!.toLowerCase());
 if(values.some(v=>!v||! /^[a-f0-9]{64}$/i.test(v)||/^([a-f0-9]{2})\1{31}$/i.test(v)||others.includes(v.toLowerCase()))||new Set(values.map(v=>v!.toLowerCase())).size!==3)throw Error("Dedicated communication keys unavailable");
 return {payload:Buffer.from(values[0]!,"hex"),otp:values[1]!,lookup:values[2]!};
}
export function sealMail(value:unknown,aad:string){
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",mailKeys().payload,iv);
 cipher.setAAD(Buffer.from("v41:"+aad));
 const data=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),data]);
}
export function openMail<T>(data:Buffer,aad:string):T{
 if(data.length<29||data.length>8*1024*1024)throw Error("Invalid encrypted payload");
 const d=createDecipheriv("aes-256-gcm",mailKeys().payload,data.subarray(0,12));
 d.setAAD(Buffer.from("v41:"+aad));d.setAuthTag(data.subarray(12,28));
 return JSON.parse(Buffer.concat([d.update(data.subarray(28)),d.final()]).toString("utf8")) as T;
}
