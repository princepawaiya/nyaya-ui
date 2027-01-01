import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {NextRequest,NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {newAccessCode} from "../../../../lib/application-credentials";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {getPool} from "../../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function maintenanceOriginalPOST(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED!=="true"||req.headers.get("origin")!=="https://samanjasya-odr-empanelment.samanjasya.com"||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);if(!session)return reply({ok:false},403);
 try{const reader=req.body?.getReader();if(!reader)return reply({ok:false},400);let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(typeof b.reference!=="string"||!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(b.reference)||b.identityVerified!==true||typeof b.reason!=="string"||!b.reason.trim()||b.reason.length>500)return reply({ok:false},400);
 const c=await getPool().getConnection();try{await c.beginTransaction();
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[b.reference.toUpperCase()]);if(!apps.length){await c.rollback();return reply({ok:false},404);}
 const [roles]=await c.execute<RowDataPacket[]>("SELECT r.role FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 FOR UPDATE",[session.userId]);
 const privileged=roles.some(r=>["super_admin","registrar"].includes(r.role));
 if(!privileged){const [allowed]=await c.execute<RowDataPacket[]>("SELECT g.account_id FROM applicant_recovery_grants g JOIN institutional_authorities x ON x.account_id=g.account_id WHERE g.account_id=? AND x.application_id=? AND x.active=1 FOR UPDATE",[session.userId,apps[0].id]);if(!allowed.length||!roles.some(r=>["scrutiny_officer","assessment_officer","committee_member"].includes(r.role))){await c.rollback();return reply({ok:false},403);}}
 const code=newAccessCode();const hash=createHash("sha256").update(code).digest("hex");
 await c.execute("INSERT INTO applicant_tracking(application_id,access_hash) VALUES(?,?) ON DUPLICATE KEY UPDATE access_hash=VALUES(access_hash)",[apps[0].id,hash]);
 await c.execute("DELETE FROM applicant_recovery_factors WHERE application_id=?",[apps[0].id]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'applicant_tracking_reset')",[apps[0].id,session.userId]);
 await c.execute("INSERT INTO applicant_access_resets(application_id,officer_id,reason) VALUES(?,?,?)",[apps[0].id,session.userId,b.reason.trim()]);
 await c.commit();return reply({ok:true,code});
 }catch{await c.rollback();return reply({ok:false},503);}finally{c.release();}
 }catch{return reply({ok:false},400);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
