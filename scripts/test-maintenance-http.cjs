// Run only in isolated existing build container; no network publication or DB connection.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'sam-http-maintenance-'));
const secret=crypto.randomBytes(32).toString('hex'),auth='Basic '+Buffer.from('v4operator:'+secret).toString('base64');
const expected=process.argv[2];assert(['bridge','candidate'].includes(expected));
fs.mkdirSync(path.join(root,'leases'),{mode:0o700});
function mode(mode){const tmp=path.join(root,'state.tmp');fs.writeFileSync(tmp,JSON.stringify({version:1,mode,operatorSha256:crypto.createHash('sha256').update(secret).digest('hex')}),{mode:0o600});fs.renameSync(tmp,path.join(root,'state.json'))}
mode('open');
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3001'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',DB_HOST:'127.0.0.1',DB_PORT:'33078',DB_NAME:'sam_ci_invitation',DB_USER:'unused',DB_PASSWORD:'test-only',SAMANJASYA_MAINTENANCE_TEST_ROOT:root,SAMANJASYA_SUBMISSIONS_ENABLED:'false'},stdio:['ignore','inherit','inherit']});
const request=(route,method='GET',credential)=>fetch('http://127.0.0.1:3001'+route,{method,headers:{...(credential?{Authorization:credential}:{}),'Cache-Control':'no-cache'},redirect:'manual',signal:AbortSignal.timeout(10000)});
async function main(){
 for(let i=0;i<60;i++){try{if((await request('/api/maintenance-status','GET',auth)).status===200)break}catch{}if(i===59)throw Error('server did not start');await new Promise(r=>setTimeout(r,1000))}
 let r=await request('/api/maintenance-status','GET',auth);assert.deepEqual(await r.json(),{version:1,release:expected,mode:'open',activeLeases:0});
 assert.equal((await request('/api/applications/submit')).status,200);
 mode('freeze');
 for(const [route,method] of [['/','GET'],['/admin/login','GET'],['/api/admin/production-check','GET'],['/api/applications/submit','POST'],['/api/applicant/status','POST'],['/api/admin/login','POST'],['/api/health/database','GET']]){
  assert.equal((await request(route,method)).status,503,route);assert.equal((await request(route,method,auth)).status,503,route+' authorized during freeze');
 }
 r=await request('/api/maintenance-status','GET',auth);assert.deepEqual(await r.json(),{version:1,release:expected,mode:'freeze',activeLeases:0});
 assert.equal((await request('/api/maintenance-status')).status,401);
 mode('operator');assert.equal((await request('/api/applications/submit')).status,401);assert.equal((await request('/api/applications/submit','GET',auth)).status,200);
 assert.equal((await request('/api/admin/production-check','GET',auth)).status,404);
 assert.equal((await request('/admin/login','GET',auth)).status,200);
 mode('freeze');fs.writeFileSync(path.join(root,'state.json'),'broken');assert.equal((await request('/api/applications/submit','GET',auth)).status,503);
 mode('open');assert.equal((await request('/api/applications/submit')).status,200);
 console.log('PASS: real Next HTTP admission, freeze, operator-only access, existing feature gates and recovery ('+expected+')');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{child.kill('SIGTERM');await new Promise(r=>{if(child.exitCode!==null||child.signalCode)r();else child.once('exit',r);setTimeout(r,5000).unref()});fs.rmSync(root,{recursive:true,force:true})});
