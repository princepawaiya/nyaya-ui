import "server-only";
import {getPool} from "./mysql-pool";
import {requirePermission,type VerifiedSession} from "./admin-authorization";
import {purgeApplicationDocuments} from "./private-document-storage";
import type {RowDataPacket} from "mysql2";
const referencePattern=/^SAM-[0-9]{4}-[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
function actorFor(s:VerifiedSession){
 if(process.env.SAMANJASYA_REJECTED_PURGE_ENABLED!=="true"||!s.roles.includes("super_admin"))throw Error("Unavailable");
 return requirePermission(s,"users.manage");
}
export function retentionDays(){
 const raw=process.env.SAMANJASYA_REJECTED_RETENTION_DAYS;
 if(!raw||!/^\d{1,4}$/.test(raw)||Number(raw)<1)throw Error("Retention policy not configured");
 return Number(raw);
}
export async function purgeRejected(session:VerifiedSession,references:string[],confirmation:unknown,retentionConfirmed:unknown,reason:unknown){
 const actor=actorFor(session),days=retentionDays();
 if(!Array.isArray(references)||!references.length||references.length>25||new Set(references).size!==references.length||references.some(r=>typeof r!=="string"||!referencePattern.test(r))||confirmation!=="PERMANENTLY DELETE"||retentionConfirmed!==true)throw Error("Invalid purge request");
 if(typeof reason!=="string"||!reason.trim()||reason.length>1000)throw Error("Deletion reason required");
 const ids:string[]=[],names=new Map<string,string>();
 const c=await getPool().getConnection();
 try{
  await c.beginTransaction();
  for(const ref of [...references].sort()){
   const [apps]=await c.execute<RowDataPacket[]>("SELECT id,applicant_data,created_at<=TIMESTAMPADD(DAY,-?,UTC_TIMESTAMP(3)) AS old_enough FROM applications WHERE reference=? FOR UPDATE",[days,ref]);const id=apps[0]?.id;if(!id)throw Error("Application unavailable");
   const [decisions]=await c.execute<RowDataPacket[]>("SELECT outcome,recorded_at<=TIMESTAMPADD(DAY,-?,UTC_TIMESTAMP(3)) AS old_enough FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE",[days,id]);
   if(!Number(decisions[0]?.old_enough??apps[0].old_enough))throw Error("Not eligible for deletion");
   const [guards]=await c.execute<RowDataPacket[]>("SELECT EXISTS(SELECT 1 FROM rejected_purge_holds WHERE application_id=?) AS held,EXISTS(SELECT 1 FROM official_assessment_attempts WHERE application_id=? AND state IN ('authorized','started')) AS active_exam,EXISTS(SELECT 1 FROM submission_requests WHERE application_id=? AND outcome<>'committed') AS pending_submission",[id,id,id]);
   if(Object.values(guards[0]).some(v=>Number(v)===1))throw Error("Protected record");
   const data=typeof apps[0].applicant_data==="string"?JSON.parse(apps[0].applicant_data):apps[0].applicant_data;
   const name=[data?.title,data?.firstName,data?.lastName].filter(v=>typeof v==="string"&&v.trim()).join(" ").trim();if(!name||name.length>300)throw Error("Applicant name unavailable");names.set(String(id),name);ids.push(String(id));
  }
  for(const id of ids){
   await c.execute("INSERT INTO rejected_purge_jobs(application_id) VALUES(?)",[id]);
   await c.execute("DELETE v FROM document_verifications v JOIN application_documents d ON d.id=v.document_id WHERE d.application_id=?",[id]);
   for(const table of ["institutional_certificates","official_assessment_attempts","application_assessment_records","application_training_records","application_eligibility_reviews","application_scrutiny","applicant_observations","applicant_access_resets","applicant_recovery_factors","applicant_tracking","application_revisions","institutional_authorities","institutional_decisions","application_documents","application_acceptances","application_audit"]){
    await c.execute("DELETE FROM "+table+" WHERE application_id=?",[id]);
   }
   await c.execute("DELETE FROM applicant_drafts WHERE application_reference=(SELECT reference FROM applications WHERE id=?)",[id]);
   // Keep the non-identifying idempotency reservation to prevent replay of a completed submission.
   await c.execute("UPDATE submission_requests SET application_id=NULL WHERE application_id=?",[id]);
   await c.execute("DELETE FROM applications WHERE id=?",[id]);
   await c.execute("INSERT INTO deleted_applicants(applicant_name,deleted_at,reason) VALUES(?,UTC_TIMESTAMP(3),?)",[names.get(id)!,reason.trim()]);
   await c.execute("INSERT INTO rejected_purge_audit(officer_id,event_type) VALUES(?,'database_deleted')",[actor]);
  }
  await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
 const storage=await finishRejectedPurge(session,ids);
 return {deleted:ids.length,storagePending:ids.length-storage.completed};
}
export async function finishRejectedPurge(session:VerifiedSession,ids?:string[]){
 const actor=actorFor(session);
 const [jobs]=ids?.length?await getPool().execute<RowDataPacket[]>("SELECT application_id FROM rejected_purge_jobs WHERE application_id IN ("+ids.map(()=>"?").join(",")+")",ids):await getPool().query<RowDataPacket[]>("SELECT application_id FROM rejected_purge_jobs ORDER BY created_at LIMIT 25");
 let completed=0;
 for(const job of jobs){
  const id=String(job.application_id);if(ids&&!ids.includes(id))continue;
  const c=await getPool().getConnection();
  try{
   await c.beginTransaction();
   const [locked]=await c.execute<RowDataPacket[]>("SELECT application_id FROM rejected_purge_jobs WHERE application_id=? FOR UPDATE",[id]);
   if(!locked.length){await c.rollback();continue;}
   const [live]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE id=?",[id]);if(live.length)throw Error("Application still exists");
   await purgeApplicationDocuments(id);
   await c.execute("DELETE FROM rejected_purge_jobs WHERE application_id=?",[id]);
   await c.execute("INSERT INTO rejected_purge_audit(officer_id,event_type) VALUES(?,'storage_deleted')",[actor]);
   await c.commit();completed++;
  }catch{await c.rollback();}finally{c.release();}
 }
 return {completed};
}
