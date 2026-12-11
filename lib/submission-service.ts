import { validateApplication } from "./application-validation";
import { buildAcceptanceRecord } from "./acceptance-record";
import { storeDocument } from "./private-document-storage";
import { persistApplication, type Database } from "./application-persistence";

type Policy = {version:string;bytes:Buffer};
interface Dependencies {
 database:Database;
 approvedPolicies:()=>Promise<{rules:Policy;privacy:Policy}>;
 scanBatch?:(files:Buffer[])=>Promise<"clean"|"infected"|"unavailable">;
 scan:(bytes:Buffer)=>Promise<"clean"|"infected"|"unavailable">;
 // Durable reservation must prevent concurrent duplicate requests and retain uncertain outcomes.
 reserve:(requestId:string)=>Promise<boolean>;
 markOutcome:(requestId:string,applicationId:string,outcome:"pending"|"committed"|"reconcile")=>Promise<void>;
}
export async function submitApplication(deps:Dependencies,input:FormData,requestId:string,presented:{rulesSha256:string;privacySha256:string}) {
 if(process.env.SAMANJASYA_SUBMISSIONS_ENABLED!=="true") throw new Error("Submissions disabled");
 if(!/^[0-9a-f-]{36}$/i.test(requestId)) throw new Error("Invalid request identifier");
 const application=validateApplication(input);
 if(!application.ok) return {ok:false as const,errors:application.errors};
 const policies=await deps.approvedPolicies();
 const acceptance=buildAcceptanceRecord(application,policies.rules,policies.privacy,presented);
 const files=await Promise.all(application.documents.map(async d=>({category:d.category,bytes:Buffer.from(await d.file.arrayBuffer())})));
 if(deps.scanBatch){if(await deps.scanBatch(files.map(f=>f.bytes))!=="clean")throw new Error("Document security screening failed");}else for(const file of files) if(await deps.scan(file.bytes)!=="clean") throw new Error("Document security screening failed");
 if(!await deps.reserve(requestId)) throw new Error("Request already reserved");
 await deps.markOutcome(requestId,acceptance.applicationId,"pending");
 try {
  const stored=[];
  for(const file of files) stored.push({...await storeDocument(acceptance.applicationId,file.category,file.bytes),category:file.category});
  const result=await persistApplication(deps.database,application,acceptance,stored);
  await deps.markOutcome(requestId,acceptance.applicationId,"committed");
  return {ok:true as const,...result,documentCount:stored.length};
 } catch(error) {
  // Never delete files on ambiguous database commit; reconcile against durable database records first.
  await deps.markOutcome(requestId,acceptance.applicationId,"reconcile");
  throw error;
 }
}
