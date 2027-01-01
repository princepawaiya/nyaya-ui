import {headers} from "next/headers";
import {guardedOperation,maintenanceRoot} from "./maintenance-control";

// Only server-side dynamic pages/layouts with DB/session/business access are wrapped.
export function maintenancePage<A extends unknown[],R>(render:(...args:A)=>R):(...args:A)=>R{
 const wrapped=async (...args:A)=>{
  const root=maintenanceRoot();
  const authorization=root?(await headers()).get("authorization"):null;
  const result=await guardedOperation(root,authorization,"request",()=>render(...args));
  if(!result.ok)throw Error("Scheduled maintenance");
  return result.value;
 };
 return wrapped as unknown as (...args:A)=>R;
}
