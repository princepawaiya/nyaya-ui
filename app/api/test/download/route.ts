import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {NextResponse} from "next/server";
async function maintenanceOriginalGET(){
 return NextResponse.json({success:false,message:"Certificates are issued through authorised institutional administration."},{status:410,headers:{"Cache-Control":"no-store"}});
}

export const GET=maintenanceRoute(maintenanceOriginalGET);
