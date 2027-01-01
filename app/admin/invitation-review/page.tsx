import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {verifyAdminSession,adminCookieName} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {invitationEnabled} from "@/lib/invitation-drafts";
import {reviewAccess} from "@/lib/invitation-review";
import InvitationReviewWorkspace from "./workspace";
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function Page({searchParams}:{searchParams:Promise<{draft?:string}>}){
 if(!invitationEnabled())notFound();
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const s=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!s)redirect("/admin/login");
 try{reviewAccess(s);}catch{return <main className="p-8">Access restricted.</main>;}
 const {draft}=await searchParams;
 return <InvitationReviewWorkspace initialDraft={typeof draft==="string"?draft:""} canAssign={s.roles.includes("registrar")}/>;
}

export default maintenancePage(Page);
