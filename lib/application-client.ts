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
import {documentCategories} from "./application-validation";
export function isSelectedDocument(value:unknown):value is File {
 return typeof value==="object"&&value!==null&&typeof (value as File).name==="string"&&typeof (value as File).size==="number"&&(value as File).size>0&&typeof (value as File).arrayBuffer==="function"&&typeof (value as File).slice==="function";
}
export async function buildApplicationBody(values:Record<string,unknown>,policies:PolicyVersions){
 const body=new FormData();
 let count=0;
 for(const [key,value] of Object.entries(values)){
  if(documentCategories.some(c=>c===key)){
   if(value===undefined||value===null)continue;
   if(!isSelectedDocument(value))throw Error("Reselect document: "+key);
   const bytes=await value.arrayBuffer();if(bytes.byteLength!==value.size||bytes.byteLength>10*1024*1024)throw Error("Invalid document: "+key);
   body.append(key,new Blob([bytes],{type:value.type||"application/octet-stream"}),value.name);count++;continue;
  }
  if(value===undefined||value===null) continue;
  if(Array.isArray(value)){
   for(const item of value) if(typeof item==="string") body.append(key,item);
  }
  else if(typeof value==="string"||typeof value==="number"||typeof value==="boolean") body.append(key,String(value));
 }
 body.set("rulesSha256",policies.rules.sha256);
 body.set("privacySha256",policies.privacy.sha256);
 return {body,count};
}
export async function sendApplication(values:Record<string,unknown>,policies:PolicyVersions,requestId:string){
 const {body,count}=await buildApplicationBody(values,policies);
 const response=await fetch("/api/applications/submit",{method:"POST",headers:{"x-request-id":requestId,"x-document-count":String(count)},body,cache:"no-store"});
 const result=await response.json();
 if(!response.ok||result.ok!==true||typeof result.reference!=="string"||typeof result.trackingCode!=="string"||result.documentCount!==count) throw new Error("Application not confirmed. Please retain your request reference and contact the institution before retrying.");
 return {reference:result.reference as string,acceptedAt:result.acceptedAt as string,trackingCode:result.trackingCode as string,documentCount:result.documentCount as number,
 displayReference:typeof result.displayReference==="string"
 &&result.displayReference.length<=140
 ?result.displayReference:undefined};
}
