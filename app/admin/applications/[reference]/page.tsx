import ScrutinyForm from "./scrutiny-form";
import {cookies} from "next/headers";
import {redirect,notFound} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "../../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../../lib/mysql-admin-session";
import {getPool} from "../../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export default async function Detail({params}:{params:Promise<{reference:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const session=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!session)redirect("/admin/login");
 if(!session.roles.includes("registrar"))return <main className="p-8">Access restricted.</main>;
 const {reference}=await params;
 if(!/^SAM-[0-9]{4}-[0-9a-f-]{36}$/i.test(reference))notFound();
 const c=await getPool().getConnection();
 let app:RowDataPacket|undefined,consent:RowDataPacket|undefined,docs:RowDataPacket[]=[],history:RowDataPacket[]=[];
 try{
  await c.beginTransaction();
  const [rows]=await c.execute<RowDataPacket[]>("SELECT id,reference,status,applicant_data FROM applications WHERE reference=?",[reference]);
  app=rows[0];
  if(app){
   const [acceptances]=await c.execute<RowDataPacket[]>("SELECT accepted_at,applicant_name,declaration_date,rules_version,rules_sha256,privacy_version,privacy_sha256,acceptance_text FROM application_acceptances WHERE application_id=?",[app.id]);consent=acceptances[0];
   [docs]=await c.execute<RowDataPacket[]>("SELECT category,media_type,byte_count,review_status FROM application_documents WHERE application_id=? ORDER BY category",[app.id]);
   [history]=await c.execute<RowDataPacket[]>("SELECT outcome,notes,recorded_at,officer_id FROM application_scrutiny WHERE application_id=? ORDER BY id DESC LIMIT 100",[app.id]);
   await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'registrar_record_view')",[app.id,session.userId]);
  }
  await c.commit();
 }catch{await c.rollback();return <main className="p-8">Application record unavailable. <a href="/admin/applications">Return to register</a></main>;}finally{c.release();}
 if(!app)notFound();
 const parse=(v:unknown):Record<string,unknown>=>{try{const x=typeof v==="string"?JSON.parse(v):v;return x&&typeof x==="object"&&!Array.isArray(x)?x:{};}catch{return {};}};
 const render=(v:unknown)=>Array.isArray(v)?v.map(String).join(", "):String(v??"");
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-6 md:p-10"><a className="underline" href="/admin/applications">Return to register</a><h1 className="text-2xl font-bold my-5">{reference}</h1><p>Status: {String(app.status)}</p><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold mb-4">Applicant information</h2><dl className="grid md:grid-cols-2 gap-4">{Object.entries(parse(app.applicant_data)).map(([k,v])=><div key={k}><dt className="text-sm text-gray-600">{k.replace(/([A-Z])/g," $1")}</dt><dd className="whitespace-pre-wrap break-words">{render(v)}</dd></div>)}</dl></section><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold">Recorded consent</h2>{consent?<><dl className="space-y-2 mt-4">{Object.entries(consent).filter(([k])=>k!=="acceptance_text").map(([k,v])=><div key={k}><dt className="text-sm">{k}</dt><dd className="break-all">{render(v)}</dd></div>)}</dl>{Object.entries(parse(consent.acceptance_text)).map(([k,v])=><p key={k} className="mt-3">{render(v)}</p>)}</>:<p>No consent record available.</p>}</section><section className="bg-white border rounded-xl p-6"><h2 className="font-bold">Document inventory</h2><p className="text-sm my-3">Document content is inaccessible pending a separate secure review workflow. No malware-free certification is implied.</p>{docs.map(d=><div key={String(d.category)} className="border-t py-3">{String(d.category)} — {String(d.review_status)} — {String(d.byte_count)} bytes</div>)}</section><ScrutinyForm reference={reference}/><section className="bg-white border rounded-xl p-6"><h2 className="font-bold">Recent scrutiny history</h2>{history.length===0?<p>No observations recorded.</p>:history.map((h,i)=><article key={i} className="border-t py-3"><p className="font-semibold">{String(h.outcome).replace(/_/g," ")}</p><p className="whitespace-pre-wrap break-words">{String(h.notes)}</p><p className="text-sm">{String(h.recorded_at)} · Officer {String(h.officer_id)}</p></article>)}</section></main>;
}
