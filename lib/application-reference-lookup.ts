import "server-only";
import type {RowDataPacket,PoolConnection} from "mysql2/promise";
import {getPool} from "./mysql-pool";

const internalPattern=
 /^SAM-[0-9]{4}-(?:[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}|[A-Z0-9]{1,24}-[0-9]{3,12})$/;

const displayPattern=
 /^[A-Z0-9]+(?:-[A-Z0-9]+)*-[0-9]{3,12}$/;

export function validApplicationReference(value:unknown):value is string{
 if(typeof value!=="string")return false;
 const ref=value.trim().toUpperCase();
 return ref.length<=140&&
  (internalPattern.test(ref)||displayPattern.test(ref));
}

export async function displayTablesAvailable(connection?:PoolConnection){
 const [rows]=await (connection??getPool()).execute<RowDataPacket[]>(
  "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_name_sequences','application_display_references','invitation_display_references','global_display_reference_registry')"
 );

 const count=Number(rows[0]?.n);

 if(count===0)return false;
 if(count!==4)throw Error("Incomplete reference migration");

 return true;
}

// Internal helper only. Caller must enforce application-level authorisation.
export async function getDisplayReference(
 applicationId:string,
 internalReference:string,
 connection?:PoolConnection
):Promise<string>{

 if(!await displayTablesAvailable(connection))
  return internalReference;

 const [rows]=await (connection??getPool()).execute<RowDataPacket[]>(
  "SELECT display_reference FROM application_display_references WHERE application_id=?",
  [applicationId]
 );

 return rows.length
  ?String(rows[0].display_reference)
  :internalReference;
}

// Resolution is not authentication.
// Never expose this helper through an unauthenticated lookup endpoint.
export async function resolveApplicationReference(
 value:string
):Promise<string|null>{

 if(!validApplicationReference(value))return null;

 const reference=value.trim().toUpperCase();

 if(internalPattern.test(reference)){
  const [rows]=await getPool().execute<RowDataPacket[]>(
   "SELECT reference FROM applications WHERE reference=? LIMIT 1",
   [reference]
  );

  if(rows.length)return String(rows[0].reference);
 }

 if(!await displayTablesAvailable())return null;

 const [rows]=await getPool().execute<RowDataPacket[]>(
  `SELECT a.reference
   FROM application_display_references d
   JOIN applications a ON a.id=d.application_id
   WHERE d.display_reference=?
   LIMIT 1`,
  [reference]
 );

 return rows.length?String(rows[0].reference):null;
}
