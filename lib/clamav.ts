import {spawn} from "node:child_process";
import {access,stat,open} from "node:fs/promises";
import {constants} from "node:fs";
import path from "node:path";
const base=()=>path.join(process.env.SAMANJASYA_PRIVATE_STORAGE??"/nonexistent","clamav");
export async function scannerReady(){
 try{
 if(process.env.SAMANJASYA_CLAMAV_ENABLED!=="true")return false;
 const b=base();await access(path.join(b,"runtime/usr/local/bin/clamscan"),constants.X_OK);
 await access("/usr/bin/flock",constants.X_OK);await access("/usr/bin/timeout",constants.X_OK);
 for(const name of ["main","daily","bytecode"]){
 let found=false;
 for(const ext of ["cld","cvd"]){try{const file=path.join(b,"database",name+"."+ext);const s=await stat(file);if(!s.isFile()||s.size<512)continue;
 // ClamAV CVD header contains the signed database build timestamp.
 const fd=await open(file,"r");let header:string;try{const buf=Buffer.alloc(512);await fd.read(buf,0,512,0);header=buf.toString("ascii");}finally{await fd.close();}
 const fields=header.split(":");const built=Number(fields[8]);if(fields[0]!=="ClamAV-VDB"||!Number.isFinite(built)||built<=0||built*1000>Date.now()+3600000)continue;
 if(name==="daily"&&Date.now()-built*1000>72*3600000)continue;
 found=true;break;}catch{}}
 if(!found)return false;
 }
 return true;
 }catch{return false;}
}
export async function scanDocument(bytes:Buffer):Promise<"clean"|"infected"|"unavailable">{
 if(!bytes.length||bytes.length>10*1024*1024||!await scannerReady())return "unavailable";
 const b=base(),p=path.join(b,"runtime/usr/local");
 return new Promise(resolve=>{
 const child=spawn("/usr/bin/flock",["-n","-E","75",path.join(b,"scan.lock"),"/usr/bin/timeout","-k","5","25",path.join(p,"bin/clamscan"),"--database="+path.join(b,"database"),"--max-filesize=10M","--max-scansize=100M","--alert-exceeds-max=yes","--alert-encrypted=yes","-"],{env:{NODE_ENV:"production",PATH:"/usr/bin:/bin",LD_LIBRARY_PATH:p+"/lib:"+p+"/lib64",HOME:b,TMPDIR:path.join(b,"tests")},stdio:["pipe","pipe","pipe"] as const});
 let output="",failed=false;const timer=setTimeout(()=>{failed=true;child.kill("SIGKILL");},30000);
 const collect=(chunk:Buffer)=>{if(output.length<65536)output+=chunk.toString("utf8");else failed=true;};
 child.stdout.on("data",collect);child.stderr.on("data",collect);child.stdin.on("error",()=>{failed=true;});
 child.on("error",()=>{clearTimeout(timer);resolve("unavailable");});
 child.on("close",(code,signal)=>{clearTimeout(timer);resolve(!failed&&!signal&&code===1?"infected":!failed&&!signal&&code===0&&/Scanned files:\s+1\b/.test(output)&&/Infected files:\s+0\b/.test(output)&&!/ERROR|WARNING/i.test(output)?"clean":"unavailable");});
 child.stdin.end(bytes);
 });
}
