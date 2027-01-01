import {guardedOperation,maintenanceResponse,maintenanceRoot} from "./maintenance-control";

// Preserve the exact original handler signature for Next route type validation.
export function maintenanceRoute<A extends unknown[],R>(handler:(...args:A)=>R):(...args:A)=>R{
 const wrapped=async (...args:A)=>{
  const req=args[0] as Request|undefined;
  const result=await guardedOperation(maintenanceRoot(),req?.headers?.get("authorization"),"request",()=>handler(...args));
  return result.ok?result.value:maintenanceResponse(result.decision);
 };
 return wrapped as unknown as (...args:A)=>R;
}
