export const decisionReasons={approved:["All empanelment requirements satisfied","Assessment and training completed","Approved under applicable assessment exemption"],rejected:["Eligibility criteria not satisfied","Assessment not qualified","Credentials not verified","Other institutional grounds"],deferred:["Clarification awaited","Additional documents required","Assessment pending","Training pending","Further review required"]} as const;
export const conflicts=["No conflict identified","Conflict disclosed - reviewed and cleared"] as const;
export const authorityBases=["Registrar authorization","Super Admin authorization","Governing authority resolution"] as const;
export const signatoryTitles=["Registrar","Director","Chairperson","Vice-Chairperson","Founder","President","Secretary","Member, Governing Board","Authorized Signatory"] as const;
export type Signatory={name:string;title:string};
export function validateSignatories(value:unknown):Signatory[]{
 if(!Array.isArray(value)||value.length<1||value.length>4)throw Error("Select one to four signatories");
 const result=value.map(v=>{if(!v||typeof v.name!=="string"||!v.name.trim()||v.name.length>100||/[\r\n\x00-\x1f]/.test(v.name)||!signatoryTitles.some(t=>t===v.title))throw Error("Invalid signatory");return {name:v.name.trim(),title:v.title as string};});
 if(new Set(result.map(v=>v.name.toLowerCase())).size!==result.length)throw Error("Duplicate signatory");
 return result;
}
export function structuredDecision(input:Record<string,unknown>,role:string){
 const outcome=input.outcome as keyof typeof decisionReasons;
 if(!Object.prototype.hasOwnProperty.call(decisionReasons,outcome)||!decisionReasons[outcome].some(r=>r===input.reasonOption)||!conflicts.some(r=>r===input.conflictDeclaration)||!authorityBases.some(r=>r===input.authorityBasis)||input.noConflict!==true)throw Error("Invalid decision selection");
 const comment=input.comments??"";
 if(typeof comment!=="string"||comment.length>3000)throw Error("Invalid comments");
 if(input.authorityBasis==="Registrar authorization"&&role!=="registrar"||input.authorityBasis==="Super Admin authorization"&&role!=="super_admin")throw Error("Authority role mismatch");
 const ref=input.resolutionReference;
 if(input.authorityBasis==="Governing authority resolution"&&(typeof ref!=="string"||!ref.trim()||ref.length>200))throw Error("Resolution reference required");
 return {reasons:[input.reasonOption,comment.trim()].filter(Boolean).join(" — "),quorumReference:input.authorityBasis==="Governing authority resolution"?"Governing authority resolution: "+String(ref).trim():String(input.authorityBasis)};
}
