import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {validApplicationReference} from "../../../../lib/application-reference-lookup";
import {NextRequest,NextResponse} from "next/server";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {randomUUID,randomBytes} from "node:crypto";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {getPool} from "../../../../lib/mysql-pool";
import {hashAdminPassword} from "../../../../lib/admin-password";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const roles=["registrar","scrutiny_officer","assessment_officer","committee_member","audit_officer"];
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function maintenanceOriginalPOST(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);if(!s?.roles.includes("super_admin"))return reply({ok:false},403);
 try{
 const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));const action=b?.action;
 if(!["create","reset","disable","roles","assign","unassign","grant_recovery","revoke_recovery"].includes(action))return reply({ok:false},400);
 const email=typeof b.email==="string"?b.email.trim().toLowerCase():"",name=typeof b.name==="string"?b.name.trim():"";
 const selected: string[]=Array.isArray(b.roles)&&b.roles.every((r:unknown)=>typeof r==="string")?[...new Set<string>(b.roles)]:[];
 if((action==="create"||action==="roles")&&(!selected.length||selected.some(r=>typeof r!=="string"||!roles.includes(r))))return reply({ok:false},400);
 if(action==="create"&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!name||name.length>255))return reply({ok:false},400);
 const invitation=action==="create"||action==="reset"?randomBytes(32).toString("base64url"):null;
 const hash=invitation?await hashAdminPassword(invitation):null;
 const c=await getPool().getConnection();
 try{await c.beginTransaction();
 const [actor]=await c.execute<RowDataPacket[]>("SELECT a.id FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 AND r.role='super_admin' FOR UPDATE",[s.userId]);if(!actor.length)throw Error();
 let id=action==="create"?randomUUID():String(b.id??"");
 if(action==="create"){
 await c.execute("INSERT INTO admin_accounts(id,email,display_name,password_hash,active) VALUES(?,?,?,?,0)",[id,email,name,hash]);
 for(const role of selected)await c.execute("INSERT INTO admin_roles(account_id,role) VALUES(?,?)",[id,role]);
 }else{
 const [target]=await c.execute<RowDataPacket[]>("SELECT a.id,EXISTS(SELECT 1 FROM admin_roles r WHERE r.account_id=a.id AND r.role='super_admin') AS protected FROM admin_accounts a WHERE a.id=? FOR UPDATE",[id]);if(!target.length||Number(target[0].protected)===1||id===s.userId)throw Error();
 if(action==="grant_recovery"||action==="revoke_recovery"){if(action==="grant_recovery"){const [eligible]=await c.execute<RowDataPacket[]>("SELECT role FROM admin_roles WHERE account_id=? AND role IN (\x27scrutiny_officer\x27,\x27assessment_officer\x27,\x27committee_member\x27)",[id]);if(!eligible.length)throw Error();await c.execute("INSERT IGNORE INTO applicant_recovery_grants(account_id) VALUES(?)",[id]);}else await c.execute("DELETE FROM applicant_recovery_grants WHERE account_id=?",[id]);}else if(action==="reset"||action==="disable"){
 await c.execute("DELETE FROM applicant_recovery_grants WHERE account_id=?",[id]);await c.execute("UPDATE admin_accounts SET active=0,password_hash=? WHERE id=?",[hash??"disabled",id]);await c.execute("DELETE FROM admin_mfa_credentials WHERE account_id=?",[id]);await c.execute("UPDATE institutional_authorities SET active=0 WHERE account_id=?",[id]);await c.execute("UPDATE admin_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE account_id=? AND revoked_at IS NULL",[id]);
 }else if(action==="roles"){
 await c.execute("DELETE FROM applicant_recovery_grants WHERE account_id=?",[id]);await c.execute("DELETE FROM admin_roles WHERE account_id=?",[id]);for(const role of selected)await c.execute("INSERT INTO admin_roles(account_id,role) VALUES(?,?)",[id,role]);await c.execute("UPDATE institutional_authorities SET active=0 WHERE account_id=?",[id]);await c.execute("UPDATE admin_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE account_id=? AND revoked_at IS NULL",[id]);
 }else{
 const reference=typeof b.reference==="string"?b.reference.trim().toUpperCase():"",authority=typeof b.authority==="string"?b.authority.trim():"";
 if(!validApplicationReference(reference)||action==="assign"&&(!authority||authority.length>255))throw Error();

 const [direct]=await c.execute<RowDataPacket[]>(
  "SELECT id FROM applications WHERE reference=? FOR UPDATE",
  [reference]
 );

 const candidates=new Set<string>(
  direct.map(row=>String(row.id))
 );

 const [schema]=await c.execute<RowDataPacket[]>(
  "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_name_sequences','application_display_references','invitation_display_references','global_display_reference_registry')"
 );

 const count=Number(schema[0]?.n);

 if(count!==0&&count!==4)
  throw Error("Incomplete reference migration");

 if(count===4){

  const [aliases]=await c.execute<RowDataPacket[]>(
   "SELECT a.id FROM application_display_references d JOIN applications a ON a.id=d.application_id WHERE d.display_reference=? FOR UPDATE",
   [reference]
  );

  for(const row of aliases)
   candidates.add(String(row.id));

  const [linked]=await c.execute<RowDataPacket[]>(
   "SELECT a.id FROM invitation_display_references d JOIN invitation_handovers h ON h.draft_id=d.draft_id JOIN applications a ON a.id=h.application_id WHERE d.display_reference=? FOR UPDATE",
   [reference]
  );

  for(const row of linked)
   candidates.add(String(row.id));
 }

 if(candidates.size!==1)
  throw Error("Application reference unavailable or ambiguous");

 const apps=[{id:[...candidates][0]}];
 if(action==="assign")await c.execute("INSERT INTO institutional_authorities(application_id,account_id,authority_reference,active) VALUES(?,?,?,1) ON DUPLICATE KEY UPDATE authority_reference=VALUES(authority_reference),active=1",[apps[0].id,id,authority]);
 else await c.execute("UPDATE institutional_authorities SET active=0 WHERE application_id=? AND account_id=?",[apps[0].id,id]);
 }}
 await c.execute("INSERT INTO admin_security_events(account_id,event_type) VALUES(?,?)",[s.userId,"user_"+action+":"+id]);await c.commit();return reply({ok:true,invitation});
 }catch{await c.rollback();return reply({ok:false},422);}finally{c.release();}
 }catch{return reply({ok:false},400);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
