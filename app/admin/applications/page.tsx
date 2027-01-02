import {maintenancePage} from "../../../lib/maintenance-page";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCookieName,verifyAdminSession } from "../../../lib/admin-session";
import { mysqlAdminSessionStore } from "../../../lib/mysql-admin-session";
import { getPool } from "../../../lib/mysql-pool";
import {displayTablesAvailable} from "../../../lib/application-reference-lookup";
import {v41StoreEnabled,liveV41Workspace} from "../../../lib/v41-mail-store";
import {BulkComposer} from "../v41-mail/composer";
import PurgeControls from "../registers/purge-controls";
import type { RowDataPacket } from "mysql2";
function nameOf(raw:unknown){try{const d=typeof raw==="string"?JSON.parse(raw):raw as Record<string,unknown>;return [d?.title,d?.firstName,d?.lastName].filter(v=>typeof v==="string").join(" ")||"Not provided";}catch{return "Not provided";}}
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function Applications({searchParams}:{searchParams:Promise<{q?:string;status?:string;page?:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const session=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!session)redirect("/admin/login");
 if(!session.roles.some(r=>r==="registrar"||r==="super_admin"))return <main className="p-8">Access restricted. <a href="/admin">Return to dashboard</a></main>;
 const params=await searchParams;
 const q=typeof params.q==="string"?params.q.trim().slice(0,140):"";
 const status=typeof params.status==="string"?params.status.trim().slice(0,40):"";
 const page=Math.min(10000,Math.max(1,Math.floor(Number(params.page)||1)));
 const pending="COALESCE((SELECT d.outcome FROM institutional_decisions d WHERE d.application_id=a.id ORDER BY d.id DESC LIMIT 1),\x27pending\x27) NOT IN (\x27approved\x27,\x27rejected\x27)";
 const where:string[]=[pending],values:string[]=[];
 let displayAvailable=false;
 let referenceCheckFailed=false;
 try{displayAvailable=await displayTablesAvailable();}
 catch{referenceCheckFailed=true;}
 if(q){
  const nameExpression="CONCAT_WS(' ',JSON_UNQUOTE(JSON_EXTRACT(a.applicant_data,'$.firstName')),JSON_UNQUOTE(JSON_EXTRACT(a.applicant_data,'$.lastName')))";
  where.push("(LOCATE(UPPER(?),UPPER(a.reference))>0 OR LOCATE(UPPER(?),UPPER("+nameExpression+"))>0"+(displayAvailable?" OR LOCATE(UPPER(?),UPPER(dr.display_reference))>0":"")+")");
  values.push(q,q);
  if(displayAvailable)values.push(q);
 }
 if(status){where.push("a.status=?");values.push(status);}
 const clause=where.length?" WHERE "+where.join(" AND "):"";
 let rows:RowDataPacket[]=[],statuses:RowDataPacket[]=[],failed=referenceCheckFailed;
 try{
  [statuses]=await getPool().query<RowDataPacket[]>("SELECT DISTINCT a.status FROM applications a WHERE "+pending+" ORDER BY a.status");
  [rows]=await getPool().execute<RowDataPacket[]>("SELECT a.id,a.reference,"+(displayAvailable?"COALESCE(dr.display_reference,a.reference)":"a.reference")+" AS display_reference,a.status,a.created_at,a.applicant_data,(SELECT s.outcome FROM application_scrutiny s WHERE s.application_id=a.id ORDER BY s.id DESC LIMIT 1) AS scrutiny_outcome,(SELECT e.outcome FROM application_eligibility_reviews e WHERE e.application_id=a.id ORDER BY e.id DESC LIMIT 1) AS eligibility_outcome,(SELECT ar.outcome FROM application_assessment_records ar WHERE ar.application_id=a.id ORDER BY ar.id DESC LIMIT 1) AS assessment_outcome,(SELECT t.outcome FROM application_training_records t WHERE t.application_id=a.id ORDER BY t.id DESC LIMIT 1) AS training_outcome FROM applications a"+(displayAvailable?" LEFT JOIN application_display_references dr ON dr.application_id=a.id":"")+clause+" ORDER BY a.created_at DESC,a.id DESC LIMIT 26 OFFSET ?",[...values,(page-1)*25]);
 }catch{failed=true;}
 const link=(n:number)=>"/admin/applications?"+new URLSearchParams({q,status,page:String(n)}).toString();
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-6 md:p-10"><h1 className="text-2xl font-bold my-5">Pending applications</h1>
 <form className="flex flex-wrap gap-3 mb-6"><input name="q" defaultValue={q} placeholder="Search name or reference" aria-label="Applicant name or application reference" className="border rounded-lg p-3 bg-white"/><select name="status" defaultValue={status} aria-label="Application status" className="border rounded-lg p-3 bg-white"><option value="">All pending statuses</option>{statuses.map(r=><option key={String(r.status)}>{String(r.status)}</option>)}</select><button className="bg-[#102b40] text-white rounded-lg px-5">Search</button></form>
 {failed?<p role="alert">Application register unavailable. Confirm review migrations have been applied.</p>:<div className="bg-white border rounded-xl overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b"><th className="p-4">Sr. No.</th><th className="p-4">Applicant / reference</th><th className="p-4">Application</th><th className="p-4">Scrutiny</th><th className="p-4">Eligibility</th><th className="p-4">Assessment</th><th className="p-4">ODR training</th><th className="p-4">Received (IST)</th></tr></thead><tbody>{rows.slice(0,25).map((r,i)=><tr key={String(r.reference)} className="border-b"><td className="p-4">{(page-1)*25+i+1}</td><td className="p-4"><strong className="block">{nameOf(r.applicant_data)}</strong><a className="text-xs underline break-all" href={(session.roles.includes("registrar")?"/admin/applications/":"/admin/institutional?reference=")+encodeURIComponent(String(r.reference))}>{String(r.display_reference??r.reference)}</a></td><td className="p-4">{String(r.status)}</td><td className="p-4">{String(r.scrutiny_outcome??"—").replace(/_/g," ")}</td><td className="p-4">{String(r.eligibility_outcome??"—").replace(/_/g," ")}</td><td className="p-4">{String(r.assessment_outcome??"—").replace(/_/g," ")}</td><td className="p-4">{String(r.training_outcome??"—").replace(/_/g," ")}</td><td className="p-4">{new Date(r.created_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</td></tr>)}</tbody></table>{!rows.length&&<p className="p-4">No matching applications.</p>}</div>}
 {!failed&&v41StoreEnabled()&&<BulkComposer live={liveV41Workspace()} applications={rows.slice(0,25).map(r=>({id:String(r.id),reference:String(r.display_reference??r.reference)}))}/>}
 {!failed&&session.roles.includes("super_admin")&&process.env.SAMANJASYA_REJECTED_PURGE_ENABLED==="true"&&<PurgeControls references={rows.slice(0,25).map(r=>String(r.reference))}/>}<nav className="flex gap-5 mt-5">{page>1&&<a href={link(page-1)}>Previous</a>}<span>Page {page}</span>{rows.length>25&&page<10000&&<a href={link(page+1)}>Next</a>}</nav></main>;
}

export default maintenancePage(Applications);
