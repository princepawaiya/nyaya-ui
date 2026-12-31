import {createHash} from "node:crypto";
import type {PoolConnection,ResultSetHeader} from "mysql2/promise";
import {communicationEnabled} from "./communication-isolation";
// Internal transaction helper: caller must lock application and verify institutional authority.
export async function persistTrackingReset(c:PoolConnection,appId:string,actor:string,reason:string,code:string){
 const hash=createHash("sha256").update(code).digest("hex");
 await c.execute("INSERT INTO applicant_tracking(application_id,access_hash) VALUES(?,?) ON DUPLICATE KEY UPDATE access_hash=VALUES(access_hash)",[appId,hash]);
 await c.execute("DELETE FROM applicant_recovery_factors WHERE application_id=?",[appId]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'applicant_tracking_reset')",[appId,actor]);
 const [reset]=await c.execute<ResultSetHeader>("INSERT INTO applicant_access_resets(application_id,officer_id,reason) VALUES(?,?,?)",[appId,actor,reason.trim()]);
 if(communicationEnabled())await (await import("./application-communications")).enqueueResetNotice(c,appId,actor,String(reset.insertId),code);
}
