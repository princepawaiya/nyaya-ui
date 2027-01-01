import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextResponse} from "next/server";
import {newAccessCode} from "../../../../lib/application-credentials";
import {getPool} from "../../../../lib/mysql-pool";
import {referenceValid,codeValid,digest,same,privateValid,hashRecovery,verifyRecovery,matchContact} from "../../../../lib/applicant-recovery";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const deny=()=>reply({ok:false,message:"Recovery could not be verified. Check your details or request institutional assistance."},400);
async function maintenanceOriginalPOST(req:Request){
 if(process.env.SAMANJASYA_APPLICANT_TRACKING_ENABLED!=="true"||!institutionalWriteOrigin(req.headers.get("origin"))||!req.headers.get("content-type")?.startsWith("application/json"))return deny();
 try{const reader=req.body?.getReader();if(!reader)return deny();let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return deny();}chunks.push(value);}
 const raw=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(!raw||typeof raw!=="object"||Array.isArray(raw))return deny();
 const b:Record<string,string>={};for(const k of ["action","reference","code","secret","email","mobile","dob"]){if(raw[k]!==undefined&&(typeof raw[k]!=="string"||raw[k].length>256))return deny();b[k]=raw[k]??"";}
 const ref=b.reference.trim().toUpperCase();if(!referenceValid(ref)||!privateValid(b.secret)||!["setup","recover"].includes(b.action))return deny();
 const c=await getPool().getConnection();
 try{
 await c.beginTransaction();const window=Math.floor(Date.now()/900000);
 for(const [key,limit] of [["recovery:global",40],["recovery:"+ref,5]] as const){const scope=digest(key);await c.execute("INSERT IGNORE INTO admin_login_limits(scope_hash,window_id,attempts) VALUES(?,?,0)",[scope,window]);const [rows]=await c.execute<RowDataPacket[]>("SELECT window_id,attempts FROM admin_login_limits WHERE scope_hash=? FOR UPDATE",[scope]);const n=Number(rows[0].window_id)===window?Number(rows[0].attempts):0;if(n>=limit){await c.rollback();return reply({ok:false,message:"Too many attempts. Try again later or contact the institution."},429);}await c.execute("UPDATE admin_login_limits SET window_id=?,attempts=? WHERE scope_hash=?",[window,n+1,scope]);}await c.commit();
 await c.beginTransaction();const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,a.applicant_data,t.access_hash FROM applications a JOIN applicant_tracking t ON t.application_id=a.id WHERE a.reference=? FOR UPDATE",[ref]);const app=rows[0];if(!app){await c.rollback();return deny();}
 if(b.action==="setup"){if(!codeValid(b.code)||!same(String(app.access_hash),digest(b.code))){await c.rollback();return deny();}const hash=await hashRecovery(b.secret);await c.execute("INSERT INTO applicant_recovery_factors(application_id,secret_hash) VALUES(?,?) ON DUPLICATE KEY UPDATE secret_hash=VALUES(secret_hash)",[app.id,hash]);await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,'applicant','recovery_factor_set')",[app.id]);await c.commit();return reply({ok:true});}
 const [factor]=await c.execute<RowDataPacket[]>("SELECT secret_hash FROM applicant_recovery_factors WHERE application_id=? FOR UPDATE",[app.id]);const data=typeof app.applicant_data==="string"?JSON.parse(app.applicant_data):app.applicant_data;const verified=await verifyRecovery(b.secret,String(factor[0]?.secret_hash??""));if(!verified||matchContact(data,b)<2){await c.rollback();return deny();}
 const code=newAccessCode();await c.execute("UPDATE applicant_tracking SET access_hash=? WHERE application_id=?",[digest(code),app.id]);await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,'applicant','applicant_self_recovery')",[app.id]);await c.commit();return reply({ok:true,code});
 }catch{await c.rollback();return reply({ok:false,message:"Recovery temporarily unavailable. Contact empanelment@samanjasya.com."},503);}finally{c.release();}
 }catch{return deny();}
}

export const POST=maintenanceRoute(maintenanceOriginalPOST);
