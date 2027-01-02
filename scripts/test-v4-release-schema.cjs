/* Disposable CI database only: additive migration and recovery rehearsal. */
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const mysql=require("mysql2/promise");
const allowed=process.env.GITHUB_ACTIONS==="true"&&["refs/heads/empanelment-v4.0-staging","refs/heads/empanelment-v4.1-staging"].includes(process.env.GITHUB_REF);
if(!allowed)throw Error("Release rehearsal restricted to isolated V4 CI");
const options={host:"127.0.0.1",port:33078,user:"sam_ci",password:"synthetic-only",timezone:"Z",multipleStatements:false};
const migrations=["023_invitation_drafts","024_invitation_documents","025_invitation_review","026_invitation_handover","027_application_communications","028_application_corrections","029_invitation_reopening","030_synthetic_mail_delivery"];
const hash=x=>createHash("sha256").update(x).digest("hex");
const ident=x=>{assert.match(x,/^[a-z][a-z0-9_]*$/);return "\x60"+x+"\x60";};
async function snapshot(c){
 const [tables]=await c.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
 const result={};
 for(const {name} of tables){
  const [schema]=await c.query("SHOW CREATE TABLE "+ident(name));
  const [rows]=await c.query("SELECT * FROM "+ident(name));
  // Hash every synthetic row, including binary evidence, credentials and PDF bytes.
  const digests=rows.map(row=>hash(JSON.stringify(Object.fromEntries(Object.entries(row).sort(([a],[b])=>a.localeCompare(b)))))).sort();
  result[name]={schema:hash(schema[0]["Create Table"].replace(/ AUTO_INCREMENT=\d+/g,"")),count:rows.length,data:hash(digests.join("\n"))};
 }
 assert.ok(result.applications?.count>1&&result.institutional_certificates?.count>0&&result.invitation_handovers?.count>0&&result.invitation_reattestations?.count>0&&result.application_communication_deliveries?.count>0&&result.application_correction_replacements?.count>0);
 const [sentinel]=await c.query("SELECT COUNT(*) AS n FROM applications WHERE reference='SYNTHETIC-SENTINEL'");assert.equal(Number(sentinel[0].n),1);
 return result;
}
async function main(){
 const source=await mysql.createConnection({...options,database:"sam_ci_invitation"});
 try{
  const before=await snapshot(source);
  if(process.argv[2]==="migration"){
   const tables=new Set();
   for(const name of migrations){
    const sql=readFileSync("db/"+name+"_mariadb.sql","utf8").replace(/^--.*$/gm,"");
    for(const statement of sql.split(";").map(s=>s.trim()).filter(Boolean)){
     const m=/^CREATE TABLE IF NOT EXISTS ([a-z0-9_]+)\s*\(/i.exec(statement);
     assert.ok(m,"Only additive CREATE TABLE IF NOT EXISTS statements permitted");
     assert.ok(!tables.has(m[1]),"Duplicate migration table definition");tables.add(m[1]);
     assert.ok(before[m[1]],"Migration table missing after existing acceptance setup");
     await source.query(statement);
    }
   }
   assert.equal(tables.size,18);
   assert.deepEqual(await snapshot(source),before,"Reapplying migrations changed existing data or schema");
   console.log("PASS: all eight V4 migrations are additive/re-runnable; all "+Object.keys(before).length+" synthetic tables and row hashes preserved.");
  }else if(process.argv[2]==="restore"){
   const restored=await mysql.createConnection({...options,database:"sam_ci_invitation_restore"});
   try{assert.deepEqual(await snapshot(restored),before,"Restored schema/data hashes differ");console.log("PASS: isolated logical backup restored and all synthetic table schema/data hashes match.");}finally{await restored.end();}
  }else throw Error("Unknown rehearsal mode");
 }finally{await source.end();}
}
main().catch(e=>{console.error("Release rehearsal failed:",e.message);process.exitCode=1;});
