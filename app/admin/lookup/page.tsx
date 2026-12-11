import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../lib/mysql-admin-session";
import {getPool} from "../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export default async function Lookup({searchParams}:{searchParams:Promise<{reference?:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const session=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!session)redirect("/admin/login");
 const allowed=session.roles.some(r=>["scrutiny_officer","assessment_officer","audit_officer"].includes(r));
 if(!allowed) return <main className="p-8">Access restricted. <a href="/admin">Return to dashboard</a></main>;
 const params=await searchParams;
 const reference=typeof params.reference==="string"?params.reference.trim().toUpperCase().slice(0,64):"";
 let record:RowDataPacket|undefined,failed=false;
 if(/^SAM-[0-9]{4}-[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(reference)){
  try{
   const c=await getPool().getConnection();
   try{
    await c.beginTransaction();
    const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,a.reference,a.status FROM applications a JOIN institutional_authorities x ON x.application_id=a.id AND x.account_id=? AND x.active=1 WHERE a.reference=?",[session.userId,reference]);
    record=rows[0];
    if(record)await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'assigned_reference_lookup')",[record.id,session.userId]);
    await c.commit();
   }catch(e){await c.rollback();throw e;}finally{c.release();}
  }catch{record=undefined;failed=true;}
 }
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-8"><a href="/admin" className="underline">Return to dashboard</a><h1 className="text-2xl font-bold my-5">Assigned application lookup</h1><form className="flex flex-wrap gap-3"><label>Application reference <input name="reference" defaultValue={reference} required maxLength={64} className="border rounded p-3 bg-white"/></label><button className="bg-[#102b40] text-white px-5 rounded">Search</button></form>{failed?<p role="alert" className="mt-5">Lookup unavailable.</p>:record?<section className="bg-white border rounded-xl p-5 mt-5"><h2 className="font-bold">{String(record.reference)}</h2><p>Application status: {String(record.status)}</p><p className="mt-3 text-sm">This lookup confirms the assigned application reference only. Detailed records and recording actions require separately authorized workflow access.</p></section>:reference?<p className="mt-5">Application unavailable or outside your authorized scope.</p>:null}</main>;
}
