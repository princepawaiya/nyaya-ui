import { NextResponse } from "next/server";
import { submitApplication } from "../../../../lib/submission-service";
import { getDatabase } from "../../../../lib/mysql-pool";
import { approvedPolicies } from "../../../../lib/approved-policies";
import { reserve, markOutcome } from "../../../../lib/submission-requests";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
// Fail closed until a real malware scanner and public request controls are installed.
const securityReady=():boolean=>false;
const submissionsAvailable=()=>process.env.SAMANJASYA_SUBMISSIONS_ENABLED==="true"&&securityReady();
export async function GET(){return NextResponse.json({available:submissionsAvailable()},{headers});}
export async function POST(request:Request){
 if(process.env.SAMANJASYA_SUBMISSIONS_ENABLED!=="true") return NextResponse.json({success:false,message:"Applications are not open."},{status:503,headers});
 if(!submissionsAvailable()) return NextResponse.json({success:false,message:"Application service unavailable."},{status:503,headers});
 const size=Number(request.headers.get("content-length"));
 if(!Number.isSafeInteger(size)||size<=0||size>64*1024*1024) return NextResponse.json({success:false,message:"Invalid request size."},{status:413,headers});
 try {
  const input=await request.formData();
  const rulesSha256=input.getAll("rulesSha256");
  const privacySha256=input.getAll("privacySha256");
  if(rulesSha256.length!==1||privacySha256.length!==1||typeof rulesSha256[0]!=="string"||typeof privacySha256[0]!=="string"||! /^[a-f0-9]{64}$/.test(rulesSha256[0])||! /^[a-f0-9]{64}$/.test(privacySha256[0])) return NextResponse.json({success:false,message:"Policy acceptance required."},{status:400,headers});
  input.delete("rulesSha256");
  input.delete("privacySha256");
  const result=await submitApplication({database:getDatabase(),approvedPolicies,reserve,markOutcome,scan:async()=>"unavailable"},input,request.headers.get("x-request-id")??"",{rulesSha256:rulesSha256[0],privacySha256:privacySha256[0]});
  return NextResponse.json(result,{status:result.ok?201:400,headers});
 } catch {
  return NextResponse.json({success:false,message:"Application could not be processed."},{status:503,headers});
 }
}
