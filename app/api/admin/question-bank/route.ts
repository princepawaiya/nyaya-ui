import {maintenanceRoute} from "../../../../lib/maintenance-route";
import {institutionalWriteOrigin} from "../../../../lib/invitation-isolation";
import {NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {adminCookieName,verifyAdminSession} from "@/lib/admin-session";
import {mysqlAdminSessionStore} from "@/lib/mysql-admin-session";
import {getPool} from "@/lib/mysql-pool";
import {generatePaper,validateQuestion,validateSettings,type Question} from "@/lib/assessment-engine";
import type {RowDataPacket} from "mysql2";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
async function auth(req:NextRequest){
 if(process.env.SAMANJASYA_ADMIN_LOGIN_ENABLED!=="true"||process.env.SAMANJASYA_QUESTION_BANK_ENABLED!=="true")return null;
 const session=await verifyAdminSession(mysqlAdminSessionStore,req.cookies.get(adminCookieName)?.value).catch(()=>null);
 return session?.roles.includes("registrar")?session:null;
}
function decode(v:unknown):Question{return typeof v==="string"?JSON.parse(v):v as Question;}
const latest="SELECT q.* FROM assessment_question_versions q JOIN (SELECT question_id,MAX(version) version FROM assessment_question_versions GROUP BY question_id) l ON l.question_id=q.question_id AND l.version=q.version";
async function maintenanceOriginalGET(req:NextRequest){
 if(!await auth(req))return reply({message:"Question bank unavailable"},403);
 try{const [rows]=await getPool().query<RowDataPacket[]>(latest+" ORDER BY q.category,q.question_id LIMIT 5000");return reply({questions:rows.map(r=>({...decode(r.question_json),status:r.review_status}))});}catch{return reply({message:"Question bank database unavailable"},503);}
}
async function maintenanceOriginalPOST(req:NextRequest){
 const session=await auth(req);
 if(!session||!institutionalWriteOrigin(req.headers.get("origin")))return reply({message:"Access denied"},403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({message:"JSON required"},415);
 let b;try{const reader=req.body?.getReader();if(!reader)return reply({message:"Missing body"},400);let n=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2000000){await reader.cancel();return reply({message:"Import exceeds size limit"},413);}chunks.push(value);}b=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(!b||typeof b!=="object"||Array.isArray(b))throw Error();}catch{return reply({message:"Invalid request"},400);}
 if(b.action==="generate"){try{validateSettings(b.settings);const [rows]=await getPool().query<RowDataPacket[]>(latest+" WHERE q.review_status='approved' LIMIT 5001");if(rows.length>5000)return reply({message:"Bank exceeds supported size"},422);return reply({paper:generatePaper(rows.map(r=>decode(r.question_json)),b.settings)});}catch(e){const m=e instanceof Error?e.message:"";return reply({message:m.startsWith("Insufficient approved questions: ")||m==="Invalid assessment settings"||m==="Duplicate approved question"?m:"Unable to generate paper"},422);}}
 const c=await getPool().getConnection().catch(()=>null);if(!c)return reply({message:"Database unavailable"},503);
 try{
 const [locks]=await c.query<RowDataPacket[]>("SELECT GET_LOCK('samanjasya_question_bank_write',10) acquired");if(Number(locks[0].acquired)!==1)throw Error("Question bank busy; retry");
 await c.beginTransaction();
 if(b.action==="import"){
 if(!Array.isArray(b.questions)||b.questions.length<1||b.questions.length>300)throw Error("Import requires 1–300 questions");
 const items=b.questions.map((v:unknown)=>{if(!v||typeof v!=="object"||Array.isArray(v))throw Error("Invalid question");const x=v as Question;const q:Question={id:randomUUID(),version:1,category:x.category,difficulty:x.difficulty,prompt:x.prompt,options:x.options,correctIndex:x.correctIndex,explanation:x.explanation,sourceReference:x.sourceReference,sourceVersion:x.sourceVersion};validateQuestion(q);return q;});
 const norm=(v:string)=>v.trim().replace(/\s+/g," ").toLowerCase();
 const [existing]=await c.query<RowDataPacket[]>(latest);
 const seen=new Set(existing.map(r=>norm(decode(r.question_json).prompt)));
 for(const q of items){const key=norm(q.prompt);if(seen.has(key))throw Error("Duplicate question import; no questions added");seen.add(key);}
 const [count]=await c.query<RowDataPacket[]>("SELECT COUNT(DISTINCT question_id) n FROM assessment_question_versions");if(Number(count[0].n)+items.length>5000)throw Error("Bank capacity exceeded");
 for(const q of items)await c.execute("INSERT INTO assessment_question_versions(question_id,version,category,difficulty,question_json,created_by) VALUES(?,?,?,?,?,?)",[q.id,q.version,q.category,q.difficulty,JSON.stringify(q),session.userId]);
 }else if(b.action==="bulkApprove"){
 if(b.confirmed!==true)throw Error("Explicit source review required");
 if(!Array.isArray(b.questions)||b.questions.length<1||b.questions.length>300)throw Error("Approval requires 1–300 questions");
 const [approved]=await c.query<RowDataPacket[]>(latest+" WHERE q.review_status='approved'");
 const norm=(v:string)=>v.trim().replace(/\s+/g," ").toLowerCase();
 const seen=new Set(approved.map(r=>norm(decode(r.question_json).prompt)));
 const ids=new Set<string>();
 for(const item of b.questions){
 if(!item||typeof item.id!=="string"||!/^[0-9a-f-]{36}$/i.test(item.id)||!Number.isSafeInteger(item.version)||ids.has(item.id))throw Error("Invalid question reference");
 ids.add(item.id);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM assessment_question_versions WHERE question_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE",[item.id]);
 const r=rows[0];if(!r||Number(r.version)!==item.version||r.review_status!=="draft")throw Error("Question changed; refresh");
 const q=decode(r.question_json);validateQuestion(q);const key=norm(q.prompt);if(seen.has(key))throw Error("Duplicate approved question");seen.add(key);
 await c.execute("UPDATE assessment_question_versions SET review_status='approved',approved_by=?,approved_at=UTC_TIMESTAMP(3) WHERE question_id=? AND version=?",[session.userId,item.id,item.version]);
 }
 }else if(["edit","approve","retire"].includes(b.action)){
 if(typeof b.id!=="string"||!/^[0-9a-f-]{36}$/i.test(b.id)||!Number.isSafeInteger(b.version))throw Error("Invalid question reference");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT * FROM assessment_question_versions WHERE question_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE",[b.id]);const r=rows[0];if(!r||Number(r.version)!==b.version)throw Error("Question changed; refresh");
 if(b.action==="edit"){
 const x=b.question;if(!x||typeof x!=="object")throw Error("Invalid question");const q:Question={id:b.id,version:b.version+1,category:x.category,difficulty:x.difficulty,prompt:x.prompt,options:x.options,correctIndex:x.correctIndex,explanation:x.explanation,sourceReference:x.sourceReference,sourceVersion:x.sourceVersion};validateQuestion(q);
 await c.execute("INSERT INTO assessment_question_versions(question_id,version,category,difficulty,question_json,created_by) VALUES(?,?,?,?,?,?)",[q.id,q.version,q.category,q.difficulty,JSON.stringify(q),session.userId]);
 }else if(b.action==="approve"){
 if(r.review_status!=="draft"||b.confirmed!==true)throw Error("Explicit source review required");
 const q=decode(r.question_json);validateQuestion(q);
 const [others]=await c.query<RowDataPacket[]>(latest+" WHERE q.review_status='approved'");const norm=(s:string)=>s.trim().replace(/\s+/g," ").toLowerCase();if(others.some(o=>norm(decode(o.question_json).prompt)===norm(q.prompt)))throw Error("Duplicate approved question");
 await c.execute("UPDATE assessment_question_versions SET review_status='approved',approved_by=?,approved_at=UTC_TIMESTAMP(3) WHERE question_id=? AND version=?",[session.userId,b.id,b.version]);
 }else{await c.execute("UPDATE assessment_question_versions SET review_status='retired' WHERE question_id=? AND version=?",[b.id,b.version]);}
 }else throw Error("Invalid action");
 await c.commit();return reply({ok:true});
 }catch(e){await c.rollback().catch(()=>{});const m=e instanceof Error?e.message:"";return reply({message:["Invalid question","Import requires 1–300 questions","Bank capacity exceeded","Invalid question reference","Question changed; refresh","Explicit source review required","Duplicate approved question","Invalid action","Duplicate question import; no questions added","Approval requires 1–300 questions","Question bank busy; retry"].includes(m)?m:"Question bank update could not be confirmed"},422);}finally{try{await c.query("SELECT RELEASE_LOCK('samanjasya_question_bank_write')");c.release();}catch{c.destroy();}}
}

export const GET=maintenanceRoute(maintenanceOriginalGET);

export const POST=maintenanceRoute(maintenanceOriginalPOST);
