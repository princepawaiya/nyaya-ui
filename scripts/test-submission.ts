import assert from "node:assert/strict";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {submitApplication} from "../lib/submission-service";
import {buildApplicationBody} from "../lib/application-client";
import {readDocument} from "../lib/private-document-storage";
import type {Database} from "../lib/application-persistence";

async function main(){
 const root=await mkdtemp(path.join(tmpdir(),"samanjasya-synthetic-"));
 // Never connect to a real DB or read production credentials in this test.
 process.env.SAMANJASYA_PRIVATE_STORAGE=root;
 process.env.SAMANJASYA_STORAGE_KEY=randomBytes(32).toString("hex");
 process.env.SAMANJASYA_SUBMISSIONS_ENABLED="true";
 const statements:{sql:string;params:unknown[]}[]=[];
 let serial=0;
 const database:Database={async transaction(work){
  const pending:typeof statements=[];
  const result=await work({async nextReferenceSerial(){return ++serial;},async query(sql,params){pending.push({sql,params});return [];}});
  statements.push(...pending);return result;
 }};
 const rules={version:"test-only",bytes:Buffer.from("Synthetic rules")};
 const privacy={version:"test-only",bytes:Buffer.from("Synthetic privacy")};
 const digest=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
 const presented={rulesSha256:digest(rules.bytes),privacySha256:digest(privacy.bytes)};
 const requests=new Set<string>();
 const outcomes:string[]=[];
 const base={database,approvedPolicies:async()=>({rules,privacy}),reserve:async(id:string)=>{if(requests.has(id))return false;requests.add(id);return true;},markOutcome:async(_id:string,_app:string,outcome:string)=>{outcomes.push(outcome);}};
 const fixture=Buffer.from("%PDF-1.4\n% synthetic test fixture only\n%%EOF\n");
 const form=()=>{
  const f=new FormData();
  for(const [k,v] of Object.entries({firstName:"Synthetic",lastName:"Applicant",email:"synthetic@example.invalid",phone:"0000000000",declarationName:"Synthetic Applicant",declarationDate:"2020-01-01",declarationTruth:"true",declarationDiscretion:"true",declarationConsent:"true",rulesAccepted:"true"}))f.set(k,v);
  f.set("cv",new Blob([new Uint8Array(fixture)],{type:"application/pdf"}),"test-only.pdf");return f;
 };
 // This deterministic scanner stub is confined to the synthetic test.
 // It is NOT a malware scanner and cannot be used by the public endpoint.
 const scan=async(b:Buffer):Promise<"clean"|"infected">=>b.equals(fixture)?"clean":"infected";
 try{
  await assert.rejects(submitApplication({...base,scan:async()=>"unavailable"},form(),randomUUID(),presented));
  await assert.rejects(submitApplication({...base,scan:async()=>"infected"},form(),randomUUID(),presented));
  await assert.rejects(submitApplication({...base,scan},form(),randomUUID(),{...presented,privacySha256:"0".repeat(64)}));
  assert.equal(statements.length,0);assert.equal(requests.size,0);
  const missing=form();missing.delete("cv");const rejected=await submitApplication({...base,scan},missing,randomUUID(),presented);assert.equal(rejected.ok,false);assert.equal(statements.length,0);
  const original=form().get("cv") as File;
  const crossRealmLike={name:original.name,size:original.size,type:original.type,arrayBuffer:()=>original.arrayBuffer(),slice:()=>original.slice()};
  const built=await buildApplicationBody({cv:crossRealmLike},{rules:{version:rules.version,sha256:presented.rulesSha256,url:"/api/policies?kind=rules"},privacy:{version:privacy.version,sha256:presented.privacySha256,url:"/api/policies?kind=privacy"}});
  assert.equal(built.count,1);assert.deepEqual(Buffer.from(await (built.body.get("cv") as File).arrayBuffer()),fixture);
  const requestId=randomUUID();
  const first=await submitApplication({...base,scan},form(),requestId,presented);
  assert(first.ok);assert.equal(first.documentCount,1);assert.match(first.reference,/^SAM-\d{4}-SYNTHETIC-001$/);
  assert.equal(statements.length,5);
  const app=statements.find(x=>x.sql.startsWith("INSERT INTO applications"))!;
  const doc=statements.find(x=>x.sql.startsWith("INSERT INTO application_documents"))!;
  const acceptance=statements.find(x=>x.sql.startsWith("INSERT INTO application_acceptances"))!;
  const audit=statements.find(x=>x.sql.startsWith("INSERT INTO application_audit"))!;
  assert.equal(app.params[1],first.reference);
  const tracking=statements.find(x=>x.sql.startsWith("INSERT INTO applicant_tracking"))!;
  assert.equal(tracking.params[0],app.params[0]);assert.match(first.trackingCode,/^[A-Za-z0-9]{12}$/);assert.equal(tracking.params[1],digest(Buffer.from(first.trackingCode)));
  for(const row of [doc,acceptance,audit])assert.equal(row.params[row===doc?1:0],app.params[0]);
  assert.equal(acceptance.params[5],presented.rulesSha256);
  assert.equal(acceptance.params[7],presented.privacySha256);
  assert.deepEqual(await readDocument(String(app.params[0]),String(doc.params[0])),fixture);
  assert.deepEqual(outcomes,["pending","committed"]);
  await assert.rejects(submitApplication({...base,scan},form(),requestId,presented));
  assert.equal(statements.length,5);
  const second=await submitApplication({...base,scan},form(),randomUUID(),presented);
  assert(second.ok);assert.match(second.reference,/^SAM-\d{4}-SYNTHETIC-002$/);
  console.log("PASS: synthetic reference, persistence linkage, policy hashes, encrypted storage, duplicate rejection and scanner fail-closed checks.");
 }finally{await rm(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
