import {documentCategories} from "./application-validation";
import {invitationWorkflowEnvironment,institutionalWriteOrigin} from "./invitation-isolation";
export const correctionEnabled=()=>invitationWorkflowEnvironment()&&process.env.SAMANJASYA_INVITATIONS_ENABLED==="true"&&process.env.SAMANJASYA_CORRECTIONS_ENABLED==="true"&&process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED==="true"&&process.env.SAMANJASYA_PROGRESS_UPDATES_ENABLED==="true";
export const correctionOrigin=(origin:string|null)=>correctionEnabled()&&institutionalWriteOrigin(origin);
export const correctionFields=["nationality","city","state","designation","organisation","experience","specialization","experienceSummary","totalArbitrations","soleArbitrator","coArbitrator","presidingArbitrator","awardsIssued","casesAsCounsel","domesticArbitration","internationalArbitration","primaryExpertise","secondaryExpertise","otherIndustry","industries","title"] as const;
export type CorrectionScope={fields:string[];documents:string[]};
export function correctionScope(raw:unknown):CorrectionScope{
 if(!raw||typeof raw!=="object")throw Error("Invalid correction scope");
 const r=raw as Record<string,unknown>;
 const clean=(v:unknown,allowed:readonly string[])=>{if(!Array.isArray(v)||v.length>allowed.length||v.some(x=>typeof x!=="string"||!allowed.includes(x))||new Set(v).size!==v.length)throw Error("Invalid correction scope");return v as string[];};
 const fields=clean(r.fields,correctionFields),documents=clean(r.documents,documentCategories);
 if(!fields.length&&!documents.length)throw Error("Select at least one correction");
 return {fields,documents};
}
const normalized=(x:unknown)=>Array.isArray(x)?JSON.stringify(x.map(v=>String(v))):String(x??"").trim();
export function validateScopedRevision(scope:CorrectionScope,previous:Record<string,unknown>,next:Record<string,unknown>,uploads:readonly string[]){
 const declaration=new Set(["declarationName","declarationDate","declarationTruth","declarationDiscretion","rulesAccepted","declarationConsent"]);
 for(const k of new Set([...Object.keys(previous),...Object.keys(next)])){
  if(declaration.has(k)||scope.fields.includes(k))continue;
  if(normalized(previous[k])!==normalized(next[k])&&!(k==="industries"&&!previous[k]&&Array.isArray(next[k])&&!next[k].length))throw Error("Unrequested application field changed");
 }
 if(scope.documents.some(d=>!uploads.includes(d))||uploads.some(d=>!scope.documents.includes(d)))throw Error("Upload only all requested documents");
 if(!scope.documents.length&&!scope.fields.some(k=>normalized(previous[k])!==normalized(next[k])))throw Error("No requested correction made");
}
