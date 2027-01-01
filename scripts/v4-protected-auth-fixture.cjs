/* Synthetic MFA accounts for CI and a private, disposable staging lab. Never use with production. */
const assert=require("node:assert/strict");
const {createCipheriv,createHmac,randomBytes,randomUUID,scryptSync}=require("node:crypto");
const {writeFileSync}=require("node:fs");
const mysql=require("mysql2/promise");
function guard(){
 assert.equal(process.env.SAMANJASYA_PROTECTED_FIXTURE,"true");
 assert.equal(process.env.DB_HOST,"127.0.0.1");assert.equal(process.env.DB_PORT,"33078");
 assert.equal(process.env.DB_NAME,"sam_ci_invitation");assert.equal(process.env.DB_USER,"sam_ci");
 assert.equal(process.env.SAMANJASYA_INVITATIONS_ENABLED,"true");
 assert.equal(process.env.SAMANJASYA_INVITATION_ORIGIN,"https://127.0.0.1:3443");
 assert.match(process.env.SAMANJASYA_ADMIN_MFA_KEY??"",/^[a-f0-9]{64}$/i);
}
async function prepare(db){
 guard();
 const [rows]=await db.query("SELECT COUNT(*) AS n FROM applications WHERE reference='SYNTHETIC-SENTINEL'");
 assert.equal(Number(rows[0].n),1,"Synthetic sentinel required");
 await db.query("ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS email VARCHAR(254) NULL, ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255) NULL");
 await db.query("CREATE TABLE IF NOT EXISTS admin_sessions(token_hash CHAR(64) PRIMARY KEY,account_id CHAR(36) NOT NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),expires_at DATETIME(3) NOT NULL,mfa_verified_at DATETIME(3) NOT NULL,revoked_at DATETIME(3) NULL)");
 await db.query("ALTER TABLE admin_sessions ADD COLUMN IF NOT EXISTS created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)");
 await db.query("CREATE TABLE IF NOT EXISTS admin_mfa_credentials(account_id CHAR(36) PRIMARY KEY, encrypted_secret VARBINARY(48) NOT NULL, verified_at DATETIME(3) NULL,last_used_step BIGINT NULL)");
 await db.query("CREATE TABLE IF NOT EXISTS admin_login_limits(scope_hash CHAR(64) PRIMARY KEY,window_id BIGINT NOT NULL,attempts INT NOT NULL)");
 await db.query("CREATE TABLE IF NOT EXISTS admin_security_events(id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,account_id CHAR(36) NOT NULL,event_type VARCHAR(64) NOT NULL,recorded_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3))");
}
function totp(secret,step=Math.floor(Date.now()/30000)){
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
 const h=createHmac("sha1",secret).update(counter).digest(),o=h[h.length-1]&15;
 return String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,"0");
}
function base32(secret){let bits=0,v=0,out="";const letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";for(const b of secret){v=(v<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=letters[(v>>>bits)&31];}}if(bits)out+=letters[(v<<(5-bits))&31];return out;}
async function createAccount(db,role){
 guard();assert.ok(["super_admin","registrar","scrutiny_officer","assessment_officer","committee_member","audit_officer"].includes(role));
 const id=randomUUID(),email=role+"-"+id+"@example.invalid",password=randomBytes(24).toString("base64url"),salt=randomBytes(32),secret=randomBytes(20);
 const hash=["scrypt-v1",salt.toString("hex"),scryptSync(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString("hex")].join("$");
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",Buffer.from(process.env.SAMANJASYA_ADMIN_MFA_KEY,"hex"),iv);
 cipher.setAAD(Buffer.from("samanjasya-admin-mfa-v1:"+id));const data=Buffer.concat([cipher.update(secret),cipher.final()]);const encrypted=Buffer.concat([iv,cipher.getAuthTag(),data]);
 await db.beginTransaction();
 try{
  await db.execute("INSERT INTO admin_accounts(id,active,display_name,email,password_hash) VALUES(?,1,?,?,?)",[id,"Synthetic protected "+role,email,hash]);
  await db.execute("INSERT INTO admin_roles(account_id,role) VALUES(?,?)",[id,role]);
  await db.execute("INSERT INTO admin_mfa_credentials(account_id,encrypted_secret,verified_at,last_used_step) VALUES(?,?,UTC_TIMESTAMP(3),NULL)",[id,encrypted]);
  await db.commit();
 }catch(e){await db.rollback();throw e;}
 return {id,role,email,password,secret};
}
async function cli(){
 guard();assert.equal(process.argv[2],"--write-lab-accounts");
 const db=await mysql.createConnection({host:"127.0.0.1",port:33078,user:"sam_ci",password:process.env.DB_PASSWORD,database:"sam_ci_invitation",timezone:"Z"});
 try{
  await prepare(db);const records=[];
  for(const role of ["super_admin","registrar","scrutiny_officer","assessment_officer","committee_member","audit_officer"]){
   const a=await createAccount(db,role);records.push({role:a.role,email:a.email,password:a.password,authenticatorSecret:base32(a.secret)});a.secret.fill(0);
  }
  writeFileSync("/tmp/sam-v4-lab/accounts.json",JSON.stringify(records,null,2)+"\n",{mode:0o600,flag:"wx"});
  console.log("Synthetic role accounts provisioned; credentials are in the private lab file only.");
 }finally{await db.end();}
}
module.exports={prepare,createAccount,totp};
if(require.main===module)cli().catch(()=>{console.error("Protected fixture failed; no credentials displayed.");process.exitCode=1;});
