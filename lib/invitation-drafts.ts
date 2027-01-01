import {invitationWorkflowEnvironment} from "./invitation-isolation";
import "server-only";
import {randomUUID} from "node:crypto";
import type {RowDataPacket,PoolConnection} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {allocateInvitationDisplayReference} from "./application-display-reference";
import {invitationAccess,validateInvitationProfile,validateExemption,sealInvitation,openInvitation,invitationKey} from "./invitation-profile";
export const validDraftId=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export const invitationEnabled=()=>process.env.SAMANJASYA_INVITATIONS_ENABLED==="true" && invitationWorkflowEnvironment();
function guard(session:VerifiedSession,action:"draft"|"exemption"="draft"){
 if(!invitationEnabled())throw Error("Unavailable");
 invitationKey();
 return invitationAccess(session,action);
}
async function actor(c:PoolConnection,session:VerifiedSession,action:"draft"|"exemption"="draft"){
 const id=guard(session,action);
 const [accounts]=await c.execute<RowDataPacket[]>("SELECT display_name FROM admin_accounts WHERE id=? AND active=1 FOR UPDATE",[id]);
 const [roles]=await c.execute<RowDataPacket[]>("SELECT role FROM admin_roles WHERE account_id=? FOR UPDATE",[id]);
 const name=accounts[0]?.display_name;
 const role=roles.some(r=>r.role==="registrar")&&session.roles.includes("registrar")?"registrar":action==="draft"&&roles.some(r=>r.role==="super_admin")&&session.roles.includes("super_admin")?"super_admin":null;
 if(typeof name!=="string"||!name.trim()||!role)throw Error("Access denied");
 return {id,name,role};
}
async function invitationReferenceTableAvailable(){
 const [rows]=await getPool().execute<RowDataPacket[]>(
  "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_name_sequences','application_display_references','invitation_display_references','global_display_reference_registry')"
 );
 const count=Number(rows[0]?.n);
 if(count!==0&&count!==4)
  throw Error("Incomplete reference migrations");
 return count===4;
}

export async function invitationListLabels(
 c:PoolConnection,
 ids:string[]
){
 if(!ids.length)return [];
 if(ids.length>100||ids.some(id=>!validDraftId(id)))
  throw Error("Invalid invitation selection");

 const [tables]=await c.execute<RowDataPacket[]>(
  "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_name_sequences','application_display_references','invitation_display_references','global_display_reference_registry')"
 );
 const count=Number(tables[0]?.n);
 if(count!==0&&count!==4)
  throw Error("Incomplete reference migrations");

 const available=count===4;
 const placeholders=ids.map(()=>"?").join(",");
 const [rows]=await c.execute<RowDataPacket[]>(
  "SELECT d.id,d.payload,"+
  (available?"r.display_reference":"NULL")+
  " AS display_reference FROM invitation_drafts d"+
  (available?" LEFT JOIN invitation_display_references r ON r.draft_id=d.id":"")+
  " WHERE d.id IN ("+placeholders+")",
  ids
 );

 const labels=new Map(rows.map(r=>{
  const id=String(r.id);
  const profile=openInvitation(
   Buffer.from(r.payload),id+":profile"
  ) as Record<string,unknown>;
  const applicantName=[
   profile.firstName,profile.middleName,profile.lastName
  ].filter(v=>typeof v==="string"&&v.trim()).join(" ");
  return [id,{
   id,
   applicantName:applicantName||"Name not recorded",
   displayReference:r.display_reference
    ?String(r.display_reference):null
  }] as const;
 }));

 return ids.flatMap(id=>{
  const label=labels.get(id);
  return label?[label]:[];
 });
}

