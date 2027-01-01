import {guardedOperation,maintenanceRoot} from "../lib/maintenance-control";
import {scoreExpiredAttempts} from "../lib/assessment-persistence";
import {getPool} from "../lib/mysql-pool";
async function main(){
 if(process.env.SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED!=="true"||process.env.SAMANJASYA_REVIEW_RECORDING_ENABLED!=="true"){console.log("Timeout scoring disabled by existing feature gates");return;}
 try{console.log("Expired assessments scored:",await scoreExpiredAttempts());}finally{await getPool().end();}
}
guardedOperation(maintenanceRoot(),null,"worker",main).then(r=>{if(!r.ok)console.log("Assessment worker paused during maintenance");}).catch(()=>{console.error("Assessment timeout scoring failed; retry scheduled job.");process.exitCode=1;});
