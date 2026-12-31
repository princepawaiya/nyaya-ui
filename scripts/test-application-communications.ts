import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Module} from "node:module";
import {createServer,type Socket} from "node:net";
import {createInterface} from "node:readline";
import {syntheticSmtpEnabled,syntheticSmtpPort} from "../lib/synthetic-mail-isolation";
import type {VerifiedSession,Role} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
import {communicationEnabled,communicationOrigin,syntheticRecipient} from "../lib/communication-isolation";
import {openInvitation} from "../lib/invitation-profile";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};const original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
const digest=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
async function main(){
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33078",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci_invitation",SAMANJASYA_INVITATION_KEY:Buffer.alloc(32,7).toString("hex"),SAMANJASYA_INVITATIONS_ENABLED:"true",SAMANJASYA_COMMUNICATIONS_ENABLED:"true",SAMANJASYA_INVITATION_ORIGIN:"https://synthetic.example.invalid",SAMANJASYA_REVIEW_RECORDING_ENABLED:"true",SAMANJASYA_INSTITUTIONAL_DECISIONS_ENABLED:"true",SAMANJASYA_APPLICANT_TRACKING_ENABLED:"true"});
 assert.ok(communicationEnabled());assert.ok(communicationOrigin("https://synthetic.example.invalid"));assert.ok(!communicationOrigin("https://samanjasya-odr-empanelment.samanjasya.com"));assert.ok(!syntheticRecipient("test@example.com"));
 const {getPool}=await import("../lib/mysql-pool"),{persistTrackingReset}=await import("../lib/applicant-tracking-reset");
 const {communicationRegister,simulateCommunication,redeemIssuedAccess,allowRecoveryAttempt}=await import("../lib/application-communications");
 const {certificateAction,downloadCertificate}=await import("../lib/institutional-certificate");
 const {recordReview}=await import("../lib/review-records"),{recordInstitutionalDecision}=await import("../lib/institutional-decision");
 const pool=getPool();
 let captureServer:ReturnType<typeof createServer>|undefined;const sockets=new Set<Socket>();
 try{
  for(const sql of ["CREATE TABLE applicant_tracking(application_id CHAR(36) PRIMARY KEY,access_hash CHAR(64) NOT NULL)","CREATE TABLE applicant_recovery_factors(application_id CHAR(36) PRIMARY KEY)","CREATE TABLE applicant_access_resets(id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,application_id CHAR(36),officer_id CHAR(36),reason VARCHAR(500))"])await pool.query(sql);
  const sql=(await readFile("db/027_application_communications_mariadb.sql","utf8")).replace(/^--.*$/gm,"");
  for(let i=0;i<2;i++)for(const q of sql.split(";").map(x=>x.trim()).filter(Boolean))await pool.query(q);
  const [sentinelBefore]=await pool.query<RowDataPacket[]>("SELECT * FROM applications WHERE reference='SYNTHETIC-SENTINEL'");
  const session=async(role:Role):Promise<VerifiedSession>=>{const userId=randomUUID();await pool.execute("INSERT INTO admin_accounts VALUES(?,1,?)",[userId,"Synthetic "+role]);await pool.execute("INSERT INTO admin_roles VALUES(?,?)",[userId,role]);return {userId,roles:[role],active:true,mfaVerified:true,expiresAt:Date.now()+600000};};
  const registrar=await session("registrar"),admin=await session("super_admin"),officer=await session("scrutiny_officer");
  const make=async(email="mail@example.invalid",consent=true)=>{
   const id=randomUUID(),reference="SAM-2026-"+id.toUpperCase();
   await pool.execute("INSERT INTO applications(id,reference,applicant_data,status) VALUES(?,?,?,'received')",[id,reference,JSON.stringify({title:"Mr.",firstName:"Synthetic",lastName:"Mail",email,phone:"+919876543210",panel:"Bulk Arbitrator"})]);
   await pool.execute("INSERT INTO application_acceptances VALUES(?,?,?,?,?,?,?,?,?)",[id,"test-only","a".repeat(64),"privacy-test","b".repeat(64),1,1,1,consent?1:0]);return {id,reference};
  };
  const reset=async(id:string,code:string,rollback=false)=>{const c=await pool.getConnection();try{await c.beginTransaction();await c.execute("SELECT id FROM applications WHERE id=? FOR UPDATE",[id]);await persistTrackingReset(c,id,registrar.userId,"Synthetic verified identity",code);if(rollback)await c.rollback();else await c.commit();}catch(e){await c.rollback();throw e;}finally{c.release();}};
  const a=await make(),other=await make(),real=await make("test@example.com"),noConsent=await make("test@example.invalid",false);
  await pool.execute("INSERT INTO applicant_recovery_factors VALUES(?)",[a.id]);
  const code="AbCdEf123456";
  await reset(a.id,code);
  const [tracking]=await pool.execute<RowDataPacket[]>("SELECT access_hash FROM applicant_tracking WHERE application_id=?",[a.id]);assert.equal(tracking[0].access_hash,digest(code));
  const [factors]=await pool.execute<RowDataPacket[]>("SELECT * FROM applicant_recovery_factors WHERE application_id=?",[a.id]);assert.equal(factors.length,0);
  const latest=async()=>{const r=await communicationRegister(registrar,a.reference);const [last]=await pool.execute<RowDataPacket[]>("SELECT m.id FROM application_communications m JOIN application_communication_events e ON e.communication_id=m.id WHERE application_id=? AND e.event='queued' ORDER BY e.id DESC LIMIT 1",[a.id]);const m=r.messages.find(m=>m.id===last[0]?.id);assert.ok(m);const [rows]=await pool.execute<RowDataPacket[]>("SELECT encrypted_payload FROM application_communications WHERE id=?",[m.id]);const encrypted=Buffer.from(rows[0].encrypted_payload);const payload=openInvitation(encrypted,m.id+":communication") as {body:string;from:string;to:string};assert.equal(payload.from,"contact@samanjasya.com");assert.equal(payload.to,"mail@example.invalid");assert.ok(!payload.body.includes(code));assert.ok(!encrypted.includes(code));const token=payload.body.match(/#token=([A-Za-z0-9_-]{43})&reference=/)?.[1];assert.ok(token);return {m,token};};
  const first=await latest();assert.equal(first.m.recipient,"m***@example.invalid");assert.equal(first.m.state,"queued");
  assert.ok(!JSON.stringify(await communicationRegister(admin,a.reference)).includes(first.token));
  await assert.rejects(communicationRegister(officer,a.reference));
  await assert.rejects(simulateCommunication(admin,a.reference,first.m.id));
  await assert.rejects(redeemIssuedAccess(a.reference,first.token));
  assert.equal((await simulateCommunication(registrar,a.reference,first.m.id)).state,"simulated");
  await assert.rejects(simulateCommunication(registrar,a.reference,first.m.id));
  await assert.rejects(redeemIssuedAccess(other.reference,first.token));
  assert.equal((await redeemIssuedAccess(a.reference,first.token)).code,code);
  await assert.rejects(redeemIssuedAccess(a.reference,first.token));
  const [erased]=await pool.execute<RowDataPacket[]>("SELECT g.encrypted_code,m.encrypted_payload FROM application_communication_grants g JOIN application_communications m ON m.id=g.communication_id WHERE m.id=?",[first.m.id]);assert.equal(erased[0].encrypted_code,null);assert.equal(erased[0].encrypted_payload,null);
  await reset(a.id,"AbCdEf123457");const second=await latest();
  await reset(a.id,"AbCdEf123458");await assert.rejects(redeemIssuedAccess(a.reference,second.token));
  const third=await latest();await pool.execute("UPDATE application_communication_grants SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) WHERE communication_id=?",[third.m.id]);assert.equal((await simulateCommunication(registrar,a.reference,third.m.id)).state,"suppressed");
  await reset(real.id,code);await reset(noConsent.id,code);for(const x of [real,noConsent])assert.equal((await communicationRegister(registrar,x.reference)).messages[0].state,"suppressed");
  const before=await communicationRegister(registrar,a.reference);await reset(a.id,code,true);assert.deepEqual(await communicationRegister(registrar,a.reference),before);
  // Existing certificate flow on an ordinary applicant; preview cannot generate mail.
  const certApp=await make();
  await recordReview(registrar,certApp.reference,{kind:"eligibility",outcome:"eligible",rulesVersion:"test-only",reasons:"Synthetic eligibility"});
  await recordReview(registrar,certApp.reference,{kind:"assessment",outcome:"passed",rulesVersion:"test-only",authorityReference:"Synthetic assessment",reasons:"Synthetic pass",score:18,maximumScore:20});
  await recordReview(registrar,certApp.reference,{kind:"training",outcome:"completed",notes:"Synthetic completed",trainingReference:"Synthetic training",completedOn:new Date().toISOString().slice(0,10)});
  await recordInstitutionalDecision(registrar,certApp.reference,{outcome:"approved",reasonOption:"Assessment and training completed",comments:"Synthetic",conflictDeclaration:"No conflict identified",authorityBasis:"Registrar authorization",noConflict:true,panel:"Bulk Arbitrator"});
  const signatories=[{name:"Synthetic Registrar",title:"Registrar"},{name:"Synthetic Director",title:"Director"}];
  await certificateAction(registrar,certApp.reference,{action:"preview",signatories});
  assert.equal((await communicationRegister(registrar,certApp.reference)).messages.length,0);
  await certificateAction(registrar,certApp.reference,{action:"issue",signatories});
  await assert.rejects(certificateAction(registrar,certApp.reference,{action:"issue",signatories}));
  const pdf=await downloadCertificate(registrar,certApp.reference),issued=(await communicationRegister(registrar,certApp.reference)).messages[0];
  assert.equal(issued.attachmentSha256,digest(Buffer.from(pdf)));assert.equal(issued.kind,"certificate_issued");
  assert.equal((await simulateCommunication(registrar,certApp.reference,issued.id)).state,"simulated");
  await certificateAction(registrar,certApp.reference,{action:"revoke",reason:"Synthetic revocation"});
  await certificateAction(registrar,certApp.reference,{action:"reissue",reason:"Synthetic replacement",previousCertificate:issued.attachmentNumber,signatories});
  const replacement=(await communicationRegister(registrar,certApp.reference)).messages.find(m=>m.kind==="certificate_reissued")!;
  assert.ok(replacement);assert.notEqual(replacement.attachmentNumber,issued.attachmentNumber);
  await certificateAction(registrar,certApp.reference,{action:"revoke",reason:"Synthetic revocation"});
  assert.equal((await simulateCommunication(registrar,certApp.reference,replacement.id)).state,"suppressed");
  const [history]=await pool.execute<RowDataPacket[]>("SELECT pdf FROM institutional_certificate_history WHERE certificate_number=?",[issued.attachmentNumber]);assert.equal(digest(Buffer.from(history[0].pdf)),issued.attachmentSha256);
  const now=Date.now,stamp=now();Date.now=()=>stamp;try{for(let i=0;i<30;i++)assert.ok(await allowRecoveryAttempt());assert.ok(!await allowRecoveryAttempt());}finally{Date.now=now;}
  // Batch 9: real SMTP protocol and MIME through a memory-only local sink; no relay.
  const migration=(await readFile("db/030_synthetic_mail_delivery_mariadb.sql","utf8")).replace(/^--.*$/gm,"");
  for(let i=0;i<2;i++)for(const q of migration.split(";").map(s=>s.trim()).filter(Boolean))await pool.query(q);
  const {dispatchSyntheticBatch}=await import("../lib/application-communications");
  const {syntheticMime,transmitSyntheticMail}=await import("../lib/synthetic-smtp");
  await assert.rejects(dispatchSyntheticBatch(),/disabled/);
  process.env.SAMANJASYA_SYNTHETIC_SMTP_ENABLED="true";assert.ok(syntheticSmtpEnabled());
  const testMail={id:randomUUID(),to:"test@example.invalid",subject:"Test",body:"Synthetic body"};
  process.env.SAMANJASYA_INVITATION_ORIGIN="https://samanjasya-odr-empanelment.samanjasya.com";
  await assert.rejects(transmitSyntheticMail(testMail),/unavailable/);
  process.env.SAMANJASYA_INVITATION_ORIGIN="https://synthetic.example.invalid";
  assert.throws(()=>syntheticMime({...testMail,to:"test@example.com"}));
  assert.throws(()=>syntheticMime({...testMail,to:"test@example.invalid\r\nBcc:evil@example.com"}));
  assert.throws(()=>syntheticMime({...testMail,subject:"Test\r\nBcc: evil@example.com"}));
  assert.throws(()=>syntheticMime({...testMail,pdf:Buffer.from("%PDF-test"),sha256:"wrong"}));
  const captured:{from:string;to:string;mime:string}[]=[];let dropAfterData=false;
  captureServer=createServer(socket=>{
   sockets.add(socket);socket.once("close",()=>sockets.delete(socket));socket.on("error",()=>{});
   let from="",to="",data=false;const lines:string[]=[];
   socket.write("220 SAMANJASYA-SYNTHETIC-CAPTURE\r\n");
   const rl=createInterface({input:socket,crlfDelay:Infinity});
   rl.on("line",line=>{
    if(data){
     if(line==="."){captured.push({from,to,mime:lines.join("\r\n")});data=false;if(dropAfterData){socket.destroy();return;}socket.write("250 Captured locally\r\n");}
     else lines.push(line.startsWith("..")?line.slice(1):line);
     return;
    }
    if(line==="EHLO synthetic.example.invalid")socket.write("250-Synthetic\r\n250 OK\r\n");
    else if(line.startsWith("MAIL FROM:<")){from=line.slice(11,-1);socket.write("250 OK\r\n");}
    else if(line.startsWith("RCPT TO:<")){to=line.slice(9,-1);if(!syntheticRecipient(to)){socket.write("550 Denied\r\n");return;}socket.write("250 OK\r\n");}
    else if(line==="DATA"){data=true;socket.write("354 End with dot\r\n");}
    else if(line==="QUIT"){socket.end("221 Closed\r\n");}
    else socket.write("500 Unknown\r\n");
   });
  });
  await new Promise<void>((resolve,reject)=>{captureServer!.once("error",reject);captureServer!.listen(syntheticSmtpPort,"127.0.0.1",resolve);});
  // Transactional reset queues automatically; simultaneous dispatchers cannot send twice.
  const smtpApp=await make();await reset(smtpApp.id,code);
  const queued=(await communicationRegister(registrar,smtpApp.reference)).messages[0];
  await assert.rejects(simulateCommunication(registrar,smtpApp.reference,queued.id),/transport-managed/);
  const result=await Promise.all([dispatchSyntheticBatch(),dispatchSyntheticBatch()]);
  assert.equal(result.reduce((n,x)=>n+x.accepted,0),1);assert.equal(captured.length,1);
  assert.equal(captured[0].from,"contact@samanjasya.com");assert.equal(captured[0].to,"mail@example.invalid");
  const mail=captured[0].mime,body=Buffer.from(mail.split("\r\n\r\n")[1].replace(/\s/g,""),"base64").toString();
  assert.ok(body.includes(smtpApp.reference));assert.ok(!body.includes(code));
  const link=body.match(/#token=([A-Za-z0-9_-]{43})&reference=/)?.[1];assert.ok(link);
  assert.equal((await redeemIssuedAccess(smtpApp.reference,link)).code,code);
  await assert.rejects(redeemIssuedAccess(smtpApp.reference,link));
  const sent=(await communicationRegister(registrar,smtpApp.reference)).messages[0];assert.equal(sent.deliveryState,"accepted");assert.equal(sent.state,"simulated");assert.ok(sent.events.some(e=>e.reason==="loopback_smtp_accepted"));assert.ok(!JSON.stringify(sent).includes(link));
  // Generate and capture an actual issued PDF from the unchanged certificate workflow.
  const smtpCert=await make();
  await recordReview(registrar,smtpCert.reference,{kind:"eligibility",outcome:"eligible",rulesVersion:"test-only",reasons:"Synthetic eligibility"});
  await recordReview(registrar,smtpCert.reference,{kind:"assessment",outcome:"passed",rulesVersion:"test-only",authorityReference:"Synthetic assessment",reasons:"Synthetic pass",score:18,maximumScore:20});
  await recordReview(registrar,smtpCert.reference,{kind:"training",outcome:"completed",notes:"Synthetic completed",trainingReference:"Synthetic training",completedOn:new Date().toISOString().slice(0,10)});
  await recordInstitutionalDecision(registrar,smtpCert.reference,{outcome:"approved",reasonOption:"Assessment and training completed",comments:"Synthetic",conflictDeclaration:"No conflict identified",authorityBasis:"Registrar authorization",noConflict:true,panel:"Bulk Arbitrator"});
  await certificateAction(registrar,smtpCert.reference,{action:"issue",signatories});
  const output=Buffer.from(await downloadCertificate(registrar,smtpCert.reference));
  assert.equal((await dispatchSyntheticBatch()).accepted,1);
  const mime=captured[1].mime,boundary=mime.match(/boundary="([^"]+)"/)?.[1];assert.ok(boundary);
  const part=mime.split("--"+boundary).find(x=>x.includes("Content-Type: application/pdf"));assert.ok(part);
  const attachment=Buffer.from(part.split("\r\n\r\n")[1].replace(/\s/g,""),"base64");
  assert.deepEqual(attachment,output);assert.equal((await communicationRegister(registrar,smtpCert.reference)).messages[0].attachmentSha256,digest(output));
  // Revocation before dispatch suppresses queued replacement; no stale certificate escapes.
  const firstCert=(await communicationRegister(registrar,smtpCert.reference)).messages[0];
  await certificateAction(registrar,smtpCert.reference,{action:"revoke",reason:"Synthetic revocation"});
  await certificateAction(registrar,smtpCert.reference,{action:"reissue",reason:"Synthetic replacement",previousCertificate:firstCert.attachmentNumber,signatories});
  await certificateAction(registrar,smtpCert.reference,{action:"revoke",reason:"Synthetic revocation"});
  assert.equal((await dispatchSyntheticBatch()).suppressed,1);assert.equal(captured.length,2);
  // Simulate lost final response after DATA: never retry even though sink received bytes.
  const uncertain=await make();await reset(uncertain.id,code);dropAfterData=true;
  assert.equal((await dispatchSyntheticBatch()).uncertain,1);dropAfterData=false;assert.equal(captured.length,3);
  const uncertainMail=(await communicationRegister(registrar,uncertain.reference)).messages[0];assert.equal(uncertainMail.deliveryState,"uncertain");assert.equal(uncertainMail.state,"suppressed");
  assert.equal((await dispatchSyntheticBatch()).accepted,0);assert.equal(captured.length,3);
  // An interrupted durable claim cannot be bypassed by disabling SMTP or manually simulating.
  const interrupted=await make();await reset(interrupted.id,code);const interruptedMail=(await communicationRegister(registrar,interrupted.reference)).messages[0];
  await pool.execute("INSERT INTO application_communication_deliveries(communication_id,state) VALUES(?,'claimed')",[interruptedMail.id]);
  assert.equal((await dispatchSyntheticBatch()).accepted,0);assert.equal(captured.length,3);
  process.env.SAMANJASYA_SYNTHETIC_SMTP_ENABLED="false";
  await assert.rejects(simulateCommunication(registrar,interrupted.reference,interruptedMail.id),/transport-managed/);
  assert.equal((await communicationRegister(registrar,interrupted.reference)).messages[0].deliveryState,"claimed");
  console.log("PASS: loopback SMTP MIME, exact PDF attachment, single-use reset, concurrency, revoked certificate suppression, uncertain DATA acknowledgement and durable claim protection.");
  process.env.SAMANJASYA_COMMUNICATIONS_ENABLED="false";assert.ok(!communicationEnabled());await reset(a.id,code);await assert.rejects(communicationRegister(registrar,a.reference));
  const [sentinelAfter]=await pool.query<RowDataPacket[]>("SELECT * FROM applications WHERE reference='SYNTHETIC-SENTINEL'");assert.deepEqual(sentinelAfter,sentinelBefore);
  console.log("PASS: transactional communication queue, synthetic-only delivery, RBAC, single-use recovery, supersession, rollback, certificate integrity, legacy preservation.");
 }finally{for(const socket of sockets)socket.destroy();if(captureServer)await new Promise<void>(resolve=>captureServer!.close(()=>resolve()));await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
