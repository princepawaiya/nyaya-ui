import {Module} from "node:module";
import {syntheticSmtpEnabled} from "../lib/synthetic-mail-isolation";
// CLI only. A disabled or non-synthetic environment exits before connecting to any database.
async function main(){
 if(!syntheticSmtpEnabled()){console.log("Synthetic mail dispatcher disabled.");return;}
 const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};const original=loader._load;
 loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
 const {dispatchSyntheticBatch}=await import("../lib/application-communications"),{getPool}=await import("../lib/mysql-pool");
 try{const counts=await dispatchSyntheticBatch();console.log(JSON.stringify(counts));if(counts.uncertain)process.exitCode=1;}finally{await getPool().end();}
}
main().catch(()=>{console.error("Synthetic mail dispatcher failed; inspect restricted register.");process.exitCode=1;});