export async function listInvitationDrafts(session:VerifiedSession){
 guard(session);
 const available=await invitationReferenceTableAvailable();
 const [rows]=await getPool().execute<RowDataPacket[]>(
  "SELECT d.id,d.payload,d.revision,d.created_at,d.updated_at,"+
  (available?"r.display_reference":"NULL")+
  " AS display_reference FROM invitation_drafts d"+
  (available?" LEFT JOIN invitation_display_references r ON r.draft_id=d.id":"")+
  " ORDER BY d.updated_at DESC,d.id DESC LIMIT 100"
 );
 return rows.map(x=>({id:String(x.id),
 applicantName:(()=>{
  const profile=openInvitation(
   Buffer.from(x.payload),String(x.id)+":profile"
  ) as Record<string,unknown>;
  return [profile.firstName,profile.middleName,profile.lastName]
   .filter(v=>typeof v==="string"&&v.trim()).join(" ")
   ||"Name not recorded";
 })(),
 displayReference:x.display_reference?String(x.display_reference):null,
 revision:Number(x.revision),createdAt:x.created_at,updatedAt:x.updated_at}));
}
export async function readInvitationDraft(session:VerifiedSession,id:string){
 guard(session);if(!validDraftId(id))throw Error("Invalid draft");
 const available=await invitationReferenceTableAvailable();
 const [rows]=await getPool().execute<RowDataPacket[]>(
  "SELECT d.id,d.payload,d.revision,d.updated_at,"+
  (available?"r.display_reference":"NULL")+
  " AS display_reference FROM invitation_drafts d"+
  (available?" LEFT JOIN invitation_display_references r ON r.draft_id=d.id":"")+
  " WHERE d.id=?",[id]
 );
 if(!rows.length)throw Error("Not found");
 const [events]=await getPool().execute<RowDataPacket[]>("SELECT actor_name,actor_role,event_type,encrypted_detail,recorded_at FROM invitation_draft_events WHERE draft_id=? ORDER BY id DESC LIMIT 100",[id]);
 return {id,
 displayReference:rows[0].display_reference?String(rows[0].display_reference):null,
 revision:Number(rows[0].revision),profile:openInvitation(Buffer.from(rows[0].payload),id+":profile"),history:events.map(e=>({actorName:e.actor_name,actorRole:e.actor_role,event:e.event_type,recordedAt:e.recorded_at,detail:e.event_type==="assessment_exemption_evidence"&&e.encrypted_detail?openInvitation(Buffer.from(e.encrypted_detail),id+":event"):null}))};
}
export async function saveInvitationDraft(session:VerifiedSession,id:string|undefined,expectedRevision:unknown,raw:unknown){
 guard(session);
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid profile");
 const incoming={...raw} as Record<string,unknown>;
 delete incoming.pan;
 delete incoming.address;
 const profile=validateInvitationProfile(incoming);
 if(id!==undefined&&(!validDraftId(id)||!Number.isSafeInteger(expectedRevision)||Number(expectedRevision)<1))throw Error("Invalid draft");
 const draftId=id??randomUUID(),c=await getPool().getConnection();
 try{
  await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
  await c.beginTransaction();const a=await actor(c,session);let revision=1;
  if(id){
   const [rows]=await c.execute<RowDataPacket[]>("SELECT revision,payload FROM invitation_drafts WHERE id=? FOR UPDATE",[id]);
   if(!rows.length)throw Error("Not found");
   if(Number(rows[0].revision)!==expectedRevision)throw Error("Revision conflict");
   const historical=openInvitation(
    rows[0].payload,draftId+":profile"
   ) as Record<string,unknown>;

   for(const field of ["pan","address"] as const){
    const previous=historical[field];
    if(typeof previous==="string")profile[field]=previous;
    else if(previous!==undefined)throw Error("Invalid historical profile field");
   }

   revision=Number(expectedRevision)+1;
   await c.execute("UPDATE invitation_drafts SET payload=?,revision=?,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?",[sealInvitation(profile,draftId+":profile"),revision,draftId]);
  }else await c.execute("INSERT INTO invitation_drafts(id,payload,created_by) VALUES(?,?,?)",[draftId,sealInvitation(profile,draftId+":profile"),a.id]);
  await c.execute("INSERT INTO invitation_draft_events(draft_id,actor_id,actor_name,actor_role,event_type,encrypted_detail) VALUES(?,?,?,?,?,?)",[draftId,a.id,a.name,a.role,id?"draft_updated":"draft_created",sealInvitation({revision,profile},draftId+":event")]);
  const pin=profile.pinCode?.trim()??"";
  const state=profile.state?.trim()??"";
  const city=profile.city?.trim()??"";
  const country=profile.country?.trim()??"";

  if(/^india$/i.test(country)&&
     /^[1-9][0-9]{5}$/.test(pin)&&
     state.length>=2&&state.length<=120&&
     city.length>=2&&city.length<=120&&
     !/[\\u0000-\\u001f]/.test(state+city)){

   const [tables]=await c.execute<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='postal_directory'"
   );

   if(Number(tables[0]?.n)===1){
    const [known]=await c.execute<RowDataPacket[]>(
     "SELECT id FROM postal_directory WHERE pin_code=? AND state_name=? AND city_name=? LIMIT 1",
     [pin,state,city]
    );

    if(!known.length){
     await c.execute(
      "INSERT INTO postal_directory(pin_code,state_name,city_name,locality_name,source_type,verification_status) VALUES (?,?,?,'','manual','pending') ON DUPLICATE KEY UPDATE id=id",
      [pin,state,city]
     );
    }
   }
  }

  const [referenceTables]=await c.execute<RowDataPacket[]>(
   "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('application_name_sequences','application_display_references','invitation_display_references','global_display_reference_registry')"
  );

  const referenceTableCount=Number(referenceTables[0]?.n);
  let displayReference:string|undefined;

  if(referenceTableCount===4){
   const fullName=[profile.firstName,profile.lastName]
    .filter(Boolean).join(" ");

   displayReference=await allocateInvitationDisplayReference(
    c,draftId,fullName
   );
  }else if(referenceTableCount!==0){
   throw Error("Incomplete reference migrations");
  }

  await c.commit();
  return {id:draftId,revision,...(displayReference?{displayReference}:{})};
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
// This records formal evidence only; it does not set assessment or training outcomes.
export async function recordInvitationExemption(session:VerifiedSession,id:string,expectedRevision:unknown,raw:unknown){
 guard(session,"exemption");if(!validDraftId(id)||!Number.isSafeInteger(expectedRevision)||Number(expectedRevision)<1)throw Error("Invalid draft");
 const evidence=validateExemption(raw),c=await getPool().getConnection();
 try{
  await c.beginTransaction();const a=await actor(c,session,"exemption");
  const [rows]=await c.execute<RowDataPacket[]>("SELECT revision FROM invitation_drafts WHERE id=? FOR UPDATE",[id]);
  if(!rows.length)throw Error("Not found");
  if(Number(rows[0].revision)!==expectedRevision)throw Error("Revision conflict");
  const revision=Number(expectedRevision)+1;
  await c.execute("UPDATE invitation_drafts SET revision=?,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?",[revision,id]);
  await c.execute("INSERT INTO invitation_draft_events(draft_id,actor_id,actor_name,actor_role,event_type,encrypted_detail) VALUES(?,?,?,?,?,?)",[id,a.id,a.name,a.role,"assessment_exemption_evidence",sealInvitation({revision,evidence},id+":event")]);
  await c.commit();return {id,revision};
 }catch(e){await c.rollback();throw e;}finally{c.release();}
}
