import {maintenanceRoute} from "../../../../lib/maintenance-route";
import { NextResponse } from "next/server";
async function maintenanceOriginalPOST(){return NextResponse.json({error:"Not found"},{status:404,headers:{"Cache-Control":"no-store"}});}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
