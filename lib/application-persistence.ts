import {createHash} from "node:crypto";
import {newAccessCode,formatReference,referenceYear} from "./application-credentials";
import { buildAcceptanceRecord } from "./acceptance-record";
import { validateApplication } from "./application-validation";
import { storeDocument } from "./private-document-storage";

type RecordData = ReturnType<typeof buildAcceptanceRecord>;
type ValidApplication = Extract<ReturnType<typeof validateApplication>, {ok:true}>;
type StoredDocument = Awaited<ReturnType<typeof storeDocument>>;
export interface Transaction {
 query(sql:string, params:unknown[]):Promise<unknown>;
 nextReferenceSerial?(year:number):Promise<number>;
 nextDisplayReference?(applicationId:string,fullName:string):Promise<string|null>;
 queueAcknowledgement?(input:{id:string;reference:string;email:unknown;code:string;consent:boolean}):Promise<void>;
}
export interface Database {
 // Adapter must use a single connection, BEGIN/COMMIT/ROLLBACK and release it.
 transaction<T>(work:(tx:Transaction)=>Promise<T>):Promise<T>;
}
// Internal integration only. Caller must enforce approved policies, malware scanning,
// request limits, idempotency and orphan-file reconciliation before enabling submissions.
export async function persistApplication(db:Database, application:ValidApplication, acceptance:RecordData, documents: Array<StoredDocument & {category:string}>) {
 if (!application.ok || acceptance.applicantName !== application.data.declarationName || acceptance.declarationDate !== application.data.declarationDate) throw new Error("Acceptance mismatch");
 if (documents.length !== application.documents.length || new Set(documents.map(d=>d.category)).size !== documents.length || documents.some(d=>!application.documents.some(a=>a.category===d.category) || !d.storageKey.startsWith(acceptance.applicationId+"/"))) throw new Error("Document mismatch");
 const trackingCode=newAccessCode();
 return db.transaction(async tx=>{
  const year=referenceYear(acceptance.acceptedAt);
  const serial=tx.nextReferenceSerial?await tx.nextReferenceSerial(year):0;
  const reference=serial?formatReference(year,String(application.data.firstName??""),serial):acceptance.reference;
  await tx.query("INSERT INTO applications (id,reference,applicant_data,status,created_at) VALUES ($1,$2,$3::jsonb,$4,$5)",[acceptance.applicationId,reference,JSON.stringify(application.data),"received",acceptance.acceptedAt]);
  for (const d of documents) await tx.query("INSERT INTO application_documents (id,application_id,category,storage_key,media_type,byte_count,sha256,review_status) VALUES ($1,$2,$3,$4,$5,$6,$7,'scanned_clean')",[d.id,acceptance.applicationId,d.category,d.storageKey,d.mediaType,d.byteCount,d.sha256]);
  await tx.query("INSERT INTO application_acceptances (application_id,accepted_at,applicant_name,declaration_date,rules_version,rules_sha256,privacy_version,privacy_sha256,acceptance_text,truth_accepted,discretion_accepted,rules_accepted,privacy_accepted) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13)",[acceptance.applicationId,acceptance.acceptedAt,acceptance.applicantName,acceptance.declarationDate,acceptance.rulesVersion,acceptance.rulesSha256,acceptance.privacyVersion,acceptance.privacySha256,JSON.stringify(acceptance.acceptanceText),acceptance.truthAccepted,acceptance.discretionAccepted,acceptance.rulesAccepted,acceptance.privacyAccepted]);
  await tx.query("INSERT INTO application_audit (application_id,actor_id,event_type) VALUES ($1,$2,$3)",[acceptance.applicationId,"submission-service","application_received"]);
  await tx.query("INSERT INTO applicant_tracking (application_id,access_hash) VALUES ($1,$2)",[acceptance.applicationId,createHash("sha256").update(trackingCode).digest("hex")]);
  const displayReference=tx.nextDisplayReference
   ?await tx.nextDisplayReference(
     acceptance.applicationId,
     acceptance.applicantName
    )
   :null;

  if(tx.queueAcknowledgement)await tx.queueAcknowledgement({id:acceptance.applicationId,reference:displayReference??reference,email:application.data.email,code:trackingCode,consent:acceptance.privacyAccepted});

  return {
   reference,
   ...(displayReference?{displayReference}:{}),
   acceptedAt:acceptance.acceptedAt,
   trackingCode
  };
 });
}
