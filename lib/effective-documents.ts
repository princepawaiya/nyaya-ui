import "server-only";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {v4InstitutionalGuardsRequired,v4ProductionProtectionRequired} from "./invitation-isolation";
import {createHash} from "node:crypto";
import {readDocument} from "./private-document-storage";

// Production requires all three evidence tables; incomplete schemas fail closed.
export async function replacementSchema(c:PoolConnection){
 if(!v4InstitutionalGuardsRequired())return false;
 const [r]=await c.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_correction_requests','application_correction_replacements','application_correction_events')");
 if(Number(r[0]?.n)===0&&!v4ProductionProtectionRequired())return false;
 if(Number(r[0]?.n)!==3)throw Error("Incomplete correction schema");
 return true;
}
const mediaTypes=new Set(["application/pdf","image/jpeg","image/png"]);
function checkVersion(row:RowDataPacket){
 if(!row.original_exists||row.category!==row.original_category||!row.actor_name||!row.accepted_at||!mediaTypes.has(String(row.media_type))||!Number.isSafeInteger(Number(row.byte_count))||Number(row.byte_count)<1||! /^[a-f0-9]{64}$/.test(String(row.sha256)))throw Error("Replacement evidence metadata invalid");
}
export async function acceptedDocumentVersions(c:PoolConnection,appId:string){
 if(!await replacementSchema(c))return [];
 // The accepted event is the immutable authority for ordering. A returned or merely uploaded version is never current.
 const [rows]=await c.execute<RowDataPacket[]>("SELECT d.id,d.original_document_id,d.category,d.storage_key,d.media_type,d.byte_count,d.sha256,r.id AS request_id,e.id AS acceptance_event_id,e.actor_name,e.recorded_at AS accepted_at,o.id AS original_exists,o.category AS original_category FROM application_correction_replacements d JOIN application_correction_requests r ON r.id=d.request_id LEFT JOIN application_correction_events e ON e.request_id=r.id AND e.event='accepted' LEFT JOIN application_documents o ON o.id=d.original_document_id AND o.application_id=r.application_id WHERE r.application_id=? AND r.state='accepted' ORDER BY e.id DESC,d.id",[appId]);
 const seen=new Set<string>();for(const row of rows){checkVersion(row);if(seen.has(String(row.id)))throw Error("Duplicate replacement acceptance evidence");seen.add(String(row.id));}
 return rows;
}
export async function effectiveDocumentInventory(c:PoolConnection,appId:string,base:RowDataPacket[]){
 const versions=await acceptedDocumentVersions(c,appId);
 if(!versions.length)return base;
 const latest=new Map<string,RowDataPacket>();for(const d of versions)if(!latest.has(String(d.original_document_id)))latest.set(String(d.original_document_id),d);
 const ids=new Set(base.map(d=>String(d.id)));for(const id of latest.keys())if(!ids.has(id))throw Error("Original document unavailable");
 return base.map(d=>{
  const v=latest.get(String(d.id));if(!v)return d;
  // Preserve the native original row; project an accepted version at the read boundary.
  return {...d,id:v.id,storage_key:v.storage_key,media_type:v.media_type,byte_count:v.byte_count,sha256:v.sha256,review_status:"scanned_clean",verification_outcome:"verified",verification_notes:"Verified in correction scrutiny",original_document_id:String(d.id),version_request_id:v.request_id,version_accepted_at:v.accepted_at,version_accepted_by:v.actor_name,version_count:versions.filter(x=>String(x.original_document_id)===String(d.id)).length,prior_versions:versions.filter(x=>String(x.original_document_id)===String(d.id)&&String(x.id)!==String(v.id)).map(x=>({id:String(x.id),acceptedAt:x.accepted_at,acceptedBy:x.actor_name}))} as RowDataPacket;
 });
}
export async function assertNativeDocumentCurrent(c:PoolConnection,appId:string,documentId:string){
 const versions=await acceptedDocumentVersions(c,appId);
 if(versions.some(v=>v.original_document_id===documentId))throw Error("Historical document cannot be verified as current");
}
export async function verifyEvidenceBytes(appId:string,row:{id:unknown;byte_count:unknown;sha256:unknown}){
 const bytes=await readDocument(appId,String(row.id));if(bytes.length!==Number(row.byte_count)||createHash("sha256").update(bytes).digest("hex")!==row.sha256)throw Error("Document integrity check failed");return bytes;
}
// Caller holds application lock. The caller's existing native scope checks remain; this path additionally revalidates current roles.
export async function replacementView(c:PoolConnection,appId:string,documentId:string,s:VerifiedSession,historical:boolean){
 if(!await replacementSchema(c))return null;
 if(!s.active||!s.mfaVerified||!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now())throw Error("Access denied");
 const [roles]=await c.execute<RowDataPacket[]>("SELECT r.role FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 FOR UPDATE",[s.userId]);
 const current=roles.map(r=>String(r.role)).filter(r=>s.roles.some(x=>x===r));
 if(!current.some(r=>r==="registrar"||r==="super_admin"||r==="scrutiny_officer"))throw Error("Access denied");
 if(!current.some(r=>r==="registrar"||r==="super_admin")){const [a]=await c.execute<RowDataPacket[]>("SELECT account_id FROM institutional_authorities WHERE application_id=? AND account_id=? AND active=1 FOR UPDATE",[appId,s.userId]);if(!a.length)throw Error("Access denied");}
 const [base]=await c.execute<RowDataPacket[]>("SELECT id,category,sha256,byte_count,media_type,review_status FROM application_documents WHERE application_id=? FOR UPDATE",[appId]);
 const versions=await acceptedDocumentVersions(c,appId),effective=await effectiveDocumentInventory(c,appId,base);
 const currentRow=effective.find(d=>String(d.id)===documentId);
 if(!historical)return currentRow?{...currentRow,application_id:appId,version_kind:currentRow.original_document_id?"effective":"native"} as RowDataPacket:null;
 // A history link is explicit and only accepted superseded versions/originals are available here; pending evidence remains in the correction register.
 if(currentRow)return null;
 const old=base.find(d=>String(d.id)===documentId&&versions.some(v=>v.original_document_id===documentId));
 const prior=versions.find(d=>String(d.id)===documentId);
 const row=old??(prior?{...prior,review_status:"scanned_clean"}:null);
 return row?{...row,application_id:appId,version_kind:"historical"} as RowDataPacket:null;
}
