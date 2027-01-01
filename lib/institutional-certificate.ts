import "server-only";
import {randomUUID} from "node:crypto";
import {empanelmentNumber} from "./empanelment-number";
import {renderEmpanelmentCertificate} from "./certificate-layout";
import {communicationEnabled} from "./communication-isolation";
import {v4InstitutionalGuardsRequired} from "./invitation-isolation";
import {getPool} from "./mysql-pool";
import {requirePermission,type VerifiedSession} from "./admin-authorization";
import {validateSignatories} from "./institutional-options";
import type {RowDataPacket} from "mysql2";

const validate=(session:VerifiedSession,reference:string)=>{
 if(process.env.SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED!=="true"||!/^SAM-[0-9]{4}-(?:[0-9a-f-]{36}|[A-Z0-9]{1,24}-[0-9]{3,12})$/i.test(reference))throw Error("Unavailable");
 return requirePermission(session,"certificates.issue");
};
export async function certificateAction(session:VerifiedSession,reference:string,input:Record<string,unknown>){
 const actor=validate(session,reference);
 if(input.action!=="issue"&&input.action!=="revoke"&&input.action!=="preview"&&input.action!=="reissue")throw Error("Invalid action");
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id,applicant_data FROM applications WHERE reference=? FOR UPDATE",[reference]);const app=apps[0];if(!app)throw Error("Unavailable");
  if(v4InstitutionalGuardsRequired())await (await import("./application-corrections")).guardCorrectionProgress(c,String(app.id));
 const [decisions]=await c.execute<RowDataPacket[]>("SELECT id,officer_id,outcome,panel,panel_number,authority_reference,DATE_FORMAT(starts_on,'%Y-%m-%d') AS start_date,DATE_FORMAT(ends_on,'%Y-%m-%d') AS end_date FROM institutional_decisions WHERE application_id=? ORDER BY id DESC LIMIT 1",[app.id]);const d=decisions[0];
 if(!d||d.outcome!=="approved")throw Error("Approved decision required");
 const [certs]=await c.execute<RowDataPacket[]>("SELECT certificate_number,revoked_at FROM institutional_certificates WHERE application_id=?",[app.id]);
 if(input.action==="issue"||input.action==="preview"||input.action==="reissue"){
 if(v4InstitutionalGuardsRequired())await (await import("./invitation-handover")).guardInvitationHandover(c,session,String(app.id),{kind:"certificate"});
 const previous=certs[0],reissue=input.action==="reissue";
 if(input.action==="issue"&&previous||input.action==="preview"&&previous&&!previous.revoked_at||reissue&&(!previous||!previous.revoked_at))throw Error("Invalid certificate state");
 const reason=input.reason;
 if(reissue&&(typeof reason!=="string"||!reason.trim()||reason.length>1000||input.previousCertificate!==previous.certificate_number))throw Error("Reissuance reason and current revoked certificate required");
 const signatories=validateSignatories(input.signatories);
 const today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
 if(today<d.start_date||today>d.end_date)throw Error("Tenure inactive");
 const data=typeof app.applicant_data==="string"?JSON.parse(app.applicant_data):app.applicant_data;
 const name=[data?.title,data?.firstName,data?.lastName].filter(v=>typeof v==="string").join(" ").trim();
 if(!name||name.length>200)throw Error("Applicant name unavailable");
 const id=randomUUID();
 const pdf=Buffer.from(await renderEmpanelmentCertificate({name,empanelmentNo:empanelmentNumber(reference)??undefined,panel:String(d.panel),panelNumber:String(d.panel_number),certificateNumber:input.action==="preview"?"NOT ISSUED":id,preview:input.action==="preview",startDate:d.start_date,endDate:d.end_date,signatories}));
 if(input.action==="preview"){await c.rollback();return pdf;}
 if(reissue){
 const [history]=await c.execute<import("mysql2").ResultSetHeader>("INSERT INTO institutional_certificate_history(certificate_number,application_id,decision_id,issuer_id,pdf,signatories,issued_at,revoked_at,revocation_reason,replacement_number,reissued_by,reissue_reason) SELECT certificate_number,application_id,decision_id,issuer_id,pdf,signatories,issued_at,revoked_at,revocation_reason,?,?,? FROM institutional_certificates WHERE application_id=? AND certificate_number=? AND revoked_at IS NOT NULL",[id,actor,String(reason).trim(),app.id,previous.certificate_number]);
 if(history.affectedRows!==1)throw Error("History preservation failed");
 await c.execute("DELETE FROM institutional_certificates WHERE application_id=? AND certificate_number=? AND revoked_at IS NOT NULL",[app.id,previous.certificate_number]);
 }
 await c.execute("INSERT INTO institutional_certificates(application_id,decision_id,issuer_id,certificate_number,pdf,signatories) VALUES(?,?,?,?,?,?)",[app.id,d.id,actor,id,pdf,JSON.stringify(signatories)]);
 if(communicationEnabled())await (await import("./application-communications")).enqueueCertificateNotice(c,String(app.id),actor,id,pdf,reissue);
 }else{
 const reason=input.reason;if(typeof reason!=="string"||!reason.trim()||reason.length>1000||!certs.length||certs[0].revoked_at)throw Error("Invalid revocation");
 await c.execute("UPDATE institutional_certificates SET revoked_at=UTC_TIMESTAMP(3),revocation_reason=? WHERE application_id=?",[reason.trim(),app.id]);
 }
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,?)",[app.id,actor,"institutional_certificate_"+input.action]);
 await c.commit();
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
export async function downloadCertificate(session:VerifiedSession,reference:string){
 const actor=validate(session,reference);
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();
 const [apps]=await c.execute<RowDataPacket[]>("SELECT id FROM applications WHERE reference=? FOR UPDATE",[reference]);if(!apps.length)throw Error("Unavailable");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT c.pdf FROM institutional_certificates c JOIN institutional_decisions d ON d.id=c.decision_id AND d.application_id=c.application_id WHERE c.application_id=? AND c.revoked_at IS NULL AND d.outcome='approved' AND DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 330 MINUTE)) BETWEEN d.starts_on AND d.ends_on",[apps[0].id]);if(!rows.length)throw Error("Unavailable");
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,?,'institutional_certificate_download')",[apps[0].id,actor]);
 await c.commit();return new Uint8Array(rows[0].pdf);
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
