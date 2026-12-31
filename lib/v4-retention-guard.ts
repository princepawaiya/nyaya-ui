import "server-only";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import {invitationIsolatedDb} from "./invitation-isolation";
// Explicit hold for all new V4 evidence until a separately approved retention/purge policy exists.
// Never run schema discovery or alter the legacy production purge path outside the isolated DB.
export async function guardV4Retention(c:PoolConnection,appId:string){
 if(!invitationIsolatedDb())return;
 const tables=["invitation_handovers","application_communications","application_correction_requests","institutional_certificate_history"] as const;
 const [present]=await c.execute<RowDataPacket[]>("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN (?,?,?,?)",[...tables]);
 const names=new Set(present.map(r=>String(r.table_name??r.TABLE_NAME)));
 for(const table of tables)if(names.has(table)){
  const [rows]=await c.execute<RowDataPacket[]>("SELECT 1 FROM "+table+" WHERE application_id=? LIMIT 1",[appId]);if(rows.length)throw Error("Protected V4 evidence; retention review required");
 }
}
