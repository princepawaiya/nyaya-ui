import {invitationListLabels} from "./invitation-drafts";
import "server-only";
import {createHash,randomUUID} from "node:crypto";
import type {PoolConnection,RowDataPacket} from "mysql2/promise";
import type {VerifiedSession} from "./admin-authorization";
import {getPool} from "./mysql-pool";
import {invitationEnabled,validDraftId} from "./invitation-drafts";
import {openInvitation,sealInvitation} from "./invitation-profile";
import {stageOutcomes,isReviewStage,reviewReason,reviewReadiness,effectiveReview,type ReviewStage,type ReviewEvent,type ReviewOutcome} from "./invitation-review-policy";

const roles=["registrar","super_admin","scrutiny_officer","committee_member"] as const;
const hash=(x:unknown)=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
export function reviewAccess(s:VerifiedSession|null){
 if(!invitationEnabled()||!s?.active||!s.mfaVerified||!s.userId||!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now()||!s.roles.some(r=>(roles as readonly string[]).includes(r)))throw Error("Access denied");
}
async function tx<T>(f:(c:PoolConnection)=>Promise<T>){const c=await getPool().getConnection();try{await c.beginTransaction();const result=await f(c);await c.commit();return result;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function actor(c:PoolConnection,s:VerifiedSession){
 reviewAccess(s);
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.display_name,r.role FROM admin_accounts a JOIN admin_roles r ON a.id=r.account_id WHERE a.id=? AND a.active=1 FOR UPDATE",[s.userId]);
 const activeRoles=rows.map(r=>String(r.role)).filter(r=>s.roles.some(x=>x===r)&&(roles as readonly string[]).includes(r));
 const name=String(rows[0]?.display_name??"");if(!activeRoles.length||!name.trim())throw Error("Access denied");
 return {id:s.userId,name,roles:activeRoles};
}
type Actor=Awaited<ReturnType<typeof actor>>;
const has=(a:Actor,r:string)=>a.roles.includes(r);
const admin=(a:Actor)=>has(a,"registrar")||has(a,"super_admin");
async function activeRole(c:PoolConnection,id:string|null,role:string){
 if(!id)return false;
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id FROM admin_accounts a JOIN admin_roles r ON r.account_id=a.id WHERE a.id=? AND a.active=1 AND r.role=? FOR UPDATE",[id,role]);return !!rows.length;
}
function eventOf(r:RowDataPacket):ReviewEvent{
 return {id:String(r.id),stage:r.stage as ReviewStage,outcome:r.outcome as ReviewOutcome,snapshot:String(r.snapshot),assignmentId:r.recommendation_assignment_id==null?null:String(r.recommendation_assignment_id),priorEventId:r.prior_event_id??null,actorId:String(r.actor_id)};
}
async function state(c:PoolConnection,a:Actor|null,id:string){
 if(!validDraftId(id))throw Error("Not found");
 // Shared draft lock serializes all profile, document, assignment and stage writes.
 const [drafts]=await c.execute<RowDataPacket[]>("SELECT revision,payload FROM invitation_drafts WHERE id=? FOR UPDATE",[id]);if(!drafts.length)throw Error("Not found");
 const [scrutiny]=await c.execute<RowDataPacket[]>("SELECT id,officer_id FROM invitation_document_assignments WHERE draft_id=? ORDER BY id DESC LIMIT 1",[id]);
 const [recommendation]=await c.execute<RowDataPacket[]>("SELECT id,member_id,registrar_name,encrypted_authority,recorded_at FROM invitation_recommendation_assignments WHERE draft_id=? ORDER BY id DESC LIMIT 1",[id]);
 const rawOfficer=scrutiny[0]?.officer_id??null,rawMember=recommendation[0]?.member_id??null;
 // Current role/account eligibility also gates previously recorded upstream evidence.
 const officerId=await activeRole(c,rawOfficer,"scrutiny_officer")?String(rawOfficer):null;
 const memberId=await activeRole(c,rawMember,"committee_member")?String(rawMember):null;
 const assignmentId=recommendation[0]?String(recommendation[0].id):null;
 if(a&&!admin(a)&&!(has(a,"scrutiny_officer")&&a.id===officerId)&&!(has(a,"committee_member")&&a.id===memberId))throw Error("Access denied");
 const profile=openInvitation(Buffer.from(drafts[0].payload),id+":profile") as Record<string,unknown>;
 const [rows]=await c.execute<RowDataPacket[]>("SELECT d.id,d.category,d.version,d.sha256,e.id AS event_id,e.outcome,e.actor_id FROM invitation_documents d LEFT JOIN invitation_document_events e ON e.id=(SELECT MAX(x.id) FROM invitation_document_events x WHERE x.document_id=d.id AND x.action='verification') WHERE d.draft_id=? AND d.version=(SELECT MAX(v.version) FROM invitation_documents v WHERE v.draft_id=d.draft_id AND v.category=d.category) ORDER BY d.category",[id]);
 const docs=rows.map(r=>({id:String(r.id),category:String(r.category),version:Number(r.version),hash:String(r.sha256),eventId:r.event_id==null?null:String(r.event_id),outcome:r.outcome??null,officerId:r.actor_id??null}));
 const snapshot=hash([id,Number(drafts[0].revision),hash(Buffer.from(drafts[0].payload).toString("base64")),scrutiny[0]?String(scrutiny[0].id):null,officerId,docs]);
 const [events]=await c.execute<RowDataPacket[]>("SELECT * FROM invitation_review_events WHERE draft_id=? ORDER BY seq DESC LIMIT 100",[id]);
 // Get all latest stage rows separately so a long history cannot hide a stage.
 const [latestRows]=await c.execute<RowDataPacket[]>("SELECT e.* FROM invitation_review_events e WHERE e.draft_id=? AND e.seq=(SELECT MAX(x.seq) FROM invitation_review_events x WHERE x.draft_id=e.draft_id AND x.stage=e.stage)",[id]);
 const latest:Partial<Record<ReviewStage,ReviewEvent>>={};for(const r of latestRows){const e=eventOf(r);latest[e.stage]=e;}
 const effective=effectiveReview(snapshot,assignmentId,officerId,memberId,latest);
 const readiness=reviewReadiness(profile,docs,officerId);
 const token=hash([snapshot,assignmentId,memberId,latest.scrutiny?.id??null,latest.recommendation?.id??null,latest.registrar?.id??null]);
 return {profile,docs,revision:Number(drafts[0].revision),snapshot,token,officerId,memberId,assignmentId,recommendation:recommendation[0]??null,latest,effective,readiness,events};
}
type State=Awaited<ReturnType<typeof state>>;
const assertToken=(s:State,token:unknown)=>{if(typeof token!=="string"||token!==s.token)throw Error("Review changed");};
export async function listReviewDrafts(s:VerifiedSession){
 return tx(async c=>{const a=await actor(c,s);
 const [rows]=await c.execute<RowDataPacket[]>(admin(a)?"SELECT id FROM invitation_drafts ORDER BY updated_at DESC LIMIT 100":"SELECT d.id FROM invitation_drafts d WHERE (?=1 AND EXISTS(SELECT 1 FROM invitation_document_assignments a WHERE a.id=(SELECT MAX(x.id) FROM invitation_document_assignments x WHERE x.draft_id=d.id) AND a.officer_id=?)) OR (?=1 AND EXISTS(SELECT 1 FROM invitation_recommendation_assignments a WHERE a.id=(SELECT MAX(x.id) FROM invitation_recommendation_assignments x WHERE x.draft_id=d.id) AND a.member_id=?)) ORDER BY d.updated_at DESC LIMIT 100",admin(a)?[]:[has(a,"scrutiny_officer")?1:0,a.id,has(a,"committee_member")?1:0,a.id]);
 return invitationListLabels(c,rows.map(r=>String(r.id)));});
}
export async function listRecommendationMembers(s:VerifiedSession){
 return tx(async c=>{const a=await actor(c,s);if(!has(a,"registrar"))throw Error("Access denied");
 const [rows]=await c.execute<RowDataPacket[]>("SELECT a.id,a.display_name FROM admin_accounts a JOIN admin_roles r ON a.id=r.account_id WHERE a.active=1 AND r.role='committee_member' AND a.id<>? ORDER BY a.display_name",[a.id]);return rows.map(r=>({id:String(r.id),name:String(r.display_name)}));});
}
export async function assignRecommendationMember(s:VerifiedSession,id:string,token:unknown,memberId:unknown,authority:unknown){
 return tx(async c=>{const a=await actor(c,s);if(!has(a,"registrar"))throw Error("Access denied");
 const st=await state(c,a,id);assertToken(st,token);
 if(!validDraftId(memberId)||memberId===a.id||memberId===st.officerId||!await activeRole(c,memberId,"committee_member"))throw Error("Independent member required");
 const reason=reviewReason(authority);await c.execute("INSERT INTO invitation_recommendation_assignments(draft_id,member_id,registrar_id,registrar_name,encrypted_authority) VALUES(?,?,?,?,?)",[id,memberId,a.id,a.name,sealInvitation(reason,id+":recommendation-assignment:"+memberId)]);});
}
function allowed(a:Actor,st:State){
 return {assign:has(a,"registrar"),scrutiny:has(a,"scrutiny_officer")&&a.id===st.officerId,recommendation:has(a,"committee_member")&&a.id===st.memberId&&a.id!==st.officerId&&st.effective.scrutiny?.outcome==="cleared",registrar:has(a,"registrar")&&!!st.effective.recommendation&&a.id!==st.effective.scrutiny?.actorId&&a.id!==st.effective.recommendation.actorId};
}
export async function reviewWorkspace(s:VerifiedSession,id:string){
 return tx(async c=>{const a=await actor(c,s),st=await state(c,a,id);
 // Assigned recommender sees professional evidence summary only; contact, PAN, and addresses are withheld.
 const fields=admin(a)||has(a,"scrutiny_officer")&&a.id===st.officerId?["title","firstName","middleName","lastName","displayName","email","phone","address","postalAddress","city","state","pinCode","country","barStatus","barCouncil","barRegistration","category","qualification","experienceYears","organisation","designation","panel","specialization","experienceSummary","recommendedBy","recommenderCapacity","recommendationReasons"]:["title","firstName","lastName","displayName","category","qualification","experienceYears","organisation","designation","panel","specialization","experienceSummary","recommendedBy","recommenderCapacity","recommendationReasons"];
 const summary=Object.fromEntries(fields.filter(k=>typeof st.profile[k]==="string").map(k=>[k,st.profile[k]]));
 const history=st.events.map(r=>({...eventOf(r),actorName:String(r.actor_name),actorRole:String(r.actor_role),reasons:openInvitation(Buffer.from(r.encrypted_reasons),id+":"+r.id+":review"),recordedAt:r.recorded_at,current:st.effective[r.stage as ReviewStage]?.id===r.id}));
 return {id,revision:st.revision,token:st.token,summary,readiness:st.readiness,documents:st.docs.map(({category,version,outcome,officerId})=>({category,version,outcome:officerId===st.officerId&&st.officerId?outcome:null})),officerId:st.officerId,memberId:st.memberId,assignment:st.recommendation?{assignedBy:st.recommendation.registrar_name,assignedAt:st.recommendation.recorded_at,authority:openInvitation(Buffer.from(st.recommendation.encrypted_authority),id+":recommendation-assignment:"+st.recommendation.member_id)}:null,stages:st.effective,history,actions:allowed(a,st)};
 });
}
export async function recordInvitationReview(s:VerifiedSession,id:string,token:unknown,stage:unknown,outcome:unknown,reasons:unknown){
 if(!isReviewStage(stage)||typeof outcome!=="string"||!(stageOutcomes[stage] as readonly string[]).includes(outcome))throw Error("Invalid review");
 const reason=reviewReason(reasons);
 return tx(async c=>{const a=await actor(c,s),st=await state(c,a,id);assertToken(st,token);
 if(!allowed(a,st)[stage])throw Error("Access denied");
 if(stage==="scrutiny"&&outcome==="cleared"&&!st.readiness.ready)throw Error("Incomplete verification");
 if(stage==="recommendation"&&!st.readiness.ready)throw Error("Incomplete verification");
 if(stage==="registrar"&&outcome==="approved"&&(!st.readiness.ready||st.effective.recommendation?.outcome!=="recommended"))throw Error("Recommendation required");
 const role=stage==="scrutiny"?"scrutiny_officer":stage==="recommendation"?"committee_member":"registrar";
 const prior=stage==="scrutiny"?null:stage==="recommendation"?st.effective.scrutiny!.id:st.effective.recommendation!.id;
 const eventId=randomUUID();
 await c.execute("INSERT INTO invitation_review_events(id,draft_id,stage,outcome,snapshot,recommendation_assignment_id,prior_event_id,actor_id,actor_name,actor_role,encrypted_reasons) VALUES(?,?,?,?,?,?,?,?,?,?,?)",[eventId,id,stage,outcome,st.snapshot,stage==="scrutiny"?null:st.assignmentId,prior,a.id,a.name,role,sealInvitation(reason,id+":"+eventId+":review")]);
 return {id:eventId};});
}

// Internal transaction helper; never expose this unscoped read via an API.
export async function approvedInvitationState(c:PoolConnection,id:string){
 const st=await state(c,null,id);
 if(!st.readiness.ready||st.effective.registrar?.outcome!=="approved"||st.effective.recommendation?.outcome!=="recommended")throw Error("Current invitation approval required");
 return {profile:st.profile,revision:st.revision,snapshot:st.snapshot,token:st.token,approvalId:st.effective.registrar.id,officerId:st.officerId,memberId:st.memberId};
}
