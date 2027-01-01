import {lstatSync,readFileSync,readdirSync,openSync,writeFileSync,closeSync,unlinkSync} from "node:fs";
import {join} from "node:path";
import {createHash,randomUUID,timingSafeEqual} from "node:crypto";
import {AsyncLocalStorage} from "node:async_hooks";

const liveStorage="/home/u172829258/samanjasya-private";
const liveApp="/home/u172829258/domains/samanjasya-odr-empanelment.samanjasya.com";
export const liveMaintenanceRoot=liveStorage+"/v4-maintenance-control";
export type MaintenanceMode="open"|"freeze"|"operator";
type State={version:1;mode:MaintenanceMode;operatorSha256:string};
type Lease={root:string;file:string;active:boolean};
const shared=globalThis as typeof globalThis & {__samanjasyaMaintenanceLeaseV1?:AsyncLocalStorage<Lease>};
const context=shared.__samanjasyaMaintenanceLeaseV1??=new AsyncLocalStorage<Lease>();
export const releaseKind="candidate";

// Cannot be disabled by a production feature flag; isolated test override is intentionally narrow.
export function maintenanceRoot():string|null{
 const e=process.env;
 if(e.HOME==="/home/u172829258"||e.SAMANJASYA_PRIVATE_STORAGE===liveStorage||e.SAMANJASYA_PRIVATE_STORAGE?.startsWith(liveStorage+"/")||process.cwd()===liveApp||process.cwd().startsWith(liveApp+"/")||process.cwd().startsWith(liveStorage+"/"))return liveMaintenanceRoot;
 if(e.DB_HOST==="127.0.0.1"&&e.DB_PORT==="33078"&&e.DB_NAME==="sam_ci_invitation"&&e.SAMANJASYA_MAINTENANCE_TEST_ROOT?.startsWith("/"))return e.SAMANJASYA_MAINTENANCE_TEST_ROOT;
 return null;
}
function privatePath(p:string,dir:boolean){
 const s=lstatSync(p);
 if((dir?!s.isDirectory():!s.isFile())||(s.mode&0o077)!==0||(typeof process.getuid==="function"&&s.uid!==process.getuid()))throw Error("Maintenance control permissions");
}
export function readMaintenanceState(root:string):State{
 privatePath(root,true);privatePath(join(root,"leases"),true);
 const p=join(root,"state.json");privatePath(p,false);
 const s=JSON.parse(readFileSync(p,"utf8")) as State;
 if(s.version!==1||!["open","freeze","operator"].includes(s.mode)||typeof s.operatorSha256!=="string"||!/^[a-f0-9]{64}$/.test(s.operatorSha256))throw Error("Invalid maintenance control");
 return s;
}
export function operatorAuthorized(s:State,authorization:string|null|undefined){
 // Dedicated random 256-bit temporary credential, sent only in HTTPS Authorization.
 if(!authorization||authorization.length>180)return false;
 const m=/^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization);
 if(!m)return false;
 const decoded=Buffer.from(m[1],"base64").toString("utf8");
 const v=/^v4operator:([a-f0-9]{64})$/.exec(decoded);
 if(!v)return false;
 const actual=createHash("sha256").update(v[1]).digest();
 return timingSafeEqual(actual,Buffer.from(s.operatorSha256,"hex"));
}
export function maintenanceDecision(root:string|null,authorization:string|null|undefined,kind:"request"|"worker"|"status"="request"){
 if(!root)return kind==="status"?"unavailable":"allow";
 try{
  const s=readMaintenanceState(root);
  if(kind==="status")return operatorAuthorized(s,authorization)?"allow":"challenge";
  if(s.mode==="open")return "allow";
  if(s.mode==="operator"&&kind==="request")return operatorAuthorized(s,authorization)?"allow":"challenge";
  return "blocked";
 }catch{return "unavailable";}
}
export function maintenanceResponse(decision:string){
 const headers:Record<string,string>={"Cache-Control":"private, no-store, max-age=0","Content-Type":"text/plain; charset=utf-8","X-Robots-Tag":"noindex","Vary":"Authorization"};
 if(decision==="challenge"){headers["WWW-Authenticate"]='Basic realm="Samanjasya protected release", charset="UTF-8"';return new Response("Operator authentication required.",{status:401,headers});}
 headers["Retry-After"]="120";
 return new Response("Samanjasya is temporarily undergoing scheduled maintenance. Please try again later.",{status:503,headers});
}
function dispose(lease:Lease){
 lease.active=false;
 try{unlinkSync(lease.file);}catch{console.error("Maintenance lease cleanup failed; drain requires review.");}
}
// Create lease BEFORE re-reading the state. Freeze + empty lease directory is a barrier:
// a request which starts after the drain may create a temporary lease but cannot execute business code.
export async function guardedOperation<T>(root:string|null,authorization:string|null|undefined,kind:"request"|"worker",work:()=>Promise<T>|T):Promise<{ok:true;value:T}|{ok:false;decision:string}>{
 const first=maintenanceDecision(root,authorization,kind);
 if(first!=="allow")return {ok:false,decision:first};
 if(!root)return {ok:true,value:await work()};
 const previous=context.getStore();
 if(previous?.active&&previous.root===root)return {ok:true,value:await work()};
 const file=join(root,"leases",process.pid+"-"+randomUUID()+".lease");
 let fd:number|undefined;
 try{fd=openSync(file,"wx",0o600);writeFileSync(fd,JSON.stringify({pid:process.pid,started:Date.now(),kind}));closeSync(fd);fd=undefined;}
 catch{if(fd!==undefined)try{closeSync(fd);}catch{}return {ok:false,decision:"unavailable"};}
 const lease:Lease={root,file,active:true};
 try{
  const second=maintenanceDecision(root,authorization,kind);
  if(second!=="allow")return {ok:false,decision:second};
  return {ok:true,value:await context.run(lease,work)};
 }finally{dispose(lease);}
}
export function assertMaintenanceLease(){
 const root=maintenanceRoot();
 if(!root)return;
 const lease=context.getStore();
 if(!lease?.active||lease.root!==root)throw Error("Database access requires maintenance admission");
}
export function authenticatedStatus(root:string|null,authorization:string|null|undefined){
 const d=maintenanceDecision(root,authorization,"status");
 if(d!=="allow"||!root)return maintenanceResponse(d);
 try{
  const s=readMaintenanceState(root),leases=readdirSync(join(root,"leases"));
  // Unexpected entries are counted too; never silently treat them as drained.
  return Response.json({version:1,release:releaseKind,mode:s.mode,activeLeases:leases.length},{headers:{"Cache-Control":"private, no-store, max-age=0","Vary":"Authorization","X-Robots-Tag":"noindex"}});
 }catch{return maintenanceResponse("unavailable");}
}
