import { getPool } from "./mysql-pool";
import type { ResultSetHeader } from "mysql2";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function reserve(requestId:string):Promise<boolean>{
 if(!uuid.test(requestId)) throw new Error("Invalid request identifier");
 try {
  await getPool().execute("INSERT INTO submission_requests (request_id,outcome) VALUES (?, 'reserved')",[requestId]);
  return true;
 } catch(error){
  if((error as {code?:string}).code==="ER_DUP_ENTRY") return false;
  throw error;
 }
}
export async function markOutcome(requestId:string,applicationId:string,outcome:"pending"|"committed"|"reconcile"):Promise<void>{
 if(!uuid.test(requestId)||!uuid.test(applicationId)) throw new Error("Invalid identifier");
 const [result]=outcome==="pending"
 ? await getPool().execute<ResultSetHeader>("UPDATE submission_requests SET application_id=?,outcome='pending' WHERE request_id=? AND outcome='reserved' AND application_id IS NULL",[applicationId,requestId])
 : await getPool().execute<ResultSetHeader>("UPDATE submission_requests SET outcome=? WHERE request_id=? AND application_id=? AND outcome='pending'",[outcome,requestId,applicationId]);
 if(result.affectedRows!==1) throw new Error("Invalid submission state transition");
}
