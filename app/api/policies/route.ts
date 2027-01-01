import {maintenanceRoute} from "../../../lib/maintenance-route";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { approvedPolicies } from "../../../lib/approved-policies";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
async function maintenanceOriginalGET(request:Request){
 try {
  const policies=await approvedPolicies();
  const kind=new URL(request.url).searchParams.get("document");
  const hash=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
  if(kind!==null){
   if(kind!=="rules"&&kind!=="privacy") return NextResponse.json({error:"Unknown policy"},{status:400,headers});
   const policy=policies[kind];
   if(new URL(request.url).searchParams.get("sha256")!==hash(policy.bytes)) return NextResponse.json({error:"Policy changed; reload the application."},{status:409,headers});
   return new Response(new Uint8Array(policy.bytes),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":'inline; filename="'+kind+'.pdf"'}});
  }
  const describe=(kind:"rules"|"privacy")=>({version:policies[kind].version,sha256:hash(policies[kind].bytes),url:"/api/policies?document="+kind+"&sha256="+hash(policies[kind].bytes)});
  return NextResponse.json({rules:describe("rules"),privacy:describe("privacy")},{headers});
 }catch{
  return NextResponse.json({error:"Approved policies are not available."},{status:503,headers});
 }
}

export const GET=maintenanceRoute(maintenanceOriginalGET);
