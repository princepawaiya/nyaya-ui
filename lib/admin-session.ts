import { randomBytes, createHash } from "node:crypto";
import type { Role, VerifiedSession } from "./admin-authorization";

const roles = new Set<Role>(["super_admin","registrar","scrutiny_officer","assessment_officer","committee_member","audit_officer"]);
export const adminCookieName = "__Host-samanjasya-admin";
export const adminCookieOptions = {httpOnly:true,secure:true,sameSite:"strict" as const,path:"/",maxAge:1800};
const digest = (token:string)=>createHash("sha256").update(token).digest("hex");
export interface SessionStore {
 findByHash(hash:string):Promise<{
 userId:string; roles:Role[]; accountActive:boolean; revoked:boolean;
 expiresAt:number; mfaVerifiedAt:number;
 }|null>;
 revokeByHash(hash:string):Promise<void>;
}
// Call only after successful primary authentication and MFA verification.
// Persist only tokenHash; return token exclusively through the secure session cookie.
export function newSessionToken(){
 const token=randomBytes(32).toString("base64url");
 return {token,tokenHash:digest(token),expiresAt:Date.now()+1800000};
}
export async function verifyAdminSession(store:SessionStore,token:string|undefined):Promise<VerifiedSession|null>{
 if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
 const record=await store.findByHash(digest(token));
 const now=Date.now();
 if(!record||!record.accountActive||record.revoked||!record.userId||!Number.isFinite(record.expiresAt)||record.expiresAt<=now||!Number.isFinite(record.mfaVerifiedAt)||record.mfaVerifiedAt<=0||record.mfaVerifiedAt>now||now-record.mfaVerifiedAt>1800000||!record.roles.length||record.roles.some(r=>!roles.has(r))) return null;
 return {userId:record.userId,roles:record.roles,active:true,expiresAt:record.expiresAt,mfaVerified:true};
}
export async function revokeAdminSession(store:SessionStore,token:string|undefined){
 if(token&&/^[A-Za-z0-9_-]{43}$/.test(token)) await store.revokeByHash(digest(token));
}
