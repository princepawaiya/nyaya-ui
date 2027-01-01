// Targeted environment and permanent evidence guard tests. No database or network.
const assert=require('node:assert/strict');
const Module=require('node:module');
const path=require('node:path');
const fs=require('node:fs');
const crypto=require('node:crypto');
const {pathToFileURL,fileURLToPath}=require('node:url');
const root=path.resolve(__dirname,'..');
const hooks=Module.registerHooks({resolve(name,ctx,next){
 if(name==='server-only')return {url:'data:text/javascript,export%20{}',shortCircuit:true};
 if(name==='./mysql-pool'||name==='mysql2/promise')return {url:'data:text/javascript,export%20function%20getPool()%7Bthrow%20Error(%22Unexpected%20real%20database%20access%22)%7D',shortCircuit:true};
 if(name.startsWith('.')&&ctx.parentURL?.startsWith('file:')){
  const p=path.resolve(path.dirname(fileURLToPath(ctx.parentURL)),name)+'.ts';
  if(p.startsWith(root+path.sep)&&fs.existsSync(p))return {url:pathToFileURL(p).href,shortCircuit:true};
 }
 return next(name,ctx);
}});
const load=n=>import(pathToFileURL(path.join(root,'lib',n+'.ts')).href);
const original={...process.env};
const reset=e=>{for(const k of Object.keys(process.env))if(k.startsWith('SAMANJASYA_')||k.startsWith('DB_')||k==='NODE_ENV')delete process.env[k];Object.assign(process.env,e)};
const live='https://samanjasya-odr-empanelment.samanjasya.com';
const keyNames=['SAMANJASYA_INVITATION_KEY','SAMANJASYA_REFERENCE_SEQUENCE_KEY','SAMANJASYA_STORAGE_KEY','SAMANJASYA_ADMIN_MFA_KEY'];
const prod={NODE_ENV:'production', DB_HOST:'db.example.invalid',DB_NAME:'production_fixture',DB_USER:'fixture', DB_PASSWORD:'test-only',SAMANJASYA_V4_PRODUCTION_DB_NAME:'production_fixture',SAMANJASYA_V4_PRODUCTION_MODE:'true',SAMANJASYA_INVITATION_ORIGIN:live,SAMANJASYA_ADMIN_LOGIN_ENABLED:'true',SAMANJASYA_CLAMAV_ENABLED:'true',SAMANJASYA_PRIVATE_STORAGE:'/private-fixture',SAMANJASYA_INVITATIONS_ENABLED:'true',SAMANJASYA_CORRECTIONS_ENABLED:'true',SAMANJASYA_APPLICANT_TRACKING_ENABLED:'true',SAMANJASYA_PROGRESS_UPDATES_ENABLED:'true',SAMANJASYA_INVITATION_REOPEN_ENABLED:'true', ...Object.fromEntries(keyNames.map(n=>[n,crypto.randomBytes(32).toString('hex')]))};
async function main(){
 const policy=await load("invitation-isolation"), comm=await load("communication-isolation"), smtp=await load("synthetic-mail-isolation");
 reset(prod);
 assert(policy.invitationProductionReady());assert(policy.invitationWorkflowEnvironment());assert(policy.v4InstitutionalGuardsRequired());assert(!policy.invitationIsolatedDb());assert(!comm.communicationEnabled());assert(!smtp.syntheticSmtpEnabled());
 assert(policy.institutionalWriteOrigin(live));for(const x of [null,'https://evil.example.invalid',live+'/',live+'.invalid'])assert(!policy.institutionalWriteOrigin(x));
 for(const [key,value] of Object.entries({NODE_ENV:'development',SAMANJASYA_V4_PRODUCTION_MODE:'false',SAMANJASYA_V4_PRODUCTION_DB_NAME:'wrong',SAMANJASYA_ADMIN_LOGIN_ENABLED:'false',SAMANJASYA_CLAMAV_ENABLED:'false',SAMANJASYA_PRIVATE_STORAGE:'relative',SAMANJASYA_INVITATION_ORIGIN:'https://synthetic.example.invalid',SAMANJASYA_PROTECTED_FIXTURE:'true',SAMANJASYA_COMMUNICATIONS_ENABLED:'true',SAMANJASYA_SYNTHETIC_SMTP_ENABLED:'true',...Object.fromEntries(keyNames.map(n=>[n,'bad']))})){
  reset({...prod,[key]:value});assert(!policy.invitationProductionReady(),key);assert(!comm.communicationEnabled());assert(!smtp.syntheticSmtpEnabled());
 }
 reset({...prod,SAMANJASYA_INVITATION_KEY:prod.SAMANJASYA_STORAGE_KEY});assert(!policy.invitationProductionReady());
 reset({...prod,SAMANJASYA_INVITATION_KEY:'07'.repeat(32)});assert(!policy.invitationProductionReady());
 const drafts=await load('invitation-drafts'), corrections=await load('correction-policy'), reopening=await load('invitation-reopening-state'), evidence=await load('effective-documents'), requests=await load('application-corrections'), retention=await load('v4-retention-guard'), handover=await load('invitation-handover');
 reset(prod);assert(drafts.invitationEnabled());assert(corrections.correctionEnabled());assert(reopening.reopeningEnabled());
 const count=n=>({query:async()=>[[{n}]]});
 for(const fn of [evidence.replacementSchema,requests.correctionSchema]){await assert.rejects(fn(count(0)),/Incomplete/);await assert.rejects(fn(count(2)),/Incomplete/);assert(await fn(count(3)));}
 await assert.rejects(reopening.reopeningSchema(count(0)),/Incomplete/);assert(await reopening.reopeningSchema(count(2)));
 reset({...prod,SAMANJASYA_V4_PRODUCTION_MODE:'false',SAMANJASYA_INVITATIONS_ENABLED:'false',SAMANJASYA_CORRECTIONS_ENABLED:'false'});
 assert(!drafts.invitationEnabled());assert(!corrections.correctionEnabled());assert(!reopening.reopeningEnabled());assert(policy.v4InstitutionalGuardsRequired());
 await assert.rejects(handover.guardInvitationHandover({execute:async()=>[[{application_id:'fixture',draft_id:'fixture'}]],query:async()=>[[{n:2}]]},null,'fixture',{kind:'certificate'}),/Outstanding invitation reopening/);
 await assert.rejects(handover.guardInvitationHandover({execute:async sql=>sql.includes("invitation_handovers")?[[{application_id:'fixture',draft_id:'fixture'}]]:[[]],query:async()=>[[{n:2}]]},null,'fixture',{kind:'certificate'}),/Invitation workflow disabled/);
 await assert.rejects(requests.guardCorrectionProgress({query:async sql=>[[{n:sql.includes("invitation_reopenings")?2:3}]],execute:async sql=>sql.includes("state IN")?[[{state:"open"}]]:[[]]},'fixture'),/Outstanding applicant correction review/);
 await assert.rejects(requests.revisionCorrection({query:async()=>[[{n:3}]],execute:async()=>[[{state:"open"}]]},'fixture'),/Correction workflow disabled/);
 const tables=['invitation_handovers','application_communications','application_correction_requests','institutional_certificate_history'];
 await assert.rejects(retention.guardV4Retention({execute:async()=>[[]]},'fixture'),/Incomplete V4 retention/);
 await assert.rejects(retention.guardV4Retention({execute:async sql=>sql.includes('information_schema')?[tables.map(table_name=>({table_name}))]:[[{exists:1}]]},'fixture'),/Protected V4 evidence/);
 await retention.guardV4Retention({execute:async sql=>sql.includes('information_schema')?[tables.map(table_name=>({table_name}))]:[[]]},'fixture');
 reset({DB_HOST:'127.0.0.1',DB_PORT:'33078',DB_NAME:'sam_ci_invitation',SAMANJASYA_INVITATIONS_ENABLED:'true',SAMANJASYA_INVITATION_ORIGIN:'https://synthetic.example.invalid',SAMANJASYA_COMMUNICATIONS_ENABLED:'true',SAMANJASYA_SYNTHETIC_SMTP_ENABLED:'true'});
 assert(policy.invitationIsolatedDb());assert(policy.institutionalWriteOrigin('https://synthetic.example.invalid'));assert(!policy.institutionalWriteOrigin(live));assert(smtp.syntheticSmtpEnabled());assert(!policy.invitationProductionReady());assert(!await reopening.reopeningSchema(count(0)));assert(!await evidence.replacementSchema(count(0)));
 console.log('PASS: production opt-in, origin, key and fixture controls; disabled interfaces retain institutional guards; incomplete schemas and protected purge fail closed; synthetic SMTP isolation.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{reset(original);hooks.deregister()});
