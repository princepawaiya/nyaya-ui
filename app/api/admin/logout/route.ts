import {maintenanceRoute} from "../../../../lib/maintenance-route";
import { NextRequest,NextResponse } from "next/server";
import { adminCookieName,adminCookieOptions,revokeAdminSession } from "../../../../lib/admin-session";
import { mysqlAdminSessionStore } from "../../../../lib/mysql-admin-session";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
export const runtime="nodejs";
async function maintenanceOriginalPOST(request:NextRequest){
 const headers={"Cache-Control":"no-store"};
 if(!institutionalWriteOrigin(request.headers.get("origin")))return NextResponse.json({ok:false},{status:403,headers});
 try{
  await revokeAdminSession(mysqlAdminSessionStore,request.cookies.get(adminCookieName)?.value);
  const response=NextResponse.json({ok:true},{headers});
  response.cookies.set(adminCookieName,"",{...adminCookieOptions,maxAge:0});
  return response;
 }catch{return NextResponse.json({ok:false},{status:503,headers});}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
