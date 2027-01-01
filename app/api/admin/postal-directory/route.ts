import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {NextRequest,NextResponse} from "next/server";
import type {RowDataPacket} from "mysql2/promise";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {invitationEnabled} from "@/lib/invitation-drafts";
import {invitationAccess} from "@/lib/invitation-profile";
import {getPool} from "@/lib/mysql-pool";

export const runtime="nodejs";
export const dynamic="force-dynamic";

const reply=(body:object,status=200)=>NextResponse.json(body,{
 status,
 headers:{
  "Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff"
 }
});

async function sessionFor(req:NextRequest){
 if(!invitationEnabled()||
    process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true")return null;

 const s=await verifyAdminSession(
  mysqlAdminSessionStore,
  req.cookies.get(adminCookieName)?.value
 ).catch(()=>null);

 try{invitationAccess(s);return s;}
 catch{return null;}
}

async function maintenanceOriginalGET(req:NextRequest){
 const session=await sessionFor(req);
 if(!session)return reply({ok:false},403);

 const pin=req.nextUrl.searchParams.get("pin")??"";

 if(!/^[1-9][0-9]{5}$/.test(pin)){
  return reply({ok:false,message:"Enter a valid six-digit Indian PIN code."},400);
 }

 try{
  const [rows]=await getPool().execute<RowDataPacket[]>(
   `SELECT DISTINCT
     state_name AS state,
     city_name AS city,
     locality_name AS locality
    FROM postal_directory
    WHERE pin_code=?
      AND verification_status='verified'
    ORDER BY state_name,city_name,locality_name
    LIMIT 101`,
   [pin]
  );

  return reply({
   ok:true,
   pin,
   found:rows.length>0,
   truncated:rows.length>100,
   locations:rows.slice(0,100)
  });

 }catch{
  return reply({
   ok:false,
   message:"Postal lookup unavailable. Enter the location manually."
  },503);
 }
}

export const GET=maintenanceRoute(maintenanceOriginalGET);
