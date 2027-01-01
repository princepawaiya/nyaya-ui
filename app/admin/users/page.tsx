import {maintenancePage} from "../../../lib/maintenance-page";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {adminCookieName,verifyAdminSession} from "../../../lib/admin-session";
import {mysqlAdminSessionStore} from "../../../lib/mysql-admin-session";
import {getPool} from "../../../lib/mysql-pool";
import type {RowDataPacket} from "mysql2";
import UserManager from "./user-manager";
export const dynamic="force-dynamic";
async function Users(){const s=await verifyAdminSession(mysqlAdminSessionStore,(await cookies()).get(adminCookieName)?.value).catch(()=>null);if(!s)redirect("/admin/login");if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||!s.roles.includes("super_admin"))return <p>Access restricted.</p>;const [rows]=await getPool().query<RowDataPacket[]>("SELECT a.id,a.email,a.display_name,a.active,GROUP_CONCAT(r.role ORDER BY r.role) AS roles FROM admin_accounts a LEFT JOIN admin_roles r ON r.account_id=a.id GROUP BY a.id,a.email,a.display_name,a.active ORDER BY a.display_name");return <main className="p-8 bg-[#faf7ef] min-h-screen"><a href="/admin" className="underline">Administration</a><h1 className="text-2xl font-bold my-5">User and role management</h1><UserManager users={rows.map(r=>({id:String(r.id),email:String(r.email),name:String(r.display_name),active:Boolean(r.active),roles:String(r.roles??"").split(",")}))}/></main>;}

export default maintenancePage(Users);
