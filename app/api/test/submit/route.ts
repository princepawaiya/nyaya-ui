import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextResponse} from "next/server";
export const runtime="nodejs";
async function maintenanceOriginalPOST(req:Request){
 const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
 if(!institutionalWriteOrigin(req.headers.get("origin")))return reply({success:false},403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({success:false},415);
 try{
 const reader=req.body?.getReader();if(!reader)return reply({success:false},400);
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12000){await reader.cancel();return reply({success:false},413);}chunks.push(value);}
 const {answers}=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(!answers||typeof answers!=="object"||Array.isArray(answers))return reply({success:false},400);
 const correctAnswers = [
      "Written",
      "Its own jurisdiction",
      "Sole arbitrator unless otherwise agreed",
      "Criminal offence",
      "Physically, virtually, or hybrid",
      "7 days",
      "45 days",
      "90 days",
      "30 days",
      "15 days",
      "Proceed ex parte",
      "Decide jurisdiction itself",
      "Decide based on necessity and fairness",
      "Disclose immediately",
      "Decide based on relevance and fairness",
      "Its discretion",
      "Grant interim measures",
      "Written",
      "Parties agree otherwise",
      "Final and binding",
    ];
 if(Object.entries(answers).some(([k,v])=>!/^(0|[1-9]|1[0-9])$/.test(k)||typeof v!=="string"||v.length>255))return reply({success:false},400);
 const score=correctAnswers.reduce((n,a,i)=>n+(answers[i]===a?1:0),0);
 // Legacy assessment is practice feedback only. Never mutate applicant records,
 // issue certificates or confer eligibility using this unauthenticated endpoint.
 return reply({success:true,score,passed:score>=16,certificateGenerated:false,practiceOnly:true});
 }catch{return reply({success:false},400);}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
