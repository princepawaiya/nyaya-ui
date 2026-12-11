import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../lib/mysql-admin-session";
import {getPool} from "../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
import DecisionForm from "./decision-form";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export default async function InstitutionalPage({searchParams}:{searchParams:Promise<{reference?:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const session=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!session)redirect("/admin/login");
 const registrar=session.roles.includes("registrar"),committee=session.roles.includes("committee_member");
 if(!registrar&&!committee)return <main className="p-8">Access restricted.</main>;
 const params=await searchParams,reference=typeof params.reference==="string"?params.reference:"";
 const enabled=process.env.SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED==="true";
 let queue:RowDataPacket[]=[],record:RowDataPacket|undefined,decisions:RowDataPacket[]=[],certificate:RowDataPacket|undefined,failed=false;
 try{
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 [queue]=await c.execute<RowDataPacket[]>("SELECT a.reference FROM applications a WHERE (?=1 OR EXISTS(SELECT 1 FROM institutional_authorities x WHERE x.application_id=a.id AND x.account_id=? AND x.active=1)) ORDER BY a.created_at DESC LIMIT 100",[registrar?1:0,session.userId]);
 if(/^SAM-[0-9]{4}-[0-9a-f-]{36}$/i.test(reference)){
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,a.reference,a.applicant_data,EXISTS(SELECT 1 FROM institutional_authorities x WHERE x.application_id=a.id AND x.account_id=? AND x.active=1) AS assigned,(SELECT outcome FROM application_eligibility_reviews WHERE application_id=a.id ORDER BY id DESC LIMIT 1) AS eligibility,(SELECT outcome FROM application_assessment_records WHERE application_id=a.id ORDER BY id DESC LIMIT 1) AS assessment,(SELECT outcome FROM application_training_records WHERE application_id=a.id ORDER BY id DESC LIMIT 1) AS training FROM applications a WHERE a.reference=? AND (?=1 OR EXISTS(SELECT 1 FROM institutional_authorities x WHERE x.application_id=a.id AND x.account_id=? AND x.active=1))",[session.userId,reference,registrar?1:0,session.userId]);
 record=rows[0];
 if(record){
 [decisions]=await c.execute<RowDataPacket[]>("SELECT id,outcome,officer_id,authority_reference,reasons,conflict_declaration,quorum_reference,panel,panel_number,starts_on,ends_on,recorded_at FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 100",[record.id]);
 const [certs]=await c.execute<RowDataPacket[]>("SELECT certificate_number,issued_at,revoked_at,revocation_reason FROM institutional_certificates WHERE application_id=?",[record.id]);certificate=certs[0];
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'institutional_record_view')",[record.id,session.userId]);
 }}
 await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
 }catch{failed=true;}
 const last=decisions[0],ready=record?.eligibility==="eligible"&&["passed","exempted"].includes(record?.assessment)&&record?.training==="completed";
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-6 md:p-10"><a href="/admin" className="underline">Administration</a><h1 className="text-2xl font-bold my-5">Institutional decisions and certificates</h1>{!enabled&&<p role="status">Recording is disabled pending institutional release approval.</p>}{failed?<p role="alert">Workspace unavailable. Verify database migrations.</p>:<><form className="flex flex-wrap gap-3 my-5"><label>Application reference<input name="reference" defaultValue={reference} className="border rounded p-3 ml-2 bg-white" required/></label><button className="bg-[#102b40] text-white px-4 rounded">Open</button></form><div className="bg-white border rounded-xl p-4 mb-6"><h2 className="font-bold">Accessible recent applications</h2><div className="flex flex-wrap gap-3 mt-3">{queue.map(r=><a key={String(r.reference)} className="underline text-sm" href={"?reference="+encodeURIComponent(String(r.reference))}>{String(r.reference)}</a>)}</div></div>{reference&&!record&&<p>Application unavailable or outside your authorised scope.</p>}{record&&<><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold">{reference}</h2><p>Eligibility: {String(record.eligibility??"pending")}</p><p>Assessment: {String(record.assessment??"pending")}</p><p>Training: {String(record.training??"pending")}</p>{registrar&&<a className="underline" href={"/admin/applications/"+encodeURIComponent(reference)}>Open administrative review</a>}</section><section className="bg-white border rounded-xl p-6 my-5"><h2 className="font-bold">Recorded decision history</h2>{decisions.length===0?<p>No institutional decision recorded.</p>:decisions.map(d=><article key={String(d.id)} className="border-t py-4 space-y-2">{Object.entries(d).map(([k,v])=><p key={k} className="break-words whitespace-pre-wrap"><strong>{k.replace(/_/g," ")}: </strong>{String(v??"—")}</p>)}</article>)}{certificate&&<div className="border-t pt-4"><p>Certificate: {String(certificate.certificate_number)}</p><p>Issued: {String(certificate.issued_at)}</p>{certificate.revoked_at&&<p>Revoked: {String(certificate.revoked_at)} — {String(certificate.revocation_reason)}</p>}</div>}</section><DecisionForm reference={reference} canDecide={enabled&&committee&&Number(record.assigned)===1} canIssue={enabled&&registrar&&last?.officer_id!==session.userId} ready={Boolean(ready)} finalOutcome={String(last?.outcome??"")} certificateState={certificate?(certificate.revoked_at?"revoked":"active"):"none"}/></>}</>}</main>;
}
