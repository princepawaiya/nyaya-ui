import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {correctionEnabled} from "@/lib/correction-policy";
import {correctionAccess} from "@/lib/application-corrections";
import Workspace from "./workspace";
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function Page({searchParams}:{searchParams:Promise<{reference?:string}>}){
 if(!correctionEnabled())notFound();
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const s=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);if(!s)redirect("/admin/login");
 try{correctionAccess(s);}catch{return <main className="p-8">Access restricted.</main>;}
 const {reference}=await searchParams;return <Workspace initialReference={typeof reference==="string"?reference:""}/>;
}

export default maintenancePage(Page);
