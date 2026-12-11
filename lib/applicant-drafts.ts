import "server-only";
import {createHash,randomBytes,randomUUID,createCipheriv,createDecipheriv} from "node:crypto";
import type {RowDataPacket} from "mysql2";
import {getPool} from "./mysql-pool";

const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const hash=(token:string)=>createHash("sha256").update(token).digest("hex");
const key=()=>{const value=process.env.SAMANJASYA_DRAFT_KEY??"";if(!/^[a-f0-9]{64}$/i.test(value))throw Error("Draft encryption unavailable");return Buffer.from(value,"hex");};
export function draftsEnabled(){return process.env.SAMANJASYA_APPLICANT_DRAFTS_ENABLED==="true";}
const fields=new Set(["title","firstName","lastName","dob","nationality","phone","email","city","state","designation","organisation","experience","specialization","experienceSummary","totalArbitrations","soleArbitrator","coArbitrator","presidingArbitrator","awardsIssued","casesAsCounsel","domesticArbitration","internationalArbitration","primaryExpertise","secondaryExpertise","otherIndustry","panel","industries","declarationName","declarationDate"]);
export function validateDraft(input:unknown){
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid draft");
 const data:Record<string,string|string[]>={};
 for(const [k,v] of Object.entries(input)){
  if(!fields.has(k))throw Error("Invalid draft field");
  if(k==="industries"){if(!Array.isArray(v)||v.length>40||v.some(x=>typeof x!=="string"||x.length>200))throw Error("Invalid industries");data[k]=v;}
  else {if(typeof v!=="string"||v.length>10000)throw Error("Invalid field");data[k]=v;}
 }
 if(Buffer.byteLength(JSON.stringify(data))>128000)throw Error("Draft too large");
 return data;
}
function encrypt(id:string,data:unknown){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);cipher.setAAD(Buffer.from(id));const bytes=Buffer.concat([cipher.update(JSON.stringify(data),"utf8"),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString("base64");}
function decrypt(id:string,value:string){const bytes=Buffer.from(value,"base64");const d=createDecipheriv("aes-256-gcm",key(),bytes.subarray(0,12));d.setAAD(Buffer.from(id));d.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([d.update(bytes.subarray(28)),d.final()]).toString("utf8"));}
export async function createDraft(input:unknown){const data=validateDraft(input),id=randomUUID(),token=randomBytes(32).toString("base64url");await getPool().execute("INSERT INTO applicant_drafts(id,access_hash,encrypted_payload) VALUES(?,?,?)",[id,hash(token),encrypt(id,data)]);return {token};}
async function find(token:string){if(!tokenPattern.test(token))return null;const [rows]=await getPool().execute<RowDataPacket[]>("SELECT id,encrypted_payload,application_reference FROM applicant_drafts WHERE access_hash=? AND (application_reference IS NOT NULL OR updated_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY) LIMIT 1",[hash(token)]);return rows[0]??null;}
export async function saveDraft(token:string,input:unknown){const data=validateDraft(input),row=await find(token);if(!row||row.application_reference)return false;const [result]=await getPool().execute<import("mysql2").ResultSetHeader>("UPDATE applicant_drafts SET encrypted_payload=? WHERE id=? AND application_reference IS NULL AND updated_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY",[encrypt(String(row.id),data),row.id]);return result.affectedRows===1;}
export async function getDraft(token:string){const row=await find(token);if(!row)return null;if(row.application_reference)return {status:"submitted",reference:String(row.application_reference)};return {status:"draft",data:decrypt(String(row.id),String(row.encrypted_payload))};}

export async function deleteDraft(token:string){if(!tokenPattern.test(token))return false;const [result]=await getPool().execute<import("mysql2").ResultSetHeader>("DELETE FROM applicant_drafts WHERE access_hash=? AND application_reference IS NULL",[hash(token)]);return result.affectedRows===1;}
