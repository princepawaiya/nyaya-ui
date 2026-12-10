import { createHash } from "node:crypto";
import { getPool } from "./mysql-pool";
import type { RowDataPacket } from "mysql2";
interface Counter extends RowDataPacket {window_id:number|string;attempts:number;}
export async function reserveAdminLoginAttempt(email:string):Promise<boolean>{
 const account=createHash("sha256").update("admin-login:"+email.trim().toLowerCase()).digest("hex");
 const global=createHash("sha256").update("admin-login:global").digest("hex");
 const c=await getPool().getConnection();
 try{
  await c.beginTransaction();
  const window=Math.floor(Date.now()/900000);
  for(const [scope,limit] of [[global,60],[account,5]] as const){
   await c.execute("INSERT IGNORE INTO admin_login_limits(scope_hash,window_id,attempts) VALUES(?,?,0)",[scope,window]);
   const [rows]=await c.execute<Counter[]>("SELECT window_id,attempts FROM admin_login_limits WHERE scope_hash=? FOR UPDATE",[scope]);
   const row=rows[0];
   if(!row)throw new Error("Login counter unavailable");
   const previous=Number(row.window_id)===window?Number(row.attempts):0;
   if(previous>=limit){await c.rollback();return false;}
   await c.execute("UPDATE admin_login_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,previous+1,scope]);
  }
  await c.commit();return true;
 }catch(error){await c.rollback();throw error;}finally{c.release();}
}
