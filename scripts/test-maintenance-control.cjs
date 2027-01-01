const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'sam-maintenance-test-'));
const secret=crypto.randomBytes(32).toString('hex'), auth='Basic '+Buffer.from('v4operator:'+secret).toString('base64');
const state=mode=>({version:1,mode,operatorSha256:crypto.createHash('sha256').update(secret).digest('hex')});
function mode(m){const tmp=path.join(root,'state.tmp');fs.writeFileSync(tmp,JSON.stringify(state(m)),{mode:0o600});fs.renameSync(tmp,path.join(root,'state.json'));}
(async()=>{
 const hooks=require('node:module').registerHooks({resolve(name,ctx,next){
  if(name==='./maintenance-control'&&ctx.parentURL?.endsWith('/maintenance-route.ts'))return {url:new URL('./maintenance-control.ts',ctx.parentURL).href,shortCircuit:true};
  return next(name,ctx);
 }});
 const c=await import('../lib/maintenance-control.ts');
 const {maintenanceRoute}=await import('../lib/maintenance-route.ts');
 const old={DB_HOST:process.env.DB_HOST,DB_PORT:process.env.DB_PORT,DB_NAME:process.env.DB_NAME,SAMANJASYA_MAINTENANCE_TEST_ROOT:process.env.SAMANJASYA_MAINTENANCE_TEST_ROOT};
 fs.mkdirSync(path.join(root,'leases'),{mode:0o700});mode('open');
 Object.assign(process.env,{DB_HOST:'127.0.0.1',DB_PORT:'33078',DB_NAME:'sam_ci_invitation',SAMANJASYA_MAINTENANCE_TEST_ROOT:root});
 assert.equal(c.maintenanceRoot(),root);assert.equal(c.maintenanceDecision(root,null),'allow');
 assert.throws(()=>c.assertMaintenanceLease(),/requires maintenance admission/);
 assert.equal(c.maintenanceDecision(root,null,'status'),'challenge');
 assert.equal(c.maintenanceDecision(root,auth,'status'),'allow');
 const leases=()=>fs.readdirSync(path.join(root,'leases')).length;
 let finish, entered;
 const started=new Promise(r=>entered=r);
 const blocked=new Promise(r=>finish=r);
 const running=c.guardedOperation(root,null,'request',async()=>{c.assertMaintenanceLease();entered();await blocked;c.assertMaintenanceLease();return 7});
 await started;assert.equal(leases(),1);
 mode('freeze');
 assert.equal(c.maintenanceDecision(root,auth),'blocked');
 assert.equal(c.maintenanceDecision(root,auth,'worker'),'blocked');
 let calls=0;
 assert.deepEqual(await c.guardedOperation(root,auth,'request',()=>++calls),{ok:false,decision:'blocked'});
 assert.equal(calls,0);assert.equal(leases(),1);
 const direct=maintenanceRoute(async ()=>{calls++;return Response.json({ok:true})});
 assert.equal((await direct(new Request('https://example.invalid/api',{headers:{Authorization:auth}}))).status,503);assert.equal(calls,0);
 let result=await c.authenticatedStatus(root,auth).json();assert.equal(result.mode,'freeze');assert.equal(result.activeLeases,1);
 finish();assert.deepEqual(await running,{ok:true,value:7});assert.equal(leases(),0);
 // Second independent process uses the same external state and cannot admit during freeze.
 const modulePath=path.join(__dirname,'../lib/maintenance-control.ts');
 const child=spawnSync(process.execPath,['--experimental-strip-types','-e',`(async()=>{const c=await import(${JSON.stringify(require('node:url').pathToFileURL(modulePath).href)});const r=await c.guardedOperation(process.argv[1],null,'request',()=>{throw Error('must not execute')});if(r.ok||r.decision!=='blocked')process.exit(1)})().catch(()=>process.exit(1))`,root],{encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);
 mode('operator');assert.equal(c.maintenanceDecision(root,null),'challenge');assert.equal(c.maintenanceDecision(root,'Basic '+Buffer.from('v4operator:'+'0'.repeat(64)).toString('base64')),'challenge');
 assert.equal(c.maintenanceDecision(root,auth,'worker'),'blocked');
 assert.equal(c.maintenanceResponse('challenge').status,401);
 assert.equal(c.maintenanceResponse('blocked').status,503);
 assert.deepEqual(await c.guardedOperation(root,auth,'request',()=>{c.assertMaintenanceLease();return 'ok'}),{ok:true,value:'ok'});
 await assert.rejects(c.guardedOperation(root,auth,'request',()=>{throw Error('handler error')}),/handler error/);assert.equal(leases(),0);
 assert.equal(c.authenticatedStatus(root,null).status,401);
 mode('open');assert.equal(c.maintenanceDecision(root,null,'worker'),'allow');
 // Corrupt/missing/overbroad state never unlocks target.
 fs.writeFileSync(path.join(root,'state.json'),'bad');assert.equal(c.maintenanceDecision(root,auth),'unavailable');
 mode('open');fs.chmodSync(path.join(root,'state.json'),0o644);assert.equal(c.maintenanceDecision(root,auth),'unavailable');
 mode('open');assert.equal(c.maintenanceDecision(root,null),'allow');
 process.env.DB_NAME='not_the_fixture';assert.equal(c.maintenanceRoot(),null);
 for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
 hooks.deregister();
 console.log('PASS: shared maintenance state, fail-closed permissions, auth, drain, leases, cross-process freeze, worker, recovery and DB admission');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
