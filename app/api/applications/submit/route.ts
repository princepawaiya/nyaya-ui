import { NextResponse } from "next/server";
import { submitApplication } from "../../../../lib/submission-service";
import { getDatabase } from "../../../../lib/mysql-pool";
import { approvedPolicies } from "../../../../lib/approved-policies";
import { reserve, markOutcome } from "../../../../lib/submission-requests";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
export async function POST(request:Request){
 if(process.env.SAMANJASYA_SUBMISSIONS_ENABLED!=="true") return NextResponse.json({success:false,message:"Applications are not open."},{status:503,headers});
 // Fail closed until a real malware scanner and public request controls are installed.
 const securityReady=():boolean=>false;
 if(!securityReady()) return NextResponse.json({success:false,message:"Application service unavailable."},{status:503,headers});
 const size=Number(request.headers.get("content-length"));
 if(!Number.isSafeInteger(size)||size<=0||size>64*1024*1024) return NextResponse.json({success:false,message:"Invalid request size."},{status:413,headers});
 try {
  const input=await request.formData();
  const result=await submitApplication({database:getDatabase(),approvedPolicies,reserve,markOutcome,scan:async()=>"unavailable"},input,request.headers.get("x-request-id")??"",{rulesSha256:String(input.get("rulesSha256")??""),privacySha256:String(input.get("privacySha256")??"")});
  return NextResponse.json(result,{status:result.ok?201:400,headers});
 } catch {
  return NextResponse.json({success:false,message:"Application could not be processed."},{status:503,headers});
 }
}
