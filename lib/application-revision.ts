import {effectiveDocumentInventory} from "./effective-documents";
import {correctionEnabled,validateScopedRevision} from "./correction-policy";
import {revisionCorrection,parsedScope,completeCorrectionRevision,correctionSchema} from "./application-corrections";
import {getPool} from "./mysql-pool";
import {digest,same,codeValid,referenceValid} from "./applicant-recovery";
import {validateApplication} from "./application-validation";
import {buildAcceptanceRecord} from "./acceptance-record";
import {storeDocument} from "./private-document-storage";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
type Policies={rules:{version:string;bytes:Buffer};privacy:{version:string;bytes:Buffer}};
export async function loadRevisionState(c:PoolConnection,reference:string,code:string){
 if(!referenceValid(reference)||!codeValid(code))return null;
 const [apps]=await c.execute<RowDataPacket[]>("SELECT a.id,a.applicant_data,t.access_hash FROM applications a JOIN applicant_tracking t ON t.application_id=a.id WHERE a.reference=? FOR UPDATE",[reference]);const a=apps[0];
 if(!a||!same(String(a.access_hash),digest(code)))return null;
 const [stages]=await c.execute<RowDataPacket[]>("SELECT (SELECT outcome FROM application_scrutiny WHERE application_id=? ORDER BY id DESC LIMIT 1) AS scrutiny,(SELECT outcome FROM application_eligibility_reviews WHERE application_id=? ORDER BY id DESC LIMIT 1) AS eligibility,EXISTS(SELECT 1 FROM application_assessment_records WHERE application_id=?) AS assessed,EXISTS(SELECT 1 FROM application_training_records WHERE application_id=?) AS trained,EXISTS(SELECT 1 FROM institutional_decisions WHERE application_id=?) AS decided,EXISTS(SELECT 1 FROM application_revisions WHERE application_id=?) AS revised",(Array(6).fill(a.id)));
 const p=stages[0];const [baseDocs]=await c.execute<RowDataPacket[]>("SELECT * FROM application_documents WHERE application_id=? ORDER BY category FOR UPDATE",[a.id]);
 const docs=await effectiveDocumentInventory(c,String(a.id),baseDocs);
 const [accept]=await c.execute<RowDataPacket[]>("SELECT * FROM application_acceptances WHERE application_id=? FOR UPDATE",[a.id]);
 const allowed=!Number(p.assessed)&&!Number(p.trained)&&!Number(p.decided)&&(p.scrutiny==="clarification_required"||p.eligibility==="clarification_required")&&(!p.eligibility||["pending","clarification_required"].includes(p.eligibility));
 // A revision does not overwrite a determination. A fresh scrutiny request is required after each revision.
 const [last]=await c.execute<RowDataPacket[]>("SELECT EXISTS(SELECT 1 FROM application_revisions r WHERE r.application_id=? AND r.recorded_at>=COALESCE((SELECT MAX(recorded_at) FROM application_scrutiny WHERE application_id=?),'1000-01-01') AND r.recorded_at>=COALESCE((SELECT MAX(recorded_at) FROM application_eligibility_reviews WHERE application_id=?),'1000-01-01')) AS already",[a.id,a.id,a.id]);
 const correction=await revisionCorrection(c,String(a.id));
 let linked=false;if(await correctionSchema(c)){const [links]=await c.execute<RowDataPacket[]>("SELECT 1 FROM invitation_handovers WHERE application_id=?",[a.id]);linked=links.length>0;}
 return {correction,id:String(a.id),data:typeof a.applicant_data==="string"?JSON.parse(a.applicant_data):a.applicant_data,docs,acceptance:accept[0],allowed:linked||correctionEnabled()?allowed&&!!correction:allowed&&!Number(last[0].already)};
}
export async function reviseApplication(reference:string,code:string,input:FormData,policies:Policies,presented:{rulesSha256:string;privacySha256:string},requestId:string,scan:(b:Buffer[])=>Promise<string>){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))throw Error("Invalid revision request");
 const c=await getPool().getConnection();
 try{await c.beginTransaction();const initialState=await loadRevisionState(c,reference,code);if(!initialState||!initialState.allowed||!initialState.acceptance)throw Error("Revision unavailable");
 const state=initialState;
 const categories=state.docs.filter(d=>d.review_status==="scanned_clean").map(d=>String(d.category));
 const application=validateApplication(input,categories);if(!application.ok){await c.rollback();return {ok:false as const,errors:application.errors};}
 const acceptance=buildAcceptanceRecord(application,policies.rules,policies.privacy,presented);
 // Contact identity is unchanged during clarification. Contact changes require separately verified institutional action.
 if(application.data.email!==state.data.email||application.data.phone!==state.data.phone)throw Error("Registered contact details cannot be changed here");
 // Retain existing documents; replacement of an already recorded category is deferred to institutional handling.
 if(state.correction)validateScopedRevision(parsedScope(state.correction),state.data,application.data,application.documents.map(d=>d.category));
 if(!state.correction&&application.documents.some(d=>state.docs.some(old=>old.category===d.category)))throw Error("Existing documents cannot be replaced here; contact the Registrar");
 const snapshot=JSON.stringify({data:state.data,docs:state.docs,acceptance:state.acceptance,correction:state.correction?.id});
 await c.commit();
 const buffers=await Promise.all(application.documents.map(async d=>({category:d.category,bytes:Buffer.from(await d.file.arrayBuffer())})));
 const verdict=await scan(buffers.map(d=>d.bytes));if(verdict!=="clean")return {ok:false as const,errors:[verdict==="infected"?"One or more documents failed security screening.":"Document scanner temporarily unavailable. Please retry after checking your files."]};
 await c.beginTransaction();const current=await loadRevisionState(c,reference,code);if(!current?.allowed||JSON.stringify({data:current.data,docs:current.docs,acceptance:current.acceptance,correction:current.correction?.id})!==snapshot)throw Error("Application changed during screening");
 if(state.correction&&buffers.some(d=>d.category==="photograph"&&d.bytes.subarray(0,5).toString()==="%PDF-"))throw Error("Photograph must be JPEG or PNG");
 const stored=[];for(const d of buffers)stored.push({...await storeDocument(state.id,d.category,d.bytes),category:d.category});
 await c.execute("INSERT INTO application_revisions(id,application_id,previous_data,previous_acceptance,previous_documents,revised_data,revised_acceptance,revised_documents) VALUES(?,?,?,?,?,?,?,?)",[requestId,state.id,JSON.stringify(state.data),JSON.stringify(state.acceptance),JSON.stringify(state.docs),JSON.stringify(application.data),JSON.stringify(acceptance),JSON.stringify(stored)]);
 for(const d of stored){
 const old=state.docs.find(x=>x.category===d.category);
 if(old&&state.correction){await c.execute("INSERT INTO application_correction_replacements(id,request_id,category,original_document_id,storage_key,media_type,byte_count,sha256) VALUES(?,?,?,?,?,?,?,?)",[d.id,state.correction.id,d.category,old.original_document_id??old.id,d.storageKey,d.mediaType,d.byteCount,d.sha256]);continue;}
 await c.execute("INSERT INTO application_documents(id,application_id,category,storage_key,media_type,byte_count,sha256,review_status) VALUES(?,?,?,?,?,?,?,'scanned_clean')",[d.id,state.id,d.category,d.storageKey,d.mediaType,d.byteCount,d.sha256]);}
 await c.execute("UPDATE applications SET applicant_data=? WHERE id=?",[JSON.stringify(application.data),state.id]);
 await c.execute("UPDATE application_acceptances SET accepted_at=UTC_TIMESTAMP(3),applicant_name=?,declaration_date=?,rules_version=?,rules_sha256=?,privacy_version=?,privacy_sha256=?,acceptance_text=?,truth_accepted=1,discretion_accepted=1,rules_accepted=1,privacy_accepted=1 WHERE application_id=?",[acceptance.applicantName,acceptance.declarationDate,acceptance.rulesVersion,acceptance.rulesSha256,acceptance.privacyVersion,acceptance.privacySha256,JSON.stringify(acceptance.acceptanceText),state.id]);
 if(state.correction)await completeCorrectionRevision(c,state.correction,state.id,requestId);
 await c.execute("INSERT INTO application_audit(application_id,actor_id,event_type) VALUES(?,'applicant','application_resubmitted')",[state.id]);await c.commit();return {ok:true as const,reference,acceptedAt:acceptance.acceptedAt,trackingCode:code,documentCount:state.docs.length+stored.filter(d=>!state.docs.some(old=>old.category===d.category)).length};
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
