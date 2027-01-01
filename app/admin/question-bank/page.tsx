import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import Bank from "./question-bank";
export const dynamic="force-dynamic";
async function Page(){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const s=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!s)redirect("/admin/login");
 if(!s.roles.includes("registrar")||process.env.SAMANJASYA_QUESTION_BANK_ENABLED!=="true")return <main className="p-8">Question bank unavailable. <a href="/admin">Return</a></main>;
 return <main className="min-h-screen bg-[#faf7ef] text-[#102b40] p-6 md:p-10"><a href="/admin" className="underline">Return to administration</a><h1 className="text-2xl font-bold my-5">Question Bank and Assessment Generator</h1><Bank/></main>;
}

export default maintenancePage(Page);
