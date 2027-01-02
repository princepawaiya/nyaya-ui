// Authentication-only local probe. Read one password from stdin, never argv,
// environment logs, source files or shell history. No database access.
import {verifyTitanMailbox} from "../lib/v41-mail-smtp";
import {validateOfficialSender} from "../lib/v41-mail-policy";
async function main(){
 if(process.env.SAMANJASYA_V41_SMTP_PROBE_ONLY!=="true"||process.argv.length!==3||process.stdin.isTTY)throw Error("Explicit probe and private stdin required");
 const address=validateOfficialSender(process.argv[2],"live");
 let password="";for await(const chunk of process.stdin){password+=chunk.toString();if(password.length>1026)throw Error("Invalid credential");}
 password=password.replace(/\r?\n$/,"");
 if(!password)throw Error("Missing credential");
 try{await verifyTitanMailbox(address,password);console.log("PASS: verified TLS SMTP authentication and QUIT; no MAIL, RCPT or DATA command sent.");}
 finally{password="";}
}
main().catch(()=>{console.error("SMTP authentication-only verification failed; check mailbox plan, SMTP permission, credentials and network. No message dispatched.");process.exitCode=1;});
