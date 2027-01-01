import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {getPool} from "../../../../lib/mysql-pool";
import {verifyAdminPassword,hashAdminPassword} from "../../../../lib/admin-password";
import {newTotpSecret,encodeTotpSecret,verifyTotp} from "../../../../lib/admin-totp";
import {encryptMfaSecret,decryptMfaSecret} from "../../../../lib/admin-mfa-storage";
import {reserveAdminLoginAttempt} from "../../../../lib/admin-login-limits";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function maintenanceOriginalPOST(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 try{const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 const email=typeof b.email==="string"?b.email.trim().toLowerCase():"";if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof b.invitation!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(b.invitation)||!["start","finish"].includes(b.action)||!await reserveAdminLoginAttempt(email))return reply({ok:false},401);
 const c=await getPool().getConnection();try{await c.beginTransaction();
 const [rows]=await c.execute<RowDataPacket[]>("SELECT id,password_hash,active FROM admin_accounts WHERE email=? FOR UPDATE",[email]);const a=rows[0];if(!a||Number(a.active)!==0||!await verifyAdminPassword(b.invitation,a.password_hash))throw Error();
 const [m]=await c.execute<RowDataPacket[]>("SELECT encrypted_secret,verified_at FROM admin_mfa_credentials WHERE account_id=? FOR UPDATE",[a.id]);
 if(m[0]?.verified_at)throw Error();
 if(b.action==="start"){const secret=newTotpSecret();try{await c.execute("INSERT INTO admin_mfa_credentials(account_id,encrypted_secret) VALUES(?,?) ON DUPLICATE KEY UPDATE encrypted_secret=VALUES(encrypted_secret)",[a.id,encryptMfaSecret(a.id,secret)]);await c.commit();return reply({ok:true,secret:encodeTotpSecret(secret)});}finally{secret.fill(0);}}
 if(!m.length||typeof b.password!=="string"||typeof b.code!=="string"||b.password===b.invitation)throw Error();const secret=decryptMfaSecret(a.id,m[0].encrypted_secret);let step:number|null;try{step=verifyTotp(secret,b.code,null);}finally{secret.fill(0);}if(step===null)throw Error();
 const hash=await hashAdminPassword(b.password);await c.execute("UPDATE admin_accounts SET password_hash=?,active=1 WHERE id=?",[hash,a.id]);await c.execute("UPDATE admin_mfa_credentials SET verified_at=UTC_TIMESTAMP(3),last_used_step=? WHERE account_id=?",[step,a.id]);await c.execute("INSERT INTO admin_security_events(account_id,event_type) VALUES(?,'invitation_enrolled')",[a.id]);await c.commit();return reply({ok:true});
 }catch{await c.rollback();return reply({ok:false},401);}finally{c.release();}
 }catch{return reply({ok:false},400);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
