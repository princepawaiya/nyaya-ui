import type {PoolConnection, RowDataPacket, ResultSetHeader} from "mysql2/promise";
import {scorePaper, type Paper} from "./assessment-engine";
import {getPool} from "./mysql-pool";

export type Attempt = RowDataPacket & {id:string; application_id:string; authorized_by:string; rules_version:string; state:string; paper_json:Paper|string; answers_json:Record<string,number>|string|null};
export const paperOf=(a:Attempt):Paper=>typeof a.paper_json==="string"?JSON.parse(a.paper_json):a.paper_json;
export const answersOf=(a:Attempt):Record<string,number>=>typeof a.answers_json==="string"?JSON.parse(a.answers_json):a.answers_json??{};

// Caller holds the application row, then the attempt row, in one transaction.
// A database-clock predicate makes late writes impossible even after a lock wait.
export async function finalizeAttempt(c:PoolConnection,a:Attempt,answers:Record<string,number>,expired:boolean){
 const result=scorePaper(paperOf(a),answers);
 const [updated]=await c.execute<ResultSetHeader>(`UPDATE official_assessment_attempts SET state=?,submitted_at=UTC_TIMESTAMP(3),answers_json=?,score=? WHERE id=? AND state='started' AND expires_at${expired?"<=":">"}UTC_TIMESTAMP(3)`,[expired?"expired":"submitted",JSON.stringify(answers),result.score,a.id]);
 if(updated.affectedRows!==1)return false;
 const [record]=await c.execute<ResultSetHeader>("INSERT INTO application_assessment_records(application_id,officer_id,outcome,reasons,rules_version,authority_reference,score,maximum_score) VALUES(?,?,?,?,?,?,?,?)",[a.application_id,a.authorized_by,result.outcome,expired?"Automatically scored saved answers at official assessment timeout":"Automatically scored official assessment under Registrar authorization",a.rules_version,"Official attempt "+a.id,result.score,result.maximumScore]);
 await c.execute("UPDATE official_assessment_attempts SET assessment_record_id=? WHERE id=?",[record.insertId,a.id]);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[a.application_id,a.authorized_by,expired?"official_assessment_timeout_scored":"official_assessment_scored"]);
 return true;
}

// Run from the private scheduled command, including when no browser is open.
export async function scoreExpiredAttempts(){
 if(process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true")return 0;
 const pool=getPool();
 const [due]=await pool.query<RowDataPacket[]>("SELECT id,application_id FROM official_assessment_attempts WHERE state='started' AND expires_at<=UTC_TIMESTAMP(3) ORDER BY expires_at LIMIT 100");
 let scored=0;
 for(const row of due){
  const c=await pool.getConnection();
  try{
   await c.beginTransaction();
   await c.execute("SELECT id FROM applications WHERE id=? FOR UPDATE",[row.application_id]);
   const [rows]=await c.execute<Attempt[]>("SELECT * FROM official_assessment_attempts WHERE id=? FOR UPDATE",[row.id]);
   if(rows[0]?.state==="started"&&await finalizeAttempt(c,rows[0],answersOf(rows[0]),true))scored++;
   await c.commit();
  }catch(e){await c.rollback();throw e;}finally{c.release();}
 }
 return scored;
}
