import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { getPool } from "./mysql-pool";
import { verifyTotp } from "./admin-totp";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
function key(){
 const value=process.env.SAMANJASYA_ADMIN_MFA_KEY??"";
 if(!/^[a-fA-F0-9]{64}$/.test(value))throw new Error("MFA key unavailable");
 return Buffer.from(value,"hex");
}
function aad(accountId:string){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId))throw new Error("Invalid account");
 return Buffer.from("samanjasya-admin-mfa-v1:"+accountId);
}
export function encryptMfaSecret(accountId:string,secret:Buffer){
 if(secret.length!==20)throw new Error("Invalid secret");
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);
 cipher.setAAD(aad(accountId));
 const data=Buffer.concat([cipher.update(secret),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),data]);
}
export function decryptMfaSecret(accountId:string,encoded:Buffer){
 if(encoded.length!==48)throw new Error("Invalid encrypted secret");
 const cipher=createDecipheriv("aes-256-gcm",key(),encoded.subarray(0,12));
 cipher.setAAD(aad(accountId));cipher.setAuthTag(encoded.subarray(12,28));
 return Buffer.concat([cipher.update(encoded.subarray(28)),cipher.final()]);
}
interface MfaRow extends RowDataPacket {encrypted_secret:Buffer;last_used_step:number|string|null;}
// Invoke only after password verification and rate limiting.
export async function consumeAdminTotp(accountId:string,code:string):Promise<boolean>{
 const [rows]=await getPool().execute<MfaRow[]>("SELECT m.encrypted_secret,m.last_used_step FROM admin_mfa_credentials m JOIN admin_accounts a ON a.id=m.account_id WHERE m.account_id=? AND m.verified_at IS NOT NULL AND a.active=1",[accountId]);
 if(rows.length!==1)return false;
 const row=rows[0],secret=decryptMfaSecret(accountId,row.encrypted_secret);
 try{
  const step=verifyTotp(secret,code,row.last_used_step===null?null:Number(row.last_used_step));
  if(step===null)return false;
  const [result]=await getPool().execute<ResultSetHeader>("UPDATE admin_mfa_credentials m JOIN admin_accounts a ON a.id=m.account_id SET m.last_used_step=? WHERE m.account_id=? AND m.verified_at IS NOT NULL AND a.active=1 AND m.encrypted_secret=? AND (m.last_used_step IS NULL OR m.last_used_step<?)",[step,accountId,row.encrypted_secret,step]);
  return result.affectedRows===1;
 }finally{secret.fill(0);}
}
