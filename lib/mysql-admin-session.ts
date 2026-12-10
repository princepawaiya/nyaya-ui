import { getPool } from "./mysql-pool";
import type { SessionStore } from "./admin-session";
import type { Role } from "./admin-authorization";
import type { RowDataPacket } from "mysql2";
interface SessionRow extends RowDataPacket {
 userId:string; accountActive:number; revoked:number; expiresAt:number|string; mfaVerifiedAt:number|string; role:Role|null;
}
export const mysqlAdminSessionStore:SessionStore={
 async findByHash(hash){
  const [rows]=await getPool().execute<SessionRow[]>(`SELECT a.id AS userId,a.active AS accountActive,
   (s.revoked_at IS NOT NULL) AS revoked,
   TIMESTAMPDIFF(MICROSECOND,'1970-01-01 00:00:00',s.expires_at)/1000 AS expiresAt,
   TIMESTAMPDIFF(MICROSECOND,'1970-01-01 00:00:00',s.mfa_verified_at)/1000 AS mfaVerifiedAt,
   r.role FROM admin_sessions s JOIN admin_accounts a ON a.id=s.account_id
   LEFT JOIN admin_roles r ON r.account_id=a.id WHERE s.token_hash=?`,[hash]);
  if(!rows.length)return null;
  const row=rows[0];
  return {userId:row.userId,accountActive:Number(row.accountActive)===1,revoked:Number(row.revoked)===1,expiresAt:Number(row.expiresAt),mfaVerifiedAt:Number(row.mfaVerifiedAt),roles:rows.flatMap(r=>r.role?[r.role]:[])};
 },
 async revokeByHash(hash){
  await getPool().execute("UPDATE admin_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE token_hash=? AND revoked_at IS NULL",[hash]);
 }
};
