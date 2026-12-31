import {documentChecklist} from "./invitation-document-policy";
export const stageOutcomes={
 scrutiny:["cleared","clarification_required","not_cleared"],
 recommendation:["recommended","not_recommended"],
 registrar:["approved","refused"]
} as const;
export type ReviewStage=keyof typeof stageOutcomes;
export type ReviewOutcome=(typeof stageOutcomes)[ReviewStage][number];
export type ReviewEvent={id:string;stage:ReviewStage;outcome:ReviewOutcome;snapshot:string;assignmentId:string|null;priorEventId:string|null;actorId:string};
export const isReviewStage=(s:unknown):s is ReviewStage=>typeof s==="string"&&Object.prototype.hasOwnProperty.call(stageOutcomes,s);
export function reviewReason(v:unknown){
 if(typeof v!=="string"||v.trim().length<3||v.length>1500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))throw Error("Reasons required");
 return v.trim();
}
export function reviewReadiness(profile:Record<string,unknown>,docs:readonly {category:string;outcome:string|null;officerId:string|null}[],officerId:string|null){
 const fields=["title","firstName","lastName","email","phone","address","postalAddress","city","state","pinCode","country","category","qualification","barStatus","experienceYears","organisation","designation","panel"];
 if(profile.barStatus==="Enrolled")fields.push("barCouncil","barRegistration");
 const missingProfileFields=fields.filter(k=>typeof profile[k]!=="string"||!String(profile[k]).trim());
 if(profile.barStatus==="Not yet verified")missingProfileFields.push("verifiedBarStatus");
 const effective=docs.map(d=>({...d,outcome:officerId&&d.officerId===officerId?d.outcome:null}));
 const checklist=documentChecklist(profile,effective);
 const blockedDocuments=[...new Set([...checklist.filter(d=>d.status!=="verified").map(d=>d.category),...effective.filter(d=>d.outcome!=="verified").map(d=>d.category)])];
 return {missingProfileFields,checklist,blockedDocuments,ready:!!officerId&&!missingProfileFields.length&&!blockedDocuments.length};
}
// Only latest events count; no historical positive decision may revive after a later negative or stale record.
export function effectiveReview(snapshot:string,assignmentId:string|null,officerId:string|null,memberId:string|null,latest:Partial<Record<ReviewStage,ReviewEvent>>){
 const s=latest.scrutiny,r=latest.recommendation,a=latest.registrar;
 const scrutiny=s&&s.snapshot===snapshot&&s.actorId===officerId?s:null;
 const recommendation=r&&scrutiny?.outcome==="cleared"&&r.snapshot===snapshot&&!!assignmentId&&r.assignmentId===assignmentId&&r.actorId===memberId&&r.actorId!==scrutiny.actorId&&r.priorEventId===scrutiny.id?r:null;
 const registrar=a&&recommendation&&a.snapshot===snapshot&&a.assignmentId===assignmentId&&a.priorEventId===recommendation.id&&a.actorId!==recommendation.actorId&&a.actorId!==scrutiny?.actorId&&(a.outcome!=="approved"||recommendation.outcome==="recommended")?a:null;
 return {scrutiny,recommendation,registrar};
}
