import { randomUUID } from "node:crypto";
import { getPool } from "./mysql-pool";
import { hashAdminPassword } from "./admin-password";
import { newTotpSecret,totpEnrollmentUri,verifyTotp } from "./admin-totp";
import { encryptMfaSecret } from "./admin-mfa-storage";
import type { RowDataPacket } from "mysql2";
// Server-side provisioning only; never expose as a public HTTP endpoint.
export function prepareAdminEnrollment(email:string){
 const secret=newTotpSecret();
 return {secret,uri:totpEnrollmentUri(email.trim().toLowerCase(),secret)};
}
export async function provisionInitialAdmin(email:string,name:string,password:string,secret:Buffer,code:string){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED==="true")throw new Error("Bootstrap disabled");
 email=email.trim().toLowerCase();name=name.trim();
 if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!name||name.length>255)throw new Error("Invalid administrator details");
 const step=verifyTotp(secret,code,null);
 if(step===null)throw new Error("Authenticator verification failed");
 const id=randomUUID(),passwordHash=await hashAdminPassword(password),encrypted=encryptMfaSecret(id,secret);
 const c=await getPool().getConnection();
 let locked=false;
 try{
  const [locks]=await c.query<RowDataPacket[]>("SELECT GET_LOCK('samanjasya_initial_admin',5) AS acquired");
  locked=Number(locks[0]?.acquired)===1;
  if(!locked)throw new Error("Provisioning lock unavailable");
  await c.beginTransaction();
  const [rows]=await c.query<RowDataPacket[]>("SELECT id FROM admin_accounts LIMIT 1");
  if(rows.length)throw new Error("Initial administrator already exists");
  await c.execute("INSERT INTO admin_accounts(id,email,display_name,password_hash,active) VALUES(?,?,?,?,1)",[id,email,name,passwordHash]);
  await c.execute("INSERT INTO admin_roles(account_id,role) VALUES(?,'super_admin')",[id]);
  await c.execute("INSERT INTO admin_mfa_credentials(account_id,encrypted_secret,verified_at,last_used_step) VALUES(?,?,UTC_TIMESTAMP(3),?)",[id,encrypted,step]);
  await c.execute("INSERT INTO admin_security_events(account_id,event_type) VALUES(?,'initial_admin_provisioned')",[id]);
  await c.commit();return {id};
 }catch(error){await c.rollback();throw error;}finally{try{if(locked)await c.query("SELECT RELEASE_LOCK('samanjasya_initial_admin')");}finally{c.release();secret.fill(0);}}
}
