import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../lib/mysql-admin-session";
import {getPool} from "../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
export const dynamic="force-dynamic";
async function DeletedApplicants({searchParams}:{searchParams:Promise<{page?:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const session=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!session)redirect("/admin/login");
 if(!session.roles.includes("super_admin"))return <main className="p-8">Access restricted.</main>;
 const p=await searchParams,page=Math.max(1,Math.min(10000,Math.floor(Number(p.page)||1)));
 let rows:RowDataPacket[]=[],pending=0,failed=false;
 try{[rows]=await getPool().execute<RowDataPacket[]>("SELECT applicant_name,deleted_at,reason FROM deleted_applicants ORDER BY id DESC LIMIT 26 OFFSET ?",[(page-1)*25]);const [jobs]=await getPool().query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM rejected_purge_jobs");pending=Number(jobs[0].n);}catch{failed=true;}
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-8"><a className="underline" href="/admin">Administration</a><h1 className="font-bold text-2xl my-5">Deleted Applicants Register</h1>{failed?<p>Register unavailable. Verify migration 020.</p>:<><p>Encrypted document cleanup jobs pending: {pending}</p><div className="overflow-x-auto bg-white rounded border my-4"><table className="w-full text-left"><thead><tr><th className="p-3">Applicant name</th><th className="p-3">Deletion date and time (IST)</th><th className="p-3">Reason</th></tr></thead><tbody>{rows.slice(0,25).map((r,i)=><tr key={i} className="border-t"><td className="p-3">{String(r.applicant_name)}</td><td className="p-3">{new Date(r.deleted_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</td><td className="p-3 whitespace-pre-wrap break-words">{String(r.reason)}</td></tr>)}</tbody></table>{!rows.length&&<p className="p-3">No deleted applications.</p>}</div><nav className="flex gap-4">{page>1&&<a href={"?page="+(page-1)}>Previous</a>}<span>Page {page}</span>{rows.length>25&&<a href={"?page="+(page+1)}>Next</a>}</nav></>}</main>;
}

export default maintenancePage(DeletedApplicants);
