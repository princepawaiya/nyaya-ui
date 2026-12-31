import "server-only";
import {randomUUID} from "node:crypto";
import type {RowDataPacket,PoolConnection} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {invitationAccess,validateInvitationProfile,validateExemption,sealInvitation,openInvitation,invitationKey} from "./invitation-profile";
export const validDraftId=(id:unknown):id is string=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export const invitationEnabled=()=>process.env.SAMANJASYA_INVITATIONS_ENABLED==="true" && process.env.DB_HOST==="127.0.0.1" && process.env.DB_NAME==="sam_ci_invitation" && process.env.DB_PORT==="33078";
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
export async function listInvitationDrafts(session:VerifiedSession){
 guard(session);
 const [rows]=await getPool().execute<RowDataPacket[]>("SELECT id,revision,created_at,updated_at FROM invitation_drafts ORDER BY updated_at DESC,id DESC LIMIT 100");
 return rows.map(x=>({id:String(x.id),revision:Number(x.revision),createdAt:x.created_at,updatedAt:x.updated_at}));
}
export async function readInvitationDraft(session:VerifiedSession,id:string){
 guard(session);if(!validDraftId(id))throw Error("Invalid draft");
 const [rows]=await getPool().execute<RowDataPacket[]>("SELECT id,payload,revision,updated_at FROM invitation_drafts WHERE id=?",[id]);
 if(!rows.length)throw Error("Not found");
 const [events]=await getPool().execute<RowDataPacket[]>("SELECT actor_name,actor_role,event_type,encrypted_detail,recorded_at FROM invitation_draft_events WHERE draft_id=? ORDER BY id DESC LIMIT 100",[id]);
 return {id,revision:Number(rows[0].revision),profile:openInvitation(Buffer.from(rows[0].payload),id+":profile"),history:events.map(e=>({actorName:e.actor_name,actorRole:e.actor_role,event:e.event_type,recordedAt:e.recorded_at,detail:e.event_type==="assessment_exemption_evidence"&&e.encrypted_detail?openInvitation(Buffer.from(e.encrypted_detail),id+":event"):null}))};
}
export async function saveInvitationDraft(session:VerifiedSession,id:string|undefined,expectedRevision:unknown,raw:unknown){
 guard(session);const profile=validateInvitationProfile(raw);
 if(id!==undefined&&(!validDraftId(id)||!Number.isSafeInteger(expectedRevision)||Number(expectedRevision)<1))throw Error("Invalid draft");
 const draftId=id??randomUUID(),c=await getPool().getConnection();
 try{
  await c.beginTransaction();const a=await actor(c,session);let revision=1;
  if(id){
   const [rows]=await c.execute<RowDataPacket[]>("SELECT revision FROM invitation_drafts WHERE id=? FOR UPDATE",[id]);
   if(!rows.length)throw Error("Not found");
   if(Number(rows[0].revision)!==expectedRevision)throw Error("Revision conflict");
   revision=Number(expectedRevision)+1;
   await c.execute("UPDATE invitation_drafts SET payload=?,revision=?,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?",[sealInvitation(profile,draftId+":profile"),revision,draftId]);
  }else await c.execute("INSERT INTO invitation_drafts(id,payload,created_by) VALUES(?,?,?)",[draftId,sealInvitation(profile,draftId+":profile"),a.id]);
  await c.execute("INSERT INTO invitation_draft_events(draft_id,actor_id,actor_name,actor_role,event_type,encrypted_detail) VALUES(?,?,?,?,?,?)",[draftId,a.id,a.name,a.role,id?"draft_updated":"draft_created",sealInvitation({revision,profile},draftId+":event")]);
  await c.commit();return {id:draftId,revision};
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
