import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {getPool} from "../../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
async function maintenanceOriginalPOST(req:NextRequest){
 const reply=(status:number)=>NextResponse.json({ok:status===201},{status,headers:{"Cache-Control":"no-store"}});
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin")))return reply(403);
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="scrutiny_officer"))return reply(403);
 const reader=req.body?.getReader();if(!reader)return reply(400);
 let size=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();return reply(413);}chunks.push(value);}}catch{return reply(400);}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{return reply(400);}
 if(!data||typeof data.reference!=="string"||!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(data.reference)||!["pending_verification","clarification_required","ready_for_eligibility_review"].includes(data.outcome)||typeof data.notes!=="string"||!data.notes.trim()||data.notes.length>2000)return reply(400);
 if(data.applicantMessage!==undefined&&(typeof data.applicantMessage!=="string"||data.applicantMessage.length>2000))return reply(400);
 const c=await getPool().getConnection();
 try{await c.beginTransaction();const [rows]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[data.reference]);if(!rows.length){await c.rollback();return reply(404);}
 if(!session.roles.includes("registrar")){const [assigned]=await c.execute<RowDataPacket[]>("SELECT account_id FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[rows[0].id,session.userId]);if(!assigned.length){await c.rollback();return reply(404);}}
 const [attempts]=await c.execute<RowDataPacket[]>("SELECT id FROM official_assessment_attempts WHERE application_id=? LIMIT 1",[rows[0].id]);if(attempts.length){await c.rollback();return reply(409);}
 const [final]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[rows[0].id]);if(final.length&&final[0].outcome!=="deferred"){await c.rollback();return reply(409);}
 await c.execute("INSERT INTO application_scrutiny(application_id,officer_id,outcome,notes) VALUES(?,?,?,?)",[rows[0].id,session.userId,data.outcome,data.notes.trim()]);
 if(data.applicantMessage?.trim())await c.execute("INSERT INTO applicant_observations(application_id,officer_id,message) VALUES(?,?,?)",[rows[0].id,session.userId,data.applicantMessage.trim()]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'preliminary_scrutiny_recorded')",[rows[0].id,session.userId]);await c.commit();return reply(201);
 }catch{await c.rollback();return reply(503);}finally{c.release();}
}


export const POST=maintenanceRoute(maintenanceOriginalPOST);
