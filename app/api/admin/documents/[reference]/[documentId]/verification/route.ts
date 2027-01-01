import {maintenanceRoute} from "../../../../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "@/lib/invitation-isolation";
import {assertNativeDocumentCurrent} from "@/lib/effective-documents";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {getPool} from "@/lib/mysql-pool";
import {verificationNotes} from "@/lib/document-verification-policy";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const reply=(status:number)=>NextResponse.json({ok:status===201},{status,headers:{"Cache-Control":"no-store"}});
async function maintenanceOriginalPOST(req:NextRequest,{params}:{params:Promise<{reference:string;documentId:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_DOCUMENT_DOWNLOAD_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin")))return reply(403);
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="scrutiny_officer"))return reply(403);
 const {reference,documentId}=await params;
 if(!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(reference)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)||!req.headers.get("content-type")?.startsWith("application/json"))return reply(400);
 try{
 const reader=req.body?.getReader();if(!reader)return reply(400);
 const chunks:Uint8Array[]=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();return reply(413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 let notes:string;try{notes=verificationNotes(b?.outcome,b?.observation??"",b?.notes??"");}catch{return reply(400);}
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);
 const app=apps[0];if(!app){await c.rollback();return reply(404);}
 if(!session.roles.includes("registrar")){const [a]=await c.execute<RowDataPacket[]>("SELECT account_id FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[app.id,session.userId]);if(!a.length){await c.rollback();return reply(404);}}
 try{await assertNativeDocumentCurrent(c,String(app.id),documentId);}catch{await c.rollback();return reply(409);}
 const [d]=await c.execute<RowDataPacket[]>("SELECT id FROM application_documents WHERE id=? AND application_id=? AND review_status='scanned_clean' FOR UPDATE",[documentId,app.id]);if(!d.length){await c.rollback();return reply(404);}
 const [attempts]=await c.execute<RowDataPacket[]>("SELECT id FROM official_assessment_attempts WHERE application_id=? LIMIT 1",[app.id]);if(attempts.length){await c.rollback();return reply(409);}
 const [final]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);if(final.length&&final[0].outcome!=="deferred"){await c.rollback();return reply(409);}
 await c.execute("INSERT INTO document_verifications(document_id,officer_id,outcome,notes) VALUES(?,?,?,?)",[documentId,session.userId,b.outcome,notes]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'document_verification_recorded')",[app.id,session.userId]);await c.commit();return reply(201);
 }catch(e){await c.rollback();throw e;}finally{c.release();}
 }catch{return reply(503);}
}


export const POST=maintenanceRoute(maintenanceOriginalPOST);
