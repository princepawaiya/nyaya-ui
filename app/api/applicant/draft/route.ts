import {NextResponse} from "next/server";
import {createDraft,saveDraft,getDraft,draftsEnabled} from "../../../../lib/applicant-drafts";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
const response=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const origin="https://samanjasya-odr-empanelment.samanjasya.com";
export async function POST(request:Request){
 if(!draftsEnabled())return response({ok:false,message:"Draft service unavailable."},503);
 if(request.headers.get("origin")!==origin||!request.headers.get("content-type")?.startsWith("application/json"))return response({ok:false},403);
 try{
  const reader=request.body?.getReader();if(!reader)return response({ok:false},400);
  const parts:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>140000){await reader.cancel();return response({ok:false},413);}parts.push(value);}
  const body=JSON.parse(Buffer.concat(parts).toString("utf8"));
  if(body.action==="create")return response({ok:true,...await createDraft(body.data)},201);
  if(typeof body.token!=="string")return response({ok:false},400);
  if(body.action==="resume"){const draft=await getDraft(body.token);return draft?response({ok:true,...draft}):response({ok:false},404);}
  if(body.action==="save")return await saveDraft(body.token,body.data)?response({ok:true}):response({ok:false},404);
  return response({ok:false},400);
 }catch{return response({ok:false,message:"Draft request could not be processed."},400);}
}

export async function GET(){return response({available:draftsEnabled()});}
