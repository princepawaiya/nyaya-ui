import {reasonLabels,subjectAndBody,type MailReason} from "./v41-mail-policy";
const signoff="\n\nRegards,\nEmpanelment Department\nSamanjasya Arbitration, Mediation & ODR Council";
const updates:Record<MailReason,string>={
 invitation:"We invite you to apply for empanelment with Samanjasya ODR. Please review the eligibility requirements and application procedure.",
 deficiency:"Please provide the following outstanding information or documents:\n[Details]",
 correction:"Please review the requested corrections in your applicant portal:\n[Details]",
 assessment_invitation:"You are invited to undertake the authorized arbitration assessment.\n[Assessment schedule and instructions]",
 assessment_completed:"The institution has recorded your assessment outcome.\n[Approved outcome and next steps]",
 training_invitation:"Please review the following training programme details:\n[Schedule and instructions]",
 training_completed:"The institution has recorded your training outcome.\n[Approved outcome]",
 approved:"The institution has approved your application.\n[Approved decision details]",
 rejected:"The institution has not approved your application.\n[Approved reasons]",
 certificate:"Your issued empanelment certificate is attached for your records.",
 general:"[Institutional update]",
 team:"[Internal institutional update]",
 acknowledgement:"Your application has been received successfully.\n[System-managed access details]",
 recovery:"Your application access details have been regenerated.\n[System-managed access details]",
};
export function renderMailDraft(reason:MailReason,name:string,reference?:string){
 if(!Object.prototype.hasOwnProperty.call(reasonLabels,reason)||typeof name!=="string"||!name.trim()||name.length>255||/[\r\n]/.test(name))throw Error("Invalid template context");
 const ref=reference?"\n\nApplication reference: "+reference:"";
 return subjectAndBody(reasonLabels[reason]+" | Samanjasya ODR","Dear "+name+",\n\n"+updates[reason]+ref+signoff);
}
