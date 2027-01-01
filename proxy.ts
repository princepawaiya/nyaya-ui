import {NextResponse,type NextRequest} from "next/server";
import {maintenanceDecision,maintenanceRoot,maintenanceResponse} from "./lib/maintenance-control";
export function proxy(request:NextRequest){
 const root=maintenanceRoot();
 const status=request.nextUrl.pathname==="/api/maintenance-status"&&(request.method==="GET"||request.method==="HEAD");
 const decision=maintenanceDecision(root,request.headers.get("authorization"),status?"status":"request");
 return decision==="allow"?NextResponse.next():maintenanceResponse(decision);
}
// No matcher exclusion: GET routes, RSC requests and all HTTP methods are included.
// Actual route and database guards independently enforce admission even if Proxy is bypassed.
