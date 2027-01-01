import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {NextRequest,NextResponse} from "next/server";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {communicationEnabled,communicationOrigin} from "@/lib/communication-isolation";
import {communicationAccess,communicationRegister,simulateCommunication} from "@/lib/application-communications";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
async function sessionFor(req:NextRequest){
 if(!communicationEnabled()||process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;
 const s=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);try{communicationAccess(s);return s;}catch{return null;}
}
async function maintenanceOriginalGET(req:NextRequest){
 const s=await sessionFor(req);if(!s)return reply({ok:false},403);
 try{return reply({ok:true,result:await communicationRegister(s,req.nextUrl.searchParams.get("reference")??"")});}catch{return reply({ok:false,message:"Register unavailable."},404);}
}
async function maintenanceOriginalPOST(req:NextRequest){
 if(!communicationOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return reply({ok:false},403);
 const s=await sessionFor(req);if(!s||!s.roles.includes("registrar"))return reply({ok:false},403);
 try{const r=req.body?.getReader();if(!r)return reply({ok:false},400);let n=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await r.read();if(done)break;n+=value.length;if(n>2048){await r.cancel();return reply({ok:false},413);}chunks.push(value);}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(!b||b.action!=="simulate"||typeof b.reference!=="string"||typeof b.id!=="string"||b.confirmed!==true)return reply({ok:false},400);
 return reply({ok:true,result:await simulateCommunication(s,b.reference,b.id)});
 }catch{return reply({ok:false,message:"Message could not be simulated. Reload the register."},422);}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
