import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {verifyAdminSession,adminCookieName} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {communicationEnabled} from "@/lib/communication-isolation";
import {communicationAccess} from "@/lib/application-communications";
import CommunicationWorkspace from "./workspace";
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function Page({searchParams}:{searchParams:Promise<{reference?:string}>}){
 if(!communicationEnabled())notFound();
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const s=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);if(!s)redirect("/admin/login");
 try{communicationAccess(s);}catch{return <main className="p-8">Access restricted.</main>;}
 const {reference}=await searchParams;
 return <CommunicationWorkspace initialReference={typeof reference==="string"?reference:""} canSimulate={s.roles.includes("registrar")}/>;
}

export default maintenancePage(Page);
