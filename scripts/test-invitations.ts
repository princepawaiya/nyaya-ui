import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Module} from "node:module";
import type {VerifiedSession,Role} from "../lib/admin-authorization";
import type {RowDataPacket} from "mysql2";
import {validateInvitationProfile,validateExemption,invitationAccess,sealInvitation,openInvitation} from "../lib/invitation-profile";
const loader=Module as unknown as {_load:(name:string,...args:unknown[])=>unknown};
const original=loader._load;
loader._load=function(name:string,...args:unknown[]){return name==="server-only"?{}:original.call(this,name,...args);};
async function main(){
 const profile={firstName:"Synthetic",lastName:"Example",email:"TEST@example.invalid",phone:"+919876543210",pan:"ABCDE1234F",address:"Synthetic residential address"};
 const evidence={scope:"assessment",outcome:"authorized",ruleReference:"Synthetic rule",authorityReference:"Synthetic resolution",reasons:"Synthetic rationale"};
 const key=Buffer.alloc(32,7);
 assert.equal(validateInvitationProfile(profile).email,"test@example.invalid");
 for(const p of [{...profile,firstName:""},{...profile,pan:"invalid"},{...profile,email:"invalid"},{...profile,phone:"abc"},{...profile,category:"unknown"}])assert.throws(()=>validateInvitationProfile(p));
 assert.throws(()=>validateExemption({...evidence,scope:"training"}));
 assert.throws(()=>validateExemption({...evidence,authorityReference:""}));
 const encrypted=sealInvitation(profile,"draft:profile",key);
 assert.deepEqual(openInvitation(encrypted,"draft:profile",key),profile);
 assert.throws(()=>openInvitation(encrypted,"other:profile",key));
 const corrupt=Buffer.from(encrypted);corrupt[corrupt.length-1]^=1;
 assert.throws(()=>openInvitation(corrupt,"draft:profile",key));
 Object.assign(process.env,{DB_HOST:"127.0.0.1",DB_PORT:"33078",DB_USER:"sam_ci",DB_PASSWORD:"synthetic-only",DB_NAME:"sam_ci_invitation",SAMANJASYA_INVITATION_KEY:key.toString("hex"),SAMANJASYA_INVITATIONS_ENABLED:"true"});
 const {getPool}=await import("../lib/mysql-pool");
 const {saveInvitationDraft,recordInvitationExemption,readInvitationDraft,listInvitationDrafts,invitationEnabled}=await import("../lib/invitation-drafts");
 const pool=getPool();
 try{
  for(const sql of [
   "CREATE TABLE applications(id CHAR(36) PRIMARY KEY,reference VARCHAR(64) NOT NULL)",
   "CREATE TABLE admin_accounts(id CHAR(36) PRIMARY KEY,active TINYINT NOT NULL,display_name VARCHAR(255) NOT NULL)",
   "CREATE TABLE admin_roles(account_id CHAR(36) NOT NULL,role VARCHAR(32) NOT NULL,PRIMARY KEY(account_id,role))"
  ])await pool.query(sql);
  const statements=(await readFile("db/023_invitation_drafts_mariadb.sql","utf8")).replace(/^--.*$/gm,"").split(";").map(x=>x.trim()).filter(Boolean);
  for(let i=0;i<2;i++)for(const sql of statements)await pool.query(sql);
  const sentinel=randomUUID();
  await pool.execute("INSERT INTO applications VALUES(?,?)",[sentinel,"SYNTHETIC-SENTINEL"]);
  const session=async(role:Role):Promise<VerifiedSession>=>{const userId=randomUUID();await pool.execute("INSERT INTO admin_accounts VALUES(?,1,?)",[userId,"Synthetic "+role]);await pool.execute("INSERT INTO admin_roles VALUES(?,?)",[userId,role]);return {userId,roles:[role],active:true,mfaVerified:true,expiresAt:Date.now()+600000};};
  const registrar=await session("registrar"),admin=await session("super_admin"),scrutiny=await session("scrutiny_officer");
  assert.throws(()=>invitationAccess(scrutiny));
  assert.throws(()=>invitationAccess({...registrar,mfaVerified:false}));
  assert.throws(()=>invitationAccess({...registrar,expiresAt:0}));
  assert.throws(()=>invitationAccess(admin,"exemption"));
  process.env.SAMANJASYA_INVITATIONS_ENABLED="false";assert.equal(invitationEnabled(),false);
  await assert.rejects(saveInvitationDraft(admin,undefined,undefined,profile));
  process.env.SAMANJASYA_INVITATIONS_ENABLED="true";
  process.env.DB_NAME="not-isolated";assert.equal(invitationEnabled(),false);process.env.DB_NAME="sam_ci_invitation";
  const draft=await saveInvitationDraft(admin,undefined,undefined,profile);
  assert.equal(draft.revision,1);
  await assert.rejects(saveInvitationDraft(scrutiny,undefined,undefined,profile));
  await assert.rejects(recordInvitationExemption(admin,draft.id,1,evidence));
  await assert.rejects(recordInvitationExemption(registrar,draft.id,1,{...evidence,scope:"training"}));
  await saveInvitationDraft(admin,draft.id,1,{...profile,firstName:"Revised"});
  await assert.rejects(saveInvitationDraft(admin,draft.id,1,profile),/Revision conflict/);
  const result=await recordInvitationExemption(registrar,draft.id,2,evidence);
  assert.equal(result.revision,3);
  const read=await readInvitationDraft(registrar,draft.id);
  const expected=validateInvitationProfile({...profile,firstName:"Revised"});
   delete expected.pan;
   delete expected.address;
   assert.deepEqual(read.profile,expected);
   assert.equal(read.profile.pan,undefined);
   assert.equal(read.profile.address,undefined);
  assert.equal(read.history[0].actorName,"Synthetic registrar");
  assert.equal(read.history[0].actorRole,"registrar");
  assert.deepEqual(read.history[0].detail,{revision:3,evidence});
  assert.equal(read.history[1].detail,null);
  assert.equal((await listInvitationDrafts(admin)).length,1);
  const [rows]=await pool.execute<RowDataPacket[]>("SELECT payload FROM invitation_drafts WHERE id=?",[draft.id]);
  assert.equal(Buffer.from(rows[0].payload).includes(Buffer.from(profile.pan)),false);
  const [apps]=await pool.execute<RowDataPacket[]>("SELECT * FROM applications");
  assert.equal(apps.length,1);assert.equal(apps[0].id,sentinel);
  await pool.execute("UPDATE admin_accounts SET active=0 WHERE id=?",[registrar.userId]);
  await assert.rejects(recordInvitationExemption(registrar,draft.id,3,evidence));
  console.log("PASS: synthetic invitation isolation, encryption, validation, optimistic revision, role/MFA restrictions, formal assessment evidence, immutable history and existing application sentinel.");
 }finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
