import { getPool } from "./mysql-pool";
import { verifyAdminPassword } from "./admin-password";
import { consumeAdminTotp } from "./admin-mfa-storage";
import { reserveAdminLoginAttempt } from "./admin-login-limits";
import { newSessionToken } from "./admin-session";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
interface Account extends RowDataPacket {id:string;password_hash:string;active:number;}
export async function authenticateAdmin(email:string,password:string,code:string){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;
 email=email.trim().toLowerCase();
 if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||Buffer.byteLength(password)>256||! /^\d{6}$/.test(code))return null;
 if(!await reserveAdminLoginAttempt(email))return null;
 const [rows]=await getPool().execute<Account[]>("SELECT id,password_hash,active FROM admin_accounts WHERE email=?",[email]);
 const account=rows[0];
 const dummy="scrypt-v1$"+"0".repeat(64)+"$"+"0".repeat(128);
 const valid=await verifyAdminPassword(password,account?.password_hash??dummy);
 if(!valid||!account||Number(account.active)!==1)return null;
 if(!await consumeAdminTotp(account.id,code))return null;
 const session=newSessionToken();
 const c=await getPool().getConnection();
 try{
  await c.beginTransaction();
  const [result]=await c.execute<ResultSetHeader>("INSERT INTO admin_sessions(token_hash,account_id,created_at,expires_at,mfa_verified_at) SELECT ?,id,UTC_TIMESTAMP(3),DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 30 MINUTE),UTC_TIMESTAMP(3) FROM admin_accounts WHERE id=? AND active=1 AND password_hash=?",[session.tokenHash,account.id,account.password_hash]);
  if(result.affectedRows!==1){await c.rollback();return null;}
  await c.execute("INSERT INTO admin_security_events(account_id,event_type) VALUES(?,'login_success')",[account.id]);
  await c.commit();
  return {token:session.token};
 }catch(error){await c.rollback();throw error;}finally{c.release();}
}
