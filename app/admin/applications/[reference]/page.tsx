import ScrutinyForm from "./scrutiny-form";
import ReviewForms from "./review-forms";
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
 let app:RowDataPacket|undefined,consent:RowDataPacket|undefined,docs:RowDataPacket[]=[],history:RowDataPacket[]=[],eligibility:RowDataPacket[]=[],assessment:RowDataPacket[]=[],training:RowDataPacket[]=[];
 try{
  await c.beginTransaction();
  const [rows]=await c.execute<RowDataPacket[]>("SELECT id,reference,status,applicant_data FROM applications WHERE reference=?",[reference]);
  app=rows[0];
  if(app){
   const [acceptances]=await c.execute<RowDataPacket[]>("SELECT accepted_at,applicant_name,declaration_date,rules_version,rules_sha256,privacy_version,privacy_sha256,acceptance_text FROM application_acceptances WHERE application_id=?",[app.id]);consent=acceptances[0];
   [docs]=await c.execute<RowDataPacket[]>("SELECT id,category,media_type,byte_count,review_status FROM application_documents WHERE application_id=? ORDER BY category",[app.id]);
   [history]=await c.execute<RowDataPacket[]>("SELECT outcome,notes,recorded_at,officer_id FROM application_scrutiny WHERE application_id=? ORDER BY id DESC LIMIT 100",[app.id]);
   [eligibility]=await c.execute<RowDataPacket[]>("SELECT outcome,reasons,rules_version,recorded_at,officer_id FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 100",[app.id]);
   [assessment]=await c.execute<RowDataPacket[]>("SELECT outcome,score,maximum_score,reasons,rules_version,authority_reference,recorded_at,officer_id FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 100",[app.id]);
   [training]=await c.execute<RowDataPacket[]>("SELECT outcome,training_reference,completed_on,notes,recorded_at,officer_id FROM application_training_records WHERE application_id=? ORDER BY id DESC LIMIT 100",[app.id]);
   await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'registrar_record_view')",[app.id,session.userId]);
  }
  await c.commit();
 }catch{await c.rollback();return <main className="p-8">Application record unavailable. <a href="/admin/applications">Return to register</a></main>;}finally{c.release();}
 if(!app)notFound();
 const parse=(v:unknown):Record<string,unknown>=>{try{const x=typeof v==="string"?JSON.parse(v):v;return x&&typeof x==="object"&&!Array.isArray(x)?x:{};}catch{return {};}};
 const render=(v:unknown)=>Array.isArray(v)?v.map(String).join(", "):String(v??"");
 const rulesVersion=String(consent?.rules_version??"");
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-6 md:p-10"><a className="underline" href="/admin/applications">Return to register</a><h1 className="text-2xl font-bold my-5">{reference}</h1><p>Status: {String(app.status)}</p><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold mb-4">Applicant information</h2><dl className="grid md:grid-cols-2 gap-4">{Object.entries(parse(app.applicant_data)).map(([k,v])=><div key={k}><dt className="text-sm text-gray-600">{k.replace(/([A-Z])/g," $1")}</dt><dd className="whitespace-pre-wrap break-words">{render(v)}</dd></div>)}</dl></section><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold">Recorded consent</h2>{consent?<><dl className="space-y-2 mt-4">{Object.entries(consent).filter(([k])=>k!=="acceptance_text").map(([k,v])=><div key={k}><dt className="text-sm">{k}</dt><dd className="break-all">{render(v)}</dd></div>)}</dl>{Object.entries(parse(consent.acceptance_text)).map(([k,v])=><p key={k} className="mt-3">{render(v)}</p>)}</>:<p>No consent record available.</p>}</section><section className="bg-white border rounded-xl p-6"><h2 className="font-bold">Document inventory</h2><p className="text-sm my-3">Only security-cleared documents may be downloaded when document access is enabled. Screening does not guarantee that a file is harmless.</p>{docs.map(d=><div key={String(d.category)} className="border-t py-3">{String(d.category)} — {String(d.review_status)} — {String(d.byte_count)} bytes{process.env.SAMANJASYA_DOCUMENT_DOWNLOAD_ENABLED==="true"&&String(d.review_status)==="scanned_clean"&&<a className="ml-3 underline" href={"/api/admin/documents/"+encodeURIComponent(reference)+"/"+encodeURIComponent(String(d.id))}>Download for verification</a>}</div>)}</section><ScrutinyForm reference={reference}/><ReviewForms reference={reference} rulesVersion={rulesVersion} latestEligibility={eligibility[0]?.outcome?String(eligibility[0].outcome):undefined} latestAssessment={assessment[0]?.outcome?String(assessment[0].outcome):undefined} hasAssessment={assessment.length>0} hasTraining={training.length>0}/><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold">Recent scrutiny history</h2>{history.length===0?<p>No observations recorded.</p>:history.map((h,i)=><article key={i} className="border-t py-3"><p className="font-semibold">{String(h.outcome).replace(/_/g," ")}</p><p className="whitespace-pre-wrap break-words">{String(h.notes)}</p><p className="text-sm">{String(h.recorded_at)} · Officer {String(h.officer_id)}</p></article>)}</section><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold">Eligibility history</h2>{eligibility.length===0?<p>No eligibility record.</p>:eligibility.map((h,i)=><article key={i} className="border-t py-3"><p className="font-semibold">{String(h.outcome).replace(/_/g," ")}</p><p className="whitespace-pre-wrap break-words">{String(h.reasons)}</p><p className="text-sm">Rules {String(h.rules_version)} · {String(h.recorded_at)} · Officer {String(h.officer_id)}</p></article>)}</section><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold">Assessment / exemption history</h2>{assessment.length===0?<p>No assessment record.</p>:assessment.map((h,i)=><article key={i} className="border-t py-3"><p className="font-semibold">{String(h.outcome).replace(/_/g," ")}{h.score!==null?" · "+String(h.score)+"/"+String(h.maximum_score):""}</p><p>{String(h.authority_reference)}</p><p className="whitespace-pre-wrap break-words">{String(h.reasons)}</p><p className="text-sm">Rules {String(h.rules_version)} · {String(h.recorded_at)} · Officer {String(h.officer_id)}</p></article>)}</section><section className="bg-white border rounded-xl p-6"><h2 className="font-bold">Mandatory ODR training history</h2>{training.length===0?<p>No training record.</p>:training.map((h,i)=><article key={i} className="border-t py-3"><p className="font-semibold">{String(h.outcome).replace(/_/g," ")}</p><p>{String(h.training_reference)}{h.completed_on?" · completed "+String(h.completed_on):""}</p><p className="whitespace-pre-wrap break-words">{String(h.notes)}</p><p className="text-sm">{String(h.recorded_at)} · Officer {String(h.officer_id)}</p></article>)}</section></main>;
}
