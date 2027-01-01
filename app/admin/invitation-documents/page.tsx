import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {verifyAdminSession,adminCookieName} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {invitationEnabled} from "@/lib/invitation-drafts";
import {documentRole} from "@/lib/invitation-documents";
import DocumentWorkspace from "./workspace";
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function Page({searchParams}:{searchParams:Promise<{draft?:string}>}){
 if(!invitationEnabled())notFound();
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const s=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!s)redirect("/admin/login");
 try{documentRole(s,"view");}catch{return <main className="p-8">Access restricted.</main>;}
 const {draft}=await searchParams;
 return <DocumentWorkspace initialDraft={typeof draft==="string"?draft:""} canManage={s.roles.includes("registrar")||s.roles.includes("super_admin")} canAssign={s.roles.includes("registrar")} canVerify={s.roles.includes("scrutiny_officer")}/>;
}

export default maintenancePage(Page);
