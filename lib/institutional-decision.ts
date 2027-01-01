import "server-only";
import {randomUUID} from "node:crypto";
import {v4InstitutionalGuardsRequired} from "./invitation-isolation";
import {getPool} from "./mysql-pool";
import {requirePermission,type VerifiedSession} from "./admin-authorization";
import {structuredDecision} from "./institutional-options";
import type {RowDataPacket} from "mysql2";

export const panels=["Bulk Arbitrator","Arbitrator above 15 years professional experience","Arbitrator less than 15 years","Mediator"] as const;
const required=(v:unknown,n:number)=>{if(typeof v!=="string"||!v.trim()||v.length>n)throw Error("Invalid field");return v.trim();};
export async function recordInstitutionalDecision(session:VerifiedSession,reference:string,input:Record<string,unknown>){
 if(process.env.SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED!=="true"||!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(reference))throw Error("Unavailable");
 const actor=requirePermission(session,"decisions.record");
 const role=input.authorityBasis==="Super Admin authorization"&&session.roles.includes("super_admin")?"super_admin":input.authorityBasis==="Registrar authorization"&&session.roles.includes("registrar")?"registrar":session.roles.includes("registrar")?"registrar":session.roles.includes("super_admin")?"super_admin":null;
 if(!role)throw Error("Final approval authority required");
 const structured=structuredDecision(input,role);
 const outcome=required(input.outcome,20),reasons=required(structured.reasons,4000),conflict=required(input.conflictDeclaration,1000),quorum=required(structured.quorumReference,255);
 if(!["approved","rejected","deferred"].includes(outcome)||input.noConflict!==true)throw Error("Invalid decision");
 const c=await getPool().getConnection();
 try{
  await c.beginTransaction();
  const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);
  const app=apps[0];if(!app)throw Error("Unavailable");
  if(v4InstitutionalGuardsRequired())await (await import("./application-corrections")).guardCorrectionProgress(c,String(app.id));
  const [assignments]=await c.execute<RowDataPacket[]>("SELECT authority_reference FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[app.id,actor]);
  const authority=assignments[0]?.authority_reference??quorum;
  const [prior]=await c.execute<RowDataPacket[]>("SELECT outcome FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
  if(prior.length&&prior[0].outcome!=="deferred")throw Error("Final decision already exists");
  const [attempts]=await c.execute<RowDataPacket[]>("SELECT state FROM official_assessment_attempts WHERE application_id=? AND state IN ('authorized','started') LIMIT 1",[app.id]);
  if(attempts.length)throw Error("Official assessment workflow locked");
  let panel:string|null=null,number:string|null=null,start:string|null=null,end:string|null=null;
  if(outcome==="approved"){
   if(v4InstitutionalGuardsRequired())await (await import("./invitation-handover")).guardInvitationHandover(c,session,String(app.id),{kind:"decision",panel:input.panel});
   const [e]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
   const [a]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_assessment_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
   const [t]=await c.execute<RowDataPacket[]>("SELECT outcome FROM application_training_records WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);
   if(e[0]?.outcome!=="eligible"||!["passed","exempted"].includes(a[0]?.outcome)||t[0]?.outcome!=="completed")throw Error("Prerequisites incomplete");
   panel=required(input.panel,255);if(!panels.some(p=>p===panel))throw Error("Invalid panel");
   const [dates]=await c.query<RowDataPacket[]>("SELECT DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 330 MINUTE),'%Y-%m-%d') AS start_date,DATE_FORMAT(DATE_SUB(DATE_ADD(DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 330 MINUTE)), INTERVAL 1 YEAR), INTERVAL 1 DAY),'%Y-%m-%d') AS end_date");
   start=String(dates[0].start_date);end=String(dates[0].end_date);
   number="SAM-P-"+randomUUID();
  }
  const [officers]=await c.execute<RowDataPacket[]>("SELECT display_name FROM admin_accounts WHERE id=?",[actor]);
  if(!officers[0]?.display_name)throw Error("Approver identity unavailable");
  await c.execute("INSERT INTO institutional_decisions(application_id,officer_id,outcome,authority_reference,reasons,conflict_declaration,quorum_reference,panel,panel_number,starts_on,ends_on,approver_role,approver_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",[app.id,actor,outcome,authority,reasons,conflict,quorum,panel,number,start,end,role,officers[0].display_name]);
  await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[app.id,actor,"institutional_"+outcome]);
  await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}

