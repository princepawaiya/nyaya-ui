import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCookieName,verifyAdminSession } from "../../lib/admin-session";
import { mysqlAdminSessionStore } from "../../lib/mysql-admin-session";
import { getPool } from "../../lib/mysql-pool";
import type { RowDataPacket } from "mysql2";
import LogoutButton from "./logout-button";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export default async function AdminPage(){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const token=(await cookies()).get(adminCookieName)?.value;
 const session=await verifyAdminSession(mysqlAdminSessionStore,token).catch(()=>null);
 if(!session)redirect("/admin/login");
 const canView=session.roles.includes("registrar");
 let counts:{status:string;total:number}[]|null=null;
 if(canView){try{const [rows]=await getPool().query<RowDataPacket[]>("SELECT status,COUNT(*) AS total FROM applications GROUP BY status");counts=rows.map(r=>({status:String(r.status),total:Number(r.total)}));}catch{counts=null;}}
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-8"><header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6"><div><p className="text-sm">Samanjasya ODR</p><h1 className="text-2xl font-bold">Institutional Administration</h1></div><LogoutButton/></header><section className="bg-white border rounded-xl p-6 mt-6"><h2 className="font-bold">Authenticated workspace</h2>{session.roles.includes("super_admin")&&<a href="/admin/users" className="inline-block my-4 underline font-semibold">Manage users, roles and application assignments</a>}{canView ? counts ? <div className="grid sm:grid-cols-3 gap-4 mt-4"><div className="border rounded-lg p-4"><p>Total applications</p><strong className="text-3xl">{counts.reduce((sum,r)=>sum+r.total,0)}</strong></div>{counts.map(r=><div key={r.status} className="border rounded-lg p-4"><p>{r.status}</p><strong className="text-3xl">{r.total}</strong></div>)}</div> : <p role="alert">Application statistics unavailable.</p> : <p>Your role does not permit institution-wide application statistics.</p>}{canView&&process.env.SAMANJASYA_QUESTION_BANK_ENABLED==="true"&&<a href="/admin/question-bank" className="inline-block mt-5 mr-3 border rounded-lg px-5 py-3">Question bank and assessment generator</a>}{canView&&<a href="/admin/applications" className="inline-block mt-5 bg-[#102b40] text-white rounded-lg px-5 py-3">Application register and review</a>}{(canView||session.roles.includes("super_admin")||session.roles.includes("committee_member"))&&<a href="/admin/institutional" className="inline-block mt-5 ml-3 border border-[#102b40] rounded-lg px-5 py-3">Institutional decisions and certificates</a>}{(canView||session.roles.some(role=>["committee_member","scrutiny_officer","assessment_officer","audit_officer"].includes(role)))&&<form action={canView?"/admin/applications":session.roles.includes("committee_member")?"/admin/institutional":"/admin/lookup"} className="mt-6 flex flex-wrap gap-3 items-end"><label className="flex flex-col gap-2 font-semibold">Search by Application Reference Number<input name={canView?"q":"reference"} required maxLength={64} placeholder="SAM-2026-..." className="border rounded-lg p-3 font-normal"/></label><button className="bg-[#102b40] text-white rounded-lg px-5 py-3">Find application</button></form>}<p className="mt-4 text-sm">Preliminary scrutiny, eligibility, assessment/exemption and mandatory ODR training are maintained as separate audit records. None automatically creates empanelment or institutional approval.</p></section></main>;
}
