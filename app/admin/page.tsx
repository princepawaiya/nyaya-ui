import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCookieName,verifyAdminSession } from "../../lib/admin-session";
import { mysqlAdminSessionStore } from "../../lib/mysql-admin-session";
import LogoutButton from "./logout-button";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export default async function AdminPage(){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const token=(await cookies()).get(adminCookieName)?.value;
 const session=await verifyAdminSession(mysqlAdminSessionStore,token).catch(()=>null);
 if(!session)redirect("/admin/login");
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-8"><header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6"><div><p className="text-sm">Samanjasya ODR</p><h1 className="text-2xl font-bold">Institutional Administration</h1></div><LogoutButton/></header><section className="bg-white border rounded-xl p-6 mt-6"><h2 className="font-bold">Authenticated workspace</h2><p className="mt-2">Application management is under development. No applicant records are displayed here yet.</p></section></main>;
}
