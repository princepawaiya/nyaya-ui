import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {getPool} from "../../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const deny=()=>NextResponse.json({ok:false},{status:404,headers:{"Cache-Control":"no-store"}});
async function maintenanceOriginalPOST(req:Request){
 if(process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED!=="true"||process.env.SAMANJASYA_PROGRESS_UPDATES_ENABLED!=="true"||process.env.SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin")))return deny();
 try{const n=Number(req.headers.get("content-length"));if(!Number.isSafeInteger(n)||n<1||n>2048)return deny();const raw=await req.text();if(raw.length>2048)return deny();const b=JSON.parse(raw);if(typeof b.reference!=="string"||typeof b.code!=="string"||!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(b.reference)||!/^(?:[A-Za-z0-9_-]{43}|[A-Za-z0-9]{12})$/.test(b.code))return deny();
 const c=await getPool().getConnection();try{await c.beginTransaction();const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,c.pdf FROM applications a JOIN applicant_tracking t ON t.application_id=a.id JOIN institutional_certificates c ON c.application_id=a.id JOIN institutional_decisions d ON d.id=c.decision_id AND d.application_id=a.id WHERE a.reference=? AND t.access_hash=? AND c.revoked_at IS NULL AND d.outcome='approved' AND UTC_DATE() BETWEEN d.starts_on AND d.ends_on FOR UPDATE",[b.reference.toUpperCase(),createHash("sha256").update(b.code).digest("hex")]);if(!rows.length){await c.rollback();return deny();}
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,'applicant','applicant_certificate_download')",[rows[0].id]);await c.commit();return new NextResponse(new Uint8Array(rows[0].pdf),{headers:{"Cache-Control":"private, no-store","Content-Type":"application/pdf","Content-Disposition":"attachment; filename=empanelment-certificate.pdf","X-Content-Type-Options":"nosniff"}});
 }catch{await c.rollback();return deny();}finally{c.release();}
 }catch{return deny();}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
