/* Authenticated browser acceptance on a disposable synthetic database and HTTPS loopback. */
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {createHash,randomBytes,randomUUID}=require("node:crypto");
const {createServer}=require("node:https");
const {request}=require("node:http");
const mysql=require("mysql2/promise");
const engines=require("playwright");
const auth=require("./v4-protected-auth-fixture.cjs");
const base="https://127.0.0.1:3443";
if(process.env.GITHUB_ACTIONS!=="true"||!["refs/heads/empanelment-v4.0-staging","refs/heads/empanelment-v4.1-staging"].includes(process.env.GITHUB_REF)||process.env.SAMANJASYA_INVITATION_ORIGIN!==base)throw Error("Isolated browser acceptance only");
const engine=process.env.SAM_BROWSER_ENGINE;
assert.ok(["chromium","webkit"].includes(engine));
const cookie="__Host-samanjasya-admin";
async function fixtures(db){
 await auth.prepare(db);
 const token=async(role,expired=false)=>{
  const id=randomUUID(),value=randomBytes(32).toString("base64url");
  await db.execute("INSERT INTO admin_accounts(id,active,display_name) VALUES(?,1,?)",[id,"Synthetic browser "+role]);
  await db.execute("INSERT INTO admin_roles VALUES(?,?)",[id,role]);
  await db.execute("INSERT INTO admin_sessions(token_hash,account_id,expires_at,mfa_verified_at) VALUES(?,?,IF(?=1,DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 2 MINUTE),DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 25 MINUTE)),DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 1 SECOND))",[createHash("sha256").update(value).digest("hex"),id,expired?1:0]);
  return value;
 };
 const [links]=await db.query("SELECT r.draft_id,a.reference FROM invitation_reopenings r JOIN invitation_reattestations t ON t.reopening_id=r.reopening_id JOIN applications a ON a.id=r.application_id ORDER BY r.id DESC LIMIT 1");
 const [mail]=await db.query("SELECT a.reference FROM application_communication_deliveries d JOIN application_communications m ON m.id=d.communication_id JOIN applications a ON a.id=m.application_id WHERE d.state='accepted' AND m.kind='certificate_issued' LIMIT 1");
 assert.ok(links[0]&&mail[0]);
 return {draft:links[0].draft_id,reference:links[0].reference,mailReference:mail[0].reference,audit:await token("audit_officer"),expired:await token("registrar",true)};
}
function proxy(){
 return createServer({key:readFileSync("/tmp/sam-v4-browser-key.pem"),cert:readFileSync("/tmp/sam-v4-browser-cert.pem")},(req,res)=>{
  const upstream=request({hostname:"127.0.0.1",port:3001,path:req.url,method:req.method,headers:{...req.headers,host:"127.0.0.1:3443","x-forwarded-host":"127.0.0.1:3443","x-forwarded-proto":"https"}},r=>{res.writeHead(r.statusCode||502,r.headers);r.pipe(res);});
  upstream.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(upstream);
 });
}
async function visible(page,heading){await page.getByRole("heading",{name:heading}).waitFor({state:"visible",timeout:20000});}
async function noOverflow(page){
 await page.waitForLoadState("networkidle",{timeout:20000});
 const w=await page.evaluate(()=>{
  const width=document.documentElement.clientWidth,scroll=document.documentElement.scrollWidth;
  const offenders=[...document.querySelectorAll("body,body *")].map(el=>({tag:el.tagName,cls:typeof el.className==="string"?el.className:"",right:Math.round(el.getBoundingClientRect().right),left:Math.round(el.getBoundingClientRect().left),scroll:el.scrollWidth,client:el.clientWidth})).filter(x=>x.right>width+1||x.left< -1||(x.client>0&&x.scroll>x.client+1)).slice(0,16);
  return {scroll,width,offenders};
 });
 assert.ok(w.scroll<=w.width+1,"Authenticated workspace overflows viewport: "+engine+" "+new URL(page.url()).pathname+" "+JSON.stringify(w));
}
async function main(){
 const db=await mysql.createConnection({host:"127.0.0.1",port:33078,user:"sam_ci",password:"synthetic-only",database:"sam_ci_invitation",timezone:"Z"});
 const server=proxy();let browser;
 try{
  const f=await fixtures(db);
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(3443,"127.0.0.1",resolve);});
  browser=await engines[engine].launch({headless:true});
  for(const width of [1440,390,320]){
   const context=await browser.newContext({viewport:{width,height:900},ignoreHTTPSErrors:true,isMobile:width<500,hasTouch:width<500,reducedMotion:"reduce"});
   // Do not intercept loopback traffic: WebKit can abort in-flight routed fetches on navigation.
   // Intercept every non-local origin instead, retaining the no-external-network boundary.
   await context.route(url=>url.origin!==base,route=>route.abort());
   try{
    const page=await context.newPage(),errors=[],failed=[];
    page.on("pageerror",e=>errors.push({name:e.name,message:e.message,route:new URL(page.url()).pathname}));
    page.on("requestfailed",r=>failed.push({path:new URL(r.url()).pathname,reason:r.failure()?.errorText}));
    // Confirm that missing, expired and unauthorized sessions cannot access the API.
    const endpoints=["invitations","invitation-documents","invitation-review","invitation-handover","corrections","communications"];
    for(const endpoint of endpoints)assert.equal((await context.request.get(base+"/api/admin/"+endpoint)).status(),403);
    for(const token of [f.expired,f.audit]){
     await context.addCookies([{name:cookie,value:token,url:base,secure:true,httpOnly:true,sameSite:"Strict"}]);
     for(const endpoint of endpoints)assert.equal((await context.request.get(base+"/api/admin/"+endpoint)).status(),403);
     await context.clearCookies();
    }
    const account=await auth.createAccount(db,"registrar");
    const login=base+"/api/admin/login";
    const code=auth.totp(account.secret);
    assert.equal((await context.request.post(login,{headers:{origin:"https://untrusted.invalid"},data:{email:account.email,password:account.password,code}})).status(),401);
    assert.equal((await context.request.post(login,{headers:{origin:"https://samanjasya-odr-empanelment.samanjasya.com"},data:{email:account.email,password:account.password,code}})).status(),401);
    assert.equal((await context.request.post(login,{headers:{origin:base},data:{email:account.email,password:"incorrect synthetic password",code}})).status(),401);
    const step=Math.floor(Date.now()/30000),validCodes=new Set([step-2,step-1,step,step+1,step+2].map(x=>auth.totp(account.secret,x)));
    const wrongCode=Array.from({length:10},(_,i)=>String(i).padStart(6,"0")).find(x=>!validCodes.has(x));
    assert.ok(wrongCode);assert.equal((await context.request.post(login,{headers:{origin:base},data:{email:account.email,password:account.password,code:wrongCode}})).status(),401);
    await page.goto(base+"/admin/login");
    await page.getByLabel("Email",{exact:true}).fill(account.email);await page.getByLabel("Password",{exact:true}).fill(account.password);
    const usedCode=auth.totp(account.secret);await page.getByLabel("Authenticator code").fill(usedCode);
    await Promise.all([page.waitForURL(base+"/admin",{timeout:20000}),page.getByRole("button",{name:"Secure sign in"}).click()]);
    await visible(page,"Authenticated workspace");
    const session=(await context.cookies(base)).find(c=>c.name===cookie);
    assert.ok(session?.httpOnly&&session.secure&&session.sameSite==="Strict"&&session.path==="/");
    assert.equal((await context.request.post(login,{headers:{origin:base},data:{email:account.email,password:account.password,code:usedCode}})).status(),401);
    account.secret.fill(0);
    if(process.env.SAMANJASYA_V41_MAIL_MODE==="synthetic"){
     // Test-only sink lives in this disposable runner, never in a web endpoint.
     const Module=require("node:module"),load=Module._load;
     Module._load=function(name,...args){return name==="server-only"?{}:load.call(this,name,...args);};
     const store=require("../.ci-invitations/lib/v41-mail-store.js"),{openMail}=require("../.ci-invitations/lib/v41-mail-vault.js");
     const actor={userId:account.id,roles:["registrar"],active:true,mfaVerified:true,expiresAt:Date.now()+600000};
     const [targets]=await db.query("SELECT id FROM admin_accounts WHERE active=1 AND email LIKE '%@example.invalid' ORDER BY id LIMIT 1");assert.ok(targets[0]);
     assert.equal((await context.request.post(base+"/api/admin/v41-mail",{headers:{origin:"https://untrusted.invalid"},data:{action:"request"}})).status(),403);
     await page.getByRole("button",{name:"Share team update on email"}).click();
     await page.getByRole("button",{name:"Generate team drafts"}).waitFor({state:"visible"});
     const team=page.locator("section").filter({has:page.getByRole("button",{name:"Share team update on email"})});
     await team.getByRole("checkbox").first().check();
     await team.getByRole("button",{name:"Generate team drafts"}).click();
     await team.getByLabel("Email draft").fill("Synthetic browser team update.");
     await team.getByRole("button",{name:"Approve team drafts and request access code"}).click();
     await team.getByLabel("One-time access code").waitFor({state:"visible"});
     const [queued]=await db.execute("SELECT m.id,m.encrypted_payload FROM v41_mail_outbox m WHERE m.actor_id=? AND m.reason='dispatch_otp' AND m.state='queued'",[account.id]);assert.equal(queued.length,1);
     const otp=openMail(Buffer.from(queued[0].encrypted_payload),queued[0].id+":outbox").body.match(/Authorization code: (\d{6})/)[1];
     assert.equal((await store.acceptSyntheticOutbox(actor,queued[0].id)).state,"synthetic_accepted");
     await team.getByLabel("One-time access code").fill(otp);
     await team.getByRole("button",{name:"Authorize team updates"}).click();
     await team.getByRole("status").filter({hasText:"Authorized synthetic team updates queued."}).waitFor({timeout:20000});
     const [updates]=await db.execute("SELECT id FROM v41_mail_outbox WHERE actor_id=? AND reason='team' AND state='queued'",[account.id]);assert.equal(updates.length,1);
     assert.equal((await store.acceptSyntheticOutbox(actor,updates[0].id)).state,"synthetic_accepted");
     await team.getByRole("button",{name:"Refresh team history"}).click();
     await team.getByText("Synthetic accepted (not sent)",{exact:false}).waitFor({timeout:20000});
     await noOverflow(page);

    }
    assert.equal((await context.request.get(base+"/api/admin/invitations")).status(),200);
    assert.equal((await context.request.post(base+"/api/admin/invitations",{headers:{origin:"https://untrusted.invalid"},data:{action:"save",profile:{}}})).status(),403);
    await page.goto(base+"/admin/invitations");await visible(page,"Invitation-based empanelment");
    await page.getByRole("button",{name:"Invite to be an Arbitrator"}).click();
    await page.getByLabel("First name").fill("Synthetic");await page.getByLabel("Last name").fill("Browser");
    await page.getByLabel("Email address").fill("browser-"+engine+"-"+width+"@example.invalid");
    await page.getByLabel("Mobile number").fill("+919876543210");
    await page.getByRole("button",{name:"Next",exact:true}).click();await visible(page,"Professional qualifications");
    await page.getByRole("button",{name:"Previous",exact:true}).click();assert.equal(await page.getByLabel("First name").inputValue(),"Synthetic");
    await page.getByRole("button",{name:"Save invitation draft"}).click();
    await page.getByRole("status").filter({hasText:"Invitation draft saved."}).waitFor({timeout:20000});
    await visible(page,"Edit invitation draft");await noOverflow(page);
    const draftLink=await page.getByRole("link",{name:"Manage invitation documents"}).getAttribute("href");
    assert.ok(draftLink?.includes("draft="));
    const newDraft=new URL(draftLink,base).searchParams.get("draft");
    const record=await context.request.get(base+"/api/admin/invitations?id="+encodeURIComponent(newDraft));assert.equal(record.status(),200);
    const details=await record.json();assert.equal(details.result.profile.firstName,"Synthetic");assert.equal(details.result.revision,1);
    await page.getByRole("link",{name:"Manage invitation documents"}).click();
    await visible(page,"Invitation documents");await visible(page,"Profile document checklist");assert.equal(await page.getByLabel("Invitation draft").inputValue(),newDraft);await page.getByText("Selected draft: "+newDraft,{exact:true}).waitFor({state:"visible"});await noOverflow(page);
    await page.goto(base+"/admin/invitation-review?draft="+encodeURIComponent(f.draft));
    await visible(page,"Institutional invitation review");await visible(page,"Current review stages");await visible(page,"Review history");
    const registrarStage=page.getByRole("radio",{name:"Registrar / Acting Registrar invitation approval",exact:true});await registrarStage.waitFor({state:"visible"});assert.ok(await registrarStage.isChecked());
    const refused=page.getByRole("radio",{name:"refused",exact:true});await refused.check();assert.ok(await refused.isChecked());await noOverflow(page);
    await page.goto(base+"/admin/invitation-handover?draft="+encodeURIComponent(f.draft));
    await visible(page,"Institutional handover");await visible(page,"Linked application");await noOverflow(page);
    await page.goto(base+"/admin/corrections?reference="+encodeURIComponent(f.reference));
    await visible(page,"Applicant correction and scrutiny");await visible(page,f.reference);await noOverflow(page);
    await page.goto(base+"/admin/communications?reference="+encodeURIComponent(f.mailReference));
    await visible(page,"Application communication register");await visible(page,f.mailReference);
    await page.getByText("Captured locally — not sent",{exact:true}).waitFor({timeout:20000});await noOverflow(page);
    assert.equal((await context.request.post(base+"/api/admin/logout",{headers:{origin:"https://untrusted.invalid"}})).status(),403);
    assert.equal((await context.request.get(base+"/api/admin/invitations")).status(),200);
    assert.equal((await context.request.post(base+"/api/admin/logout",{headers:{origin:base}})).status(),200);
    assert.ok(!(await context.cookies(base)).find(c=>c.name===cookie));
    await context.addCookies([{name:cookie,value:session.value,url:base,secure:true,httpOnly:true,sameSite:"Strict"}]);
    assert.equal((await context.request.get(base+"/api/admin/invitations")).status(),403);
    assert.deepEqual(errors,[],"Uncaught browser errors; failed request paths: "+JSON.stringify(failed.slice(-10)));
   }finally{await context.close();}
  }
  console.log("PASS: "+engine+" authenticated registrar desktop/mobile/narrow workspaces, persisted invitation draft, real password/TOTP login, secure cookies, replay rejection, logout/revocation, protected sessions and cross-origin rejection.");
 }finally{if(process.env.SAMANJASYA_V41_MAIL_MODE==="synthetic"){try{await require("../.ci-invitations/lib/mysql-pool.js").getPool().end();}catch{}}if(browser)await browser.close();await new Promise(resolve=>server.close(()=>resolve()));await db.end();}
}
main().catch(e=>{console.error("Authenticated browser acceptance failed:",e.message);process.exitCode=1;});
