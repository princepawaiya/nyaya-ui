type Policy={version:string;sha256:string;url:string};
export type PolicyVersions={rules:Policy;privacy:Policy};
export async function fetchPolicyVersions():Promise<PolicyVersions>{
 const response=await fetch("/api/policies",{cache:"no-store"});
 if(!response.ok) throw new Error("Approved policies are unavailable.");
 const policies=await response.json() as PolicyVersions;
 for(const p of [policies.rules,policies.privacy]){
  if(!p||typeof p.version!=="string"||! /^[a-f0-9]{64}$/.test(p.sha256)||typeof p.url!=="string"||!p.url.startsWith("/api/policies?")) throw new Error("Invalid policy configuration.");
 }
 return policies;
}
export async function sendApplication(values:Record<string,unknown>,policies:PolicyVersions,requestId:string){
 const body=new FormData();
 for(const [key,value] of Object.entries(values)){
  if(value===undefined||value===null) continue;
  if(Array.isArray(value)){
   for(const item of value) if(typeof item==="string") body.append(key,item);
  }else if(value instanceof File) body.append(key,value);
  else if(typeof value==="string"||typeof value==="number"||typeof value==="boolean") body.append(key,String(value));
 }
 body.set("rulesSha256",policies.rules.sha256);
 body.set("privacySha256",policies.privacy.sha256);
 const response=await fetch("/api/applications/submit",{method:"POST",headers:{"x-request-id":requestId},body,cache:"no-store"});
 const result=await response.json();
 if(!response.ok||result.ok!==true||typeof result.reference!=="string"||typeof result.trackingCode!=="string") throw new Error("Application not confirmed. Please retain your request reference and contact the institution before retrying.");
 return {reference:result.reference as string,acceptedAt:result.acceptedAt as string,trackingCode:result.trackingCode as string};
}
