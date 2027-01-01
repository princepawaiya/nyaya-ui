import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {redirect,notFound} from "next/navigation";
import {verifyAdminSession,adminCookieName} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {invitationAccess} from "@/lib/invitation-profile";
import {invitationEnabled} from "@/lib/invitation-drafts";
import InvitationWorkspace from "./workspace";
export const dynamic="force-dynamic";
export const runtime="nodejs";
async function Invitations(){
 if(!invitationEnabled())notFound();
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")redirect("/admin/login");
 const session=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);
 if(!session)redirect("/admin/login");
 try{invitationAccess(session);}catch{return <main className="p-8">Access restricted.</main>;}
 return <InvitationWorkspace canRecordExemption={session.roles.includes("registrar")}/>;
}

export default maintenancePage(Invitations);
