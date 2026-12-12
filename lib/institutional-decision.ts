import "server-only";
import {randomUUID} from "node:crypto";
import {getPool} from "./mysql-pool";
import {requirePermission,type VerifiedSession} from "./admin-authorization";
import type {RowDataPacket} from "mysql2";

export const panels=["Arbitrator above 15 years professional experience","Arbitrator less than 15 years","Mediator"] as const;
const required=(v:unknown,n:number)=>{if(typeof v!=="string"||!v.trim()||v.length>n)throw Error("Invalid field");return v.trim();};
const date=(v:unknown)=>{const s=required(v,10),d=new Date(s+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error("Invalid date");return s;};
export async function recordInstitutionalDecision(session:VerifiedSession,reference:string,input:Record<string,unknown>){
 if(process.env.SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED!=="true"||!/^SAM-[0-9]{4}-[0-9a-f-]{36}$/i.test(reference))throw Error("Unavailable");
 const actor=requirePermission(session,"decisions.record");
 const outcome=required(input.outcome,20),reasons=required(input.reasons,4000),conflict=required(input.conflictDeclaration,1000),quorum=required(input.quorumReference,255);
 if(!["approved","rejected","deferred"].includes(outcome)||input.noConflict!==true)throw Error("Invalid decision");
 const c=await getPool().getConnection();
 try{
  await c.beginTransaction();
  const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);
  const app=apps[0];if(!app)throw Error("Unavailable");
  const [assignments]=await c.execute<RowDataPacket[]>("SELECT authority_reference FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[app.id,actor]);
  if(!assignments.length)throw Error("Assignment required");
  const [prior]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
  if(prior.length&&prior[0].outcome!=="deferred")throw Error("Final decision already exists");
  const [attempts]=await c.execute<RowDataPacket[]>("SELECT state FROM official_assessment_attempts WHERE application_id=? AND state IN ('authorized','started') LIMIT 1",[app.id]);
  if(attempts.length)throw Error("Official assessment workflow locked");
  let panel:string|null=null,number:string|null=null,start:string|null=null,end:string|null=null;
  if(outcome==="approved"){
   const [e]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
   const [a]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
   const [t]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_training_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
   if(e[0]?.outcome!=="eligible"||!["passed","exempted"].includes(a[0]?.outcome)||t[0]?.outcome!=="completed")throw Error("Prerequisites incomplete");
   panel=required(input.panel,255);if(!panels.some(p=>p===panel))throw Error("Invalid panel");
   start=date(input.startsOn);end=date(input.endsOn);if(end<=start)throw Error("Invalid tenure");
   number="SAM-P-"+randomUUID();
  }
  await c.execute("INSERT INTO institutional_decisions(application_id,officer_id,outcome,authority_reference,reasons,conflict_declaration,quorum_reference,panel,panel_number,starts_on,ends_on) VALUES(?,?,?,?,?,?,?,?,?,?,?)",[app.id,actor,outcome,assignments[0].authority_reference,reasons,conflict,quorum,panel,number,start,end]);
  await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[app.id,actor,"institutional_"+outcome]);
  await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}

