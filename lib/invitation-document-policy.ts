export const invitationCategories={
 photograph:"Profile photograph",
 cv:"Curriculum vitae",
 barRegistration:"Bar Council registration",
 qualifications:"Qualification certificates",
 experience:"Experience / appointment records",
 identity:"Identity evidence (if required)",
 pan:"PAN evidence (historical record)",
 other:"Other supporting evidence"
} as const;
export type InvitationCategory=keyof typeof invitationCategories;
export const MAX_INVITATION_DOCUMENT=4*1024*1024;
export const MAX_DOCUMENT_VERSIONS=3;
export const isInvitationCategory=(v:unknown):v is InvitationCategory=>typeof v==="string"&&Object.prototype.hasOwnProperty.call(invitationCategories,v);
export function validateInvitationDocument(category:unknown,bytes:Uint8Array){
 if(!isInvitationCategory(category)||category==="pan"||!bytes.length||bytes.length>MAX_INVITATION_DOCUMENT)throw Error("Invalid document");
 const b=Buffer.from(bytes);
 const type=b.subarray(0,5).toString()==="%PDF-"?"application/pdf":b[0]===255&&b[1]===216&&b[2]===255?"image/jpeg":b.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))?"image/png":null;
 if(!type||(category==="photograph"&&type==="application/pdf")||(category==="cv"&&type!=="application/pdf"))throw Error("Invalid document format");
 return type;
}
export function documentChecklist(profile:Record<string,unknown>,docs:readonly {category:string;outcome?:string|null}[]){
 const required:InvitationCategory[]=["photograph","cv","qualifications","experience"];
 if(profile.barStatus==="Enrolled")required.push("barRegistration");
 return required.map(category=>{const d=docs.find(x=>x.category===category);return {category,status:d?.outcome??(d?"pending":"missing")};});
}
