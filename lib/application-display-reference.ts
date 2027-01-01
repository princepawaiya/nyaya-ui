import {createHash,createHmac} from "node:crypto";
import type {MysqlConnection} from "./mysql-adapter";
import type {RowDataPacket} from "mysql2/promise";

function normalizeNameStem(fullName:string):string{
 const normalized=fullName.normalize("NFKC").trim()
  .replace(/\s+/g," ").toUpperCase();

 if(!normalized)throw Error("Applicant name required");

 const ascii=normalized.normalize("NFKD")
  .replace(/[\u0300-\u036f]/g,"")
  .replace(/[^A-Z0-9]+/g,"-")
  .replace(/^-+|-+$/g,"");

 if(ascii&&/^[A-Z0-9 -]+$/.test(
  normalized.normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
 )&&ascii.length<=120)return ascii;

 const suffix=createHash("sha256")
  .update(normalized).digest("hex").slice(0,24).toUpperCase();

 return (ascii.slice(0,80).replace(/-+$/g,"")||"APPLICANT")
  +"-"+suffix;
}

export function normalizeReferenceName(fullName:string):string{
 const stem=normalizeNameStem(fullName);
 if(stem==="SAM"||stem.startsWith("SAM-")){
  return "APPLICANT-"+stem.slice(0,70)+"-"+createHash("sha256")
   .update(stem).digest("hex").slice(0,24).toUpperCase();
 }
 return stem;
}

export function referenceSequenceKey(
 name:string,
 secret=process.env.SAMANJASYA_REFERENCE_SEQUENCE_KEY
):string{
 if(!secret||!/^[a-fA-F0-9]{64}$/.test(secret))
  throw Error("Reference sequence configuration unavailable");

 return createHmac("sha256",Buffer.from(secret,"hex"))
  .update("samanjasya:reference-sequence:v1:")
  .update(normalizeReferenceName(name))
  .digest("hex");
}

// Caller must hold the owning record lock and an active transaction.
async function allocateReference(
 c:MysqlConnection,
 recordId:string,
 fullName:string,
 kind:"application"|"invitation"
):Promise<string>{
 const table=kind==="application"
  ?"application_display_references"
  :"invitation_display_references";
 const column=kind==="application"?"application_id":"draft_id";

 // The caller holds the owning record lock.
 // Avoid locking a missing alias row before acquiring
 // the shared sequence lock under REPEATABLE READ.
 const [existing]=await c.query(
  "SELECT display_reference FROM "+table+" WHERE "+column+"=?",
  [recordId]
 ) as [RowDataPacket[],unknown];

 if(existing.length)return String(existing[0].display_reference);

 const displayName=normalizeReferenceName(fullName);
 const nameKey=referenceSequenceKey(fullName);

 await c.query(
  "INSERT INTO application_name_sequences(name_key,last_serial) VALUES (?,0) ON DUPLICATE KEY UPDATE name_key=name_key",
  [nameKey]
 );

 const [rows]=await c.query(
  "SELECT last_serial FROM application_name_sequences WHERE name_key=? FOR UPDATE",
  [nameKey]
 ) as [RowDataPacket[],unknown];

 const serial=Number(rows[0]?.last_serial)+1;

 if(!Number.isSafeInteger(serial)||serial<1||serial>999999999999)
  throw Error("Invalid display reference sequence");

 const reference=displayName+"-"+String(serial).padStart(3,"0");

 // Reserve the reference globally before issuing it.
 // A duplicate reservation must fail the owning transaction.
 await c.query(
  "INSERT INTO global_display_reference_registry(display_reference,record_type,record_id,name_key,serial_number) VALUES (?,?,?,?,?)",
  [reference,kind,recordId,nameKey,serial]
 );

 await c.query(
  "UPDATE application_name_sequences SET last_serial=? WHERE name_key=?",
  [serial,nameKey]
 );

 await c.query(
  "INSERT INTO "+table+"("+column+",name_key,serial_number,display_reference) VALUES (?,?,?,?)",
  [recordId,nameKey,serial,reference]
 );

 return reference;
}

export async function allocateDisplayReference(
 c:MysqlConnection,
 applicationId:string,
 fullName:string
):Promise<string>{
 return allocateReference(c,applicationId,fullName,"application");
}

export async function allocateInvitationDisplayReference(
 c:MysqlConnection,
 draftId:string,
 fullName:string
):Promise<string>{
 return allocateReference(c,draftId,fullName,"invitation");
}
