import {maintenanceRoute} from "../../../../lib/maintenance-route";
import { NextResponse } from "next/server";
import { authenticateAdmin } from "../../../../lib/admin-login";
import { adminCookieName,adminCookieOptions } from "../../../../lib/admin-session";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
async function maintenanceOriginalPOST(request:Request){
 const fail=()=>NextResponse.json({ok:false,message:"Login unavailable or credentials invalid."},{status:401,headers});
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return fail();
 if(!institutionalWriteOrigin(request.headers.get("origin")))return fail();
 if(!request.headers.get("content-type")?.startsWith("application/json"))return fail();
 try{
  const reader=request.body?.getReader();if(!reader)return fail();
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return fail();}chunks.push(value);}
  const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if(!body||typeof body.email!=="string"||typeof body.password!=="string"||typeof body.code!=="string")return fail();
  const session=await authenticateAdmin(body.email,body.password,body.code);
  if(!session)return fail();
  const response=NextResponse.json({ok:true},{headers});
  response.cookies.set(adminCookieName,session.token,adminCookieOptions);
  return response;
 }catch{return fail();}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
