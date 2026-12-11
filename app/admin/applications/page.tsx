import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCookieName,verifyAdminSession } from "../../../lib/admin-session";
import { mysqlAdminSessionStore } from "../../../lib/mysql-admin-session";
import { getPool } from "../../../lib/mysql-pool";
import type { RowDataPacket } from "mysql2";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export default async function Applications({searchParams}:{searchParams:Promise<{q?:string;status?:string;page?:string}>}){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const session=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!session)redirect("/admin/login");
 if(!session.roles.includes("registrar"))return <main className="p-8">Access restricted. <a href="/admin">Return to dashboard</a></main>;
 const params=await searchParams;
 const q=typeof params.q==="string"?params.q.trim().slice(0,100):"";
 const status=typeof params.status==="string"?params.status.trim().slice(0,40):"";
 const page=Math.min(10000,Math.max(1,Math.floor(Number(params.page)||1)));
 const where:string[]=[],values:string[]=[];
 if(q){where.push("LOCATE(?,reference)>0");values.push(q);}
 if(status){where.push("status=?");values.push(status);}
 const clause=where.length?" WHERE "+where.join(" AND "):"";
 let rows:RowDataPacket[]=[],statuses:RowDataPacket[]=[],failed=false;
 try{
  [statuses]=await getPool().query<RowDataPacket[]>("SELECT DISTINCT status FROM applications ORDER BY status");
  [rows]=await getPool().execute<RowDataPacket[]>("SELECT reference,status,created_at FROM applications"+clause+" ORDER BY created_at DESC,id DESC LIMIT 26 OFFSET ?",[...values,(page-1)*25]);
 }catch{failed=true;}
 const link=(n:number)=>"/admin/applications?"+new URLSearchParams({q,status,page:String(n)}).toString();
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-6 md:p-10"><a href="/admin" className="underline">Return to dashboard</a><h1 className="text-2xl font-bold my-5">Application register</h1>
 <form className="flex flex-wrap gap-3 mb-6"><input name="q" defaultValue={q} placeholder="Search application reference" aria-label="Application reference" className="border rounded-lg p-3 bg-white"/><select name="status" defaultValue={status} aria-label="Application status" className="border rounded-lg p-3 bg-white"><option value="">All statuses</option>{statuses.map(r=><option key={String(r.status)}>{String(r.status)}</option>)}</select><button className="bg-[#102b40] text-white rounded-lg px-5">Search</button></form>
 {failed?<p role="alert">Application register unavailable.</p>:<div className="bg-white border rounded-xl overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b"><th className="p-4">Reference</th><th className="p-4">Status</th><th className="p-4">Received (UTC)</th></tr></thead><tbody>{rows.slice(0,25).map(r=><tr key={String(r.reference)} className="border-b"><td className="p-4">{String(r.reference)}</td><td className="p-4">{String(r.status)}</td><td className="p-4">{new Date(r.created_at).toISOString()}</td></tr>)}</tbody></table>{!rows.length&&<p className="p-4">No matching applications.</p>}</div>}
 <nav className="flex gap-5 mt-5">{page>1&&<a href={link(page-1)}>Previous</a>}<span>Page {page}</span>{rows.length>25&&page<10000&&<a href={link(page+1)}>Next</a>}</nav></main>;
}
