import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
const N=32768,r=8,p=3;
function derive(password:string,salt:Buffer):Promise<Buffer>{
 return new Promise((resolve,reject)=>scrypt(password,salt,64,{N,r,p,maxmem:64*1024*1024},(error,key)=>error?reject(error):resolve(key)));
}
export async function hashAdminPassword(password:string):Promise<string>{
 if(typeof password!=="string"||password.length<14||Buffer.byteLength(password,"utf8")>256) throw new Error("Password must be at least 14 characters and at most 256 UTF-8 bytes.");
 const salt=randomBytes(32);
 const key=await derive(password,salt);
 return ["scrypt-v1",salt.toString("hex"),key.toString("hex")].join("$");
}
export async function verifyAdminPassword(password:string,encoded:string):Promise<boolean>{
 if(typeof password!=="string"||Buffer.byteLength(password,"utf8")>256||typeof encoded!=="string") return false;
 const match=/^scrypt-v1\$([a-f0-9]{64})\$([a-f0-9]{128})$/.exec(encoded);
 if(!match)return false;
 const actual=await derive(password,Buffer.from(match[1],"hex"));
 return timingSafeEqual(actual,Buffer.from(match[2],"hex"));
}
