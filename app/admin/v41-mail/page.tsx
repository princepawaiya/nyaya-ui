import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {maintenancePage} from "@/lib/maintenance-page";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {v41StoreEnabled,liveV41Workspace} from "@/lib/v41-mail-store";
import {SenderSettings} from "./composer";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function Page(){
 if(!v41StoreEnabled())notFound();
 const s=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!s)redirect("/admin/login");
 if(!s.roles.includes("super_admin"))notFound();
 return <main className="p-8 bg-[#faf7ef] text-[#102b40] min-h-screen"><a href="/admin" className="underline">Administration</a><h1 className="text-2xl font-bold my-5">Official email settings</h1><SenderSettings live={liveV41Workspace()}/></main>;
}
export default maintenancePage(Page);
