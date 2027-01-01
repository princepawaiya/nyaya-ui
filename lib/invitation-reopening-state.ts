import "server-only";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import {v4InstitutionalGuardsRequired,v4ProductionProtectionRequired,invitationWorkflowEnvironment} from "./invitation-isolation";
import {correctionEnabled} from "./correction-policy";
export const reopeningEnabled=()=>invitationWorkflowEnvironment()&&correctionEnabled()&&process.env.SAMANJASYA_INVITATIONS_ENABLED==="true"&&process.env.SAMANJASYA_INVITATION_REOPEN_ENABLED==="true";
export async function reopeningSchema(c:PoolConnection){
 if(!v4InstitutionalGuardsRequired())return false;
 const [rows]=await c.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('invitation_reopenings','invitation_reattestations')");
 const n=Number(rows[0]?.n);if(n!==2&&(n!==0||v4ProductionProtectionRequired()))throw Error("Incomplete reopening schema");return n===2;
}
// Caller holds the application row lock. The ledger is immutable.
export async function pendingReopening(c:PoolConnection,appId:string){
 if(!await reopeningSchema(c))return null;
 const [rows]=await c.execute<RowDataPacket[]>("SELECT r.* FROM invitation_reopenings r LEFT JOIN invitation_reattestations t ON t.reopening_id=r.reopening_id WHERE r.application_id=? AND t.reopening_id IS NULL ORDER BY r.id DESC",[appId]);
 if(rows.length>1)throw Error("Conflicting reopenings");return rows[0]??null;
}
export async function effectiveHandover(c:PoolConnection,link:RowDataPacket){
 if(!await reopeningSchema(c))return link;
 const [rows]=await c.execute<RowDataPacket[]>("SELECT t.* FROM invitation_reopenings r JOIN invitation_reattestations t ON t.reopening_id=r.reopening_id WHERE r.application_id=? AND r.draft_id=? ORDER BY r.id DESC LIMIT 1",[link.application_id,link.draft_id]);
 return rows.length?{...link,...rows[0]}:link;
}
export async function assertBeforeProgress(c:PoolConnection,appId:string){
 for(const table of ["application_eligibility_reviews","application_assessment_records","application_training_records","institutional_decisions","institutional_certificates","official_assessment_attempts"]){
  const [rows]=await c.execute<RowDataPacket[]>("SELECT 1 FROM "+table+" WHERE application_id=? LIMIT 1",[appId]);if(rows.length)throw Error("Application already progressed");
 }
}
