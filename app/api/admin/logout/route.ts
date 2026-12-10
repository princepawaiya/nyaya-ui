import { NextRequest,NextResponse } from "next/server";
import { adminCookieName,adminCookieOptions,revokeAdminSession } from "../../../../lib/admin-session";
import { mysqlAdminSessionStore } from "../../../../lib/mysql-admin-session";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const headers={"Cache-Control":"no-store"};
 if(request.headers.get("origin")!=="https://samanjasya-odr-empanelment.samanjasya.com")return NextResponse.json({ok:false},{status:403,headers});
 try{
  await revokeAdminSession(mysqlAdminSessionStore,request.cookies.get(adminCookieName)?.value);
  const response=NextResponse.json({ok:true},{headers});
  response.cookies.set(adminCookieName,"",{...adminCookieOptions,maxAge:0});
  return response;
 }catch{return NextResponse.json({ok:false},{status:503,headers});}
}
