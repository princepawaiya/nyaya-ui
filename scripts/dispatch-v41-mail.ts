import {Module} from "node:module";
import {liveDispatchEnabled} from "../lib/v41-mail-policy";
import {guardedOperation,maintenanceRoot} from "../lib/maintenance-control";
async function main(){
 if(!liveDispatchEnabled()){console.log("V4.1 live dispatcher disabled.");return;}
 const root=maintenanceRoot();if(!root)throw Error("Production maintenance protection required");
 const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown},original=loader._load;
 loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
 const run=await guardedOperation(root,null,"worker",async()=>{
  const {dispatchLiveV41Batch}=await import("../lib/v41-mail-store"),{getPool}=await import("../lib/mysql-pool");
  try{return await dispatchLiveV41Batch();}finally{await getPool().end();}
 });
 if(!run.ok){console.log("V4.1 dispatcher paused by maintenance.");return;}
 console.log(JSON.stringify(run.value));if(run.value.uncertain||run.value.failed)process.exitCode=1;
}
main().catch(()=>{console.error("V4.1 dispatcher stopped; inspect the restricted register. Do not retry claimed messages.");process.exitCode=1;});
