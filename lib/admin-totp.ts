import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret():Buffer{return randomBytes(20);}
export function encodeTotpSecret(secret:Buffer):string{
 let bits=0,value=0,out="";
 for(const byte of secret){
  value=(value<<8)|byte;bits+=8;
  while(bits>=5){bits-=5;out+=alphabet[(value>>>bits)&31];}
 }
 if(bits)out+=alphabet[(value<<(5-bits))&31];
 return out;
}
export function totpEnrollmentUri(email:string,secret:Buffer):string{
 const issuer="Samanjasya ODR";
 const query=new URLSearchParams({secret:encodeTotpSecret(secret),issuer,algorithm:"SHA1",digits:"6",period:"30"});
 return "otpauth://totp/"+encodeURIComponent(issuer+":"+email)+"?"+query.toString();
}
export function totpAtStep(secret:Buffer,step:number):string{
 if(secret.length<20||!Number.isSafeInteger(step)||step<0)throw new Error("Invalid TOTP parameters");
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
 const digest=createHmac("sha1",secret).update(counter).digest();
 const offset=digest[digest.length-1]&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,"0");
}
// The caller must atomically advance last_used_step in the database before issuing a session.
export function verifyTotp(secret:Buffer,code:string,lastUsedStep:number|null,now=Date.now()):number|null{
 if(!/^[0-9]{6}$/.test(code)||!Number.isFinite(now)||now<0)return null;
 const current=Math.floor(now/30000);
 for(const step of [current,current-1,current+1]){
  if(step<0||(lastUsedStep!==null&&step<=lastUsedStep))continue;
  if(timingSafeEqual(Buffer.from(code),Buffer.from(totpAtStep(secret,step))))return step;
 }
 return null;
}
