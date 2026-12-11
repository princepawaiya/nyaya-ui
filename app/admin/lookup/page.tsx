import DocumentVerification from "../applications/[reference]/document-verification";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../lib/mysql-admin-session";
import {getPool} from "../../../lib/mysql-pool";
import ScrutinyForm from "../applications/[reference]/scrutiny-form";
import ReviewForms from "../applications/[reference]/review-forms";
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
 const scrutiny=session.roles.includes("scrutiny_officer"),assessment=session.roles.includes("assessment_officer");
 let record:RowDataPacket|undefined,failed=false,docs:RowDataPacket[]=[],history:RowDataPacket[]=[],audit:RowDataPacket[]=[];
 if(/^SAM-[0-9]{4}-[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(reference)){
  try{
   const c=await getPool().getConnection();
   try{
    await c.beginTransaction();
    const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,a.reference,a.status FROM applications a JOIN institutional_authorities x ON x.application_id=a.id AND x.account_id=? AND x.active=1 WHERE a.reference=?",[session.userId,reference]);
    record=rows[0];
    if(record){
     if(scrutiny){[docs]=await c.execute<RowDataPacket[]>((process.env.SAMANJASYA_DOCUMENT_DOWNLOAD_ENABLED==="true"?"SELECT d.id,d.category,d.review_status,d.media_type,d.byte_count,(SELECT v.outcome FROM document_verifications v WHERE v.document_id=d.id ORDER BY v.id DESC LIMIT 1) AS verification_outcome,(SELECT v.notes FROM document_verifications v WHERE v.document_id=d.id ORDER BY v.id DESC LIMIT 1) AS verification_notes FROM application_documents d WHERE d.application_id=? ORDER BY d.category":"SELECT id,category,review_status,media_type,byte_count FROM application_documents WHERE application_id=? ORDER BY category"),[record.id]);[history]=await c.execute<RowDataPacket[]>("SELECT outcome,notes,recorded_at FROM application_scrutiny WHERE application_id=? ORDER BY id DESC LIMIT 100",[record.id]);}
     if(assessment){const [stage]=await c.execute<RowDataPacket[]>("SELECT (SELECT rules_version FROM application_acceptances WHERE application_id=?) AS rules_version,(SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1) AS eligibility,(SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1) AS assessment,(SELECT outcome FROM application_training_records WHERE application_id=? ORDER BY id DESC LIMIT 1) AS training",[record.id,record.id,record.id,record.id]);Object.assign(record,stage[0]);}
     if(session.roles.includes("audit_officer"))[audit]=await c.execute<RowDataPacket[]>("SELECT event_type,actor_id,occurred_at FROM application_audit WHERE application_id=? ORDER BY id DESC LIMIT 100",[record.id]);
    }
    if(record)await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'assigned_reference_lookup')",[record.id,session.userId]);
    await c.commit();
   }catch(e){await c.rollback();throw e;}finally{c.release();}
  }catch{record=undefined;failed=true;}
 }
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-8"><a href="/admin" className="underline">Return to dashboard</a><h1 className="text-2xl font-bold my-5">Assigned application lookup</h1><form className="flex flex-wrap gap-3"><label>Application reference <input name="reference" defaultValue={reference} required maxLength={64} className="border rounded p-3 bg-white"/></label><button className="bg-[#102b40] text-white px-5 rounded">Search</button></form>{failed?<p role="alert" className="mt-5">Lookup unavailable.</p>:record?<section className="bg-white border rounded-xl p-5 mt-5"><h2 className="font-bold">{String(record.reference)}</h2><p>Application status: {String(record.status)}</p><p className="mt-3 text-sm">Only your assigned workflow is accessible. Only security-cleared documents may be downloaded when document access is enabled.</p>{scrutiny&&<><h3 className="font-semibold mt-4">Document inventory</h3>{docs.map(d=><div key={String(d.category)} className="border-t py-3">{String(d.category)} — {String(d.review_status)} — {String(d.byte_count)} bytes{process.env.SAMANJASYA_DOCUMENT_DOWNLOAD_ENABLED==="true"&&String(d.review_status)==="scanned_clean"&&<a className="ml-3 underline" href={"/api/admin/documents/"+encodeURIComponent(reference)+"/"+encodeURIComponent(String(d.id))}>Download for verification</a>}{<DocumentVerification reference={reference} documentId={String(d.id)} outcome={String(d.verification_outcome??"pending")} notes={String(d.verification_notes??"")} enabled={process.env.SAMANJASYA_DOCUMENT_DOWNLOAD_ENABLED==="true"&&process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED==="true"&&String(d.review_status)==="scanned_clean"}/>}</div>)}<ScrutinyForm reference={reference}/><h3 className="font-semibold">Previous scrutiny</h3>{history.map((h,i)=><p key={i} className="break-words">{String(h.outcome)} — {String(h.notes)} — {String(h.recorded_at)}</p>)}</>}{assessment&&<>{process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED==="true"?<ReviewForms reference={reference} rulesVersion={String(record.rules_version??"")} latestEligibility={record.eligibility??undefined} latestAssessment={record.assessment??undefined} hasAssessment={Boolean(record.assessment)} hasTraining={Boolean(record.training)} assessmentOnly/>:<p>Review recording is disabled pending release approval.</p>}<p>Eligibility: {String(record.eligibility??"pending")} · Assessment: {String(record.assessment??"pending")} · Training: {String(record.training??"pending")}</p></>}{session.roles.includes("audit_officer")&&<><h3 className="font-semibold mt-4">Application audit history</h3>{audit.map((h,i)=><p key={i}>{String(h.event_type)} — {String(h.actor_id)} — {String(h.occurred_at)}</p>)}</>}</section>:reference?<p className="mt-5">Application unavailable or outside your authorized scope.</p>:null}</main>;
}
