import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Module} from "node:module";
import type {Role,VerifiedSession} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown},original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
async function main(){
 if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REF!=="refs/heads/empanelment-v4.1-staging")throw Error("Disposable CI only");
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33078",DB_NAME:"sam_ci_invitation",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",SAMANJASYA_ADMIN_LOGIN_ENABLED:"true",SAMANJASYA_V41_MAIL_MODE:"synthetic",SAMANJASYA_INVITATION_ORIGIN:"https://synthetic.example.invalid",SAMANJASYA_V41_PAYLOAD_KEY:randomBytes(32).toString("hex"),SAMANJASYA_V41_OTP_KEY:randomBytes(32).toString("hex"),SAMANJASYA_V41_LOOKUP_KEY:randomBytes(32).toString("hex")});
 const {getPool}=await import("../lib/mysql-pool"),store=await import("../lib/v41-mail-store"),{openMail}=await import("../lib/v41-mail-vault");
 const pool=getPool();
 try{
  const [before]=await pool.query<RowDataPacket[]>("SELECT * FROM applications WHERE reference='SYNTHETIC-SENTINEL'");
  const sql=(await readFile("db/production-v41/036_email_foundation_mariadb.sql","utf8")).replace(/^--.*$/gm,"").split(";").map(x=>x.trim()).filter(Boolean);
  for(let i=0;i<2;i++)for(const q of sql){assert.match(q,/^CREATE TABLE IF NOT EXISTS v41_/);await pool.query(q);}
  const session=async(role:Role):Promise<VerifiedSession>=>{const userId=randomUUID();await pool.execute("INSERT INTO admin_accounts VALUES(?,1,?)",[userId,"Synthetic V4.1 "+role]);await pool.execute("INSERT INTO admin_roles VALUES(?,?)",[userId,role]);return {userId,roles:[role],active:true,mfaVerified:true,expiresAt:Date.now()+600000};};
  const admin=await session("super_admin"),registrar=await session("registrar"),officer=await session("scrutiny_officer"),other=await session("registrar");
  const make=async(email:string,consent=true)=>{const id=randomUUID();await pool.execute("INSERT INTO applications(id,reference,applicant_data,status) VALUES(?,?,?,'received')",[id,"SAM-2026-"+id.toUpperCase(),JSON.stringify({firstName:"Synthetic",lastName:"V41",email})]);await pool.execute("INSERT INTO application_acceptances VALUES(?,?,?,?,?,?,?,?,?)",[id,"test-only","a".repeat(64),"privacy-test","b".repeat(64),1,1,1,consent?1:0]);return id;};
  const a=await make("fixture-a@example.invalid"),b=await make("fixture-b@example.invalid"),real=await make("real@example.com"),noConsent=await make("no-consent@example.invalid",false);
  await assert.rejects(store.configureSyntheticSender(registrar,{address:"empanelment@example.invalid",authorization:"contact@example.invalid",defaultSender:true}));
  await assert.rejects(store.configureSyntheticSender(admin,{address:"real@example.com",authorization:"contact@example.invalid",defaultSender:true}));
  const sender=await store.configureSyntheticSender(admin,{address:"empanelment@example.invalid",authorization:"contact@example.invalid",defaultSender:true});
  const grant={senderId:sender.id,individual:true,bulk:true,attachments:false};
  await store.setSyntheticGrant(admin,{...grant,role:"registrar"});
  await store.setSyntheticGrant(admin,{...grant,role:"scrutiny_officer"});
  const draft=await store.draftSyntheticUpdate(registrar,{senderId:sender.id,applicationId:a,reason:"general"});assert.equal(draft.recipient,"f***@example.invalid");
  for(const app of [real,noConsent])await assert.rejects(store.draftSyntheticUpdate(registrar,{senderId:sender.id,applicationId:app,reason:"general"}));
  await assert.rejects(store.draftSyntheticUpdate(officer,{senderId:sender.id,applicationId:a,reason:"general"}));
  const input={senderId:sender.id,reason:"general",messages:[a,b].map(applicationId=>({applicationId,subject:"Synthetic update",body:"Synthetic details"}))};
  const op=await store.requestSyntheticOtp(registrar,input);
  assert.equal(op.recipients,2);assert.ok(!JSON.stringify(op).includes("otp_digest"));
  const [challenge]=await pool.execute<RowDataPacket[]>("SELECT id,encrypted_payload FROM v41_mail_outbox WHERE operation_id=?",[op.id]);
  const code=openMail<{body:string}>(Buffer.from(challenge[0].encrypted_payload),challenge[0].id+":outbox").body.match(/Authorization code: (\d{6})/)![1];
  assert.equal((await store.authorizeSyntheticUpdate(registrar,op.id,code)).authorized,false);
  assert.equal((await store.acceptSyntheticOutbox(registrar,challenge[0].id)).state,"synthetic_accepted");
  assert.equal((await store.authorizeSyntheticUpdate(other,op.id,code)).authorized,false);
  assert.equal((await store.authorizeSyntheticUpdate(registrar,op.id,code==="123456"?"123457":"123456")).authorized,false);
  const outcomes=await Promise.all([store.authorizeSyntheticUpdate(registrar,op.id,code),store.authorizeSyntheticUpdate(registrar,op.id,code)]);
  assert.equal(outcomes.filter(x=>x.authorized).length,1);
  const [messages]=await pool.execute<RowDataPacket[]>("SELECT id,application_id FROM v41_mail_outbox WHERE operation_id=? AND reason='general'",[op.id]);assert.equal(messages.length,2);
  const [retired]=await pool.execute<RowDataPacket[]>("SELECT encrypted_payload FROM v41_mail_outbox WHERE id=?",[challenge[0].id]);assert.equal(retired[0].encrypted_payload,null);
  for(const m of messages)assert.equal((await store.acceptSyntheticOutbox(registrar,m.id)).state,"synthetic_accepted");
  const history=await store.syntheticHistory(registrar,a);assert.equal(history.length,1);assert.equal(history[0].state,"accepted");assert.ok(!JSON.stringify(history).includes(code));
  const applicant=await import("../lib/v41-applicant-mail");
  const access="AbCdEf123456",privacy="c".repeat(64);
  process.env.SAMANJASYA_PRIVACY_SHA256=privacy;
  const conn=await pool.getConnection();
  try{
   await conn.beginTransaction();
   await conn.execute("INSERT INTO applicant_tracking(application_id,access_hash) VALUES(?,?)",[a,createHash("sha256").update(access).digest("hex")]);
   await applicant.queueSyntheticAcknowledgement(conn,{id:a,reference:"SAM-SYNTHETIC",email:"fixture-a@example.invalid",code:access,consent:true});
   await conn.commit();
   await conn.beginTransaction();
   const input={email:"fixture-a@example.invalid",code:access,consent:true,privacyHash:privacy};
   assert.ok(await applicant.matchSyntheticApplicant(conn,input));
   assert.equal(await applicant.matchSyntheticApplicant(conn,{...input,email:"fixture-b@example.invalid"}),null);
   assert.equal(await applicant.matchSyntheticApplicant(conn,{...input,consent:false}),null);
   assert.equal(await applicant.matchSyntheticApplicant(conn,{...input,code:"Wrong1234567"}),null);
   await applicant.requestSyntheticRecovery(conn,{email:"fixture-a@example.invalid",consent:true,privacyHash:privacy});
   await applicant.requestSyntheticRecovery(conn,{email:"fixture-a@example.invalid",consent:true,privacyHash:privacy});
   await applicant.requestSyntheticRecovery(conn,{email:"unknown@example.invalid",consent:true,privacyHash:privacy});
   await conn.commit();
   assert.equal((await store.syntheticRecoveryQueue(registrar)).length,1);
   assert.equal((await store.syntheticRecoveryQueue(officer)).length,0);
   const [ack]=await conn.execute<RowDataPacket[]>("SELECT id,encrypted_payload FROM v41_mail_outbox WHERE application_id=? AND reason='acknowledgement'",[a]);assert.equal(ack.length,1);
   assert.ok(!Buffer.from(ack[0].encrypted_payload).includes(Buffer.from(access)));
   assert.ok(openMail<{body:string}>(Buffer.from(ack[0].encrypted_payload),ack[0].id+":outbox").body.includes(access));
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
  await store.setSyntheticGrant(admin,{...grant,accountId:registrar.userId,individual:false,bulk:false});
  await assert.rejects(store.requestSyntheticOtp(registrar,input));
  const [after]=await pool.query<RowDataPacket[]>("SELECT * FROM applications WHERE reference='SYNTHETIC-SENTINEL'");assert.deepEqual(after,before);
  process.env.SAMANJASYA_V41_MAIL_MODE="off";await assert.rejects(store.syntheticHistory(registrar,a));
  console.log("PASS: V4.1 additive schema, sender and RBAC controls, encrypted OTP, no preauthorization dispatch, transactional bulk queue, concurrent replay prevention, synthetic sink, privacy, audit and legacy sentinel.");
 }finally{await pool.end();}
}
main().catch(e=>{console.error("V4.1 synthetic store failed:",e.message);process.exitCode=1;});
