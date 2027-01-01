import {maintenancePage} from "../../lib/maintenance-page";
import type {ReactNode} from "react";
import {cookies} from "next/headers";
import {adminCookieName,verifyAdminSession} from "../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../lib/mysql-admin-session";
import AdminShell from "./admin-shell";
export const dynamic="force-dynamic";
async function Layout({children}:{children:ReactNode}){
 const s=process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED==="true"?await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null):null;
 if(!s)return children;
 return <AdminShell roles={s.roles} questionBank={process.env.SAMANJASYA_QUESTION_BANK_ENABLED==="true"}>{children}</AdminShell>;
}

export default maintenancePage(Layout);
