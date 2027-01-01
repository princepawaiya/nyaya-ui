import {maintenanceRoute} from "../../../../../../lib/maintenance-route";
import {replacementSchema,replacementView} from "../../../../../../lib/effective-documents";
import {NextRequest,NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {adminCookieName,verifyAdminSession} from "../../../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../../../lib/mysql-admin-session";
import {getPool} from "../../../../../../lib/mysql-pool";
import {readDocument} from "../../../../../../lib/private-document-storage";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const deny=()=>NextResponse.json({ok:false},{status:404,headers});
async function maintenanceOriginalGET(req:NextRequest,{params}:{params:Promise<{reference:string;documentId:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_DOCUMENT_DOWNLOAD_ENABLED!=="true")return deny();
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 if(!session||!session.roles.some(r=>r==="registrar"||r==="super_admin"||r==="scrutiny_officer"))return deny();
 const {reference,documentId}=await params;
 if(!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(reference)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId))return deny();
 try{
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 let d:RowDataPacket|null|undefined;
 if(await replacementSchema(c)){
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);if(!apps[0]){await c.rollback();return deny();}
 d=await replacementView(c,String(apps[0].id),documentId,session,req.nextUrl.searchParams.get("historical")==="1");
 }else{
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id AS application_id,d.id,d.sha256,d.byte_count,d.media_type,d.review_status FROM applications a JOIN application_documents d ON d.application_id=a.id WHERE a.reference=? AND d.id=? AND (?=1 OR EXISTS(SELECT 1 FROM institutional_authorities x WHERE x.application_id=a.id AND x.account_id=? AND x.active=1)) FOR UPDATE",[reference,documentId,session.roles.some(r=>r==="registrar"||r==="super_admin")?1:0,session.userId]);
 d=rows[0];}

 // No manual verification or legacy unscanned status constitutes a clean scanner verdict.
 if(!d||d.review_status!=="scanned_clean"){await c.rollback();return deny();}
 const ext:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"};
 const suffix=ext[String(d.media_type)];if(!suffix){await c.rollback();return deny();}
 const bytes=await readDocument(String(d.application_id),String(d.id));
 if(bytes.length!==Number(d.byte_count)||createHash("sha256").update(bytes).digest("hex")!==d.sha256){await c.rollback();return deny();}
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[d.application_id,session.userId,d.version_kind==="historical"?"document_history_view":d.version_kind==="effective"?"accepted_replacement_view":"document_view"]);
 await c.commit();
 return new NextResponse(new Uint8Array(bytes),{headers:{...headers,"Content-Type":String(d.media_type),"Content-Disposition":'inline; filename="document-'+documentId+'.'+suffix+'"',"Content-Security-Policy":"default-src 'none'; sandbox; frame-ancestors 'self'","X-Frame-Options":"SAMEORIGIN"}});
 }catch(e){await c.rollback();throw e;}finally{c.release();}
 }catch{return deny();}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);
