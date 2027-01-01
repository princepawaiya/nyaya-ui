import {authenticatedStatus,maintenanceRoot} from "../../../lib/maintenance-control";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){return authenticatedStatus(maintenanceRoot(),request.headers.get("authorization"));}
