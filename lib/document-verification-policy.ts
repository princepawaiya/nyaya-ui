export const verificationObservations={
 pending:["Awaiting credential check","Awaiting external confirmation"],
 verified:["Original or certified copy reviewed","Details match application","Credential independently confirmed"],
 clarification_required:["Document unclear or incomplete","Details inconsistent with application","Additional supporting document required","Authenticity requires clarification"],
 not_verified:["Credential could not be authenticated","Document does not support claimed qualification","Document invalid or expired"]
} as const;
export function verificationNotes(outcome:unknown,observation:unknown,comment:unknown){
 if(typeof outcome!=="string"||!Object.prototype.hasOwnProperty.call(verificationObservations,outcome)||typeof comment!=="string"||comment.length>1500||typeof observation!=="string")throw Error("Invalid verification");
 const choices=verificationObservations[outcome as keyof typeof verificationObservations] as readonly string[];
 if(observation&&!choices.includes(observation))throw Error("Invalid observation");
 if(outcome==="clarification_required"&&!comment.trim())throw Error("Clarification comment required");
 return [observation,comment.trim()].filter(Boolean).join(" — ");
}
