import {createHash,randomBytes,scrypt,timingSafeEqual} from "node:crypto";
export const referenceValid=(s:string)=>/^SAM-[0-9]{4}-(?:[0-9A-F-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/.test(s);
export const codeValid=(s:string)=>/^(?:[A-Za-z0-9_-]{43}|[A-Za-z0-9]{12})$/.test(s);
export const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
export const same=(a:string,b:string)=>timingSafeEqual(Buffer.from(digest(a),"hex"),Buffer.from(digest(b),"hex"));
export const phone=(s:string)=>s.replace(/[ ()-]/g,"");
export const email=(s:string)=>s.trim().toLowerCase();
export const privateValid=(s:string)=>s.length>=14&&Buffer.byteLength(s,"utf8")<=128;
const derive=(secret:string,salt:Buffer)=>new Promise<Buffer>((resolve,reject)=>scrypt(secret,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024},(e,key)=>e?reject(e):resolve(key)));
export async function hashRecovery(secret:string){if(!privateValid(secret))throw Error("Use a private recovery phrase of at least 14 characters");const salt=randomBytes(32);return salt.toString("hex")+"$"+(await derive(secret,salt)).toString("hex");}
export async function verifyRecovery(secret:string,hash:string){if(!privateValid(secret))return false;const match=/^([a-f0-9]{64})\$([a-f0-9]{64})$/.exec(hash);if(!match)return false;return timingSafeEqual(await derive(secret,Buffer.from(match[1],"hex")),Buffer.from(match[2],"hex"));}
export function matchContact(data:Record<string,unknown>,b:Record<string,string>){const stored=(key:string)=>typeof data[key]==="string"?String(data[key]):"";return Number(!!b.email&&!!stored("email")&&same(email(b.email),email(stored("email"))))+Number(!!b.mobile&&!!stored("phone")&&same(phone(b.mobile),phone(stored("phone"))))+Number(!!b.dob&&!!stored("dob")&&same(b.dob,stored("dob")));}
