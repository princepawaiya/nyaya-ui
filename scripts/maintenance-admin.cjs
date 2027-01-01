// Administrative control utility. Local tests may supply a temp dir; production invocation
// must explicitly point to the verified private maintenance directory. Never prints credentials.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [root,cmd,target]=process.argv.slice(2);
const die=m=>{console.error('STOP: '+m);process.exit(1)};
if(!root||!path.isAbsolute(root)||!['init','status','set'].includes(cmd))die('Usage: maintenance-admin.cjs absolute-root init|status|set [mode]');
const stateFile=path.join(root,'state.json'),leases=path.join(root,'leases');
function check(p,dir){const s=fs.lstatSync(p);if((dir?!s.isDirectory():!s.isFile())||(s.mode&0o077)!==0||(process.getuid&&s.uid!==process.getuid()))die('Private control permissions invalid')}
function read(){check(root,true);check(leases,true);check(stateFile,false);const s=JSON.parse(fs.readFileSync(stateFile,'utf8'));if(s.version!==1||!['open','freeze','operator'].includes(s.mode)||!/^[a-f0-9]{64}$/.test(s.operatorSha256))die('Invalid state');return s}
function write(s){const p=path.join(root,'.state-'+crypto.randomUUID());const fd=fs.openSync(p,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(s)+'\n');fs.fsyncSync(fd)}finally{fs.closeSync(fd)}fs.renameSync(p,stateFile);}
try{
 process.umask(0o077);
 if(cmd==='init'){
  if(fs.existsSync(root))die('Control already exists; preserve it');
  const hash=fs.readFileSync(0,'utf8').trim();if(!/^[a-f0-9]{64}$/.test(hash))die('Provide independent operator SHA256 hash on stdin');
  fs.mkdirSync(root,{mode:0o700});fs.mkdirSync(leases,{mode:0o700});write({version:1,mode:'open',operatorSha256:hash});
  console.log('Initialized OPEN (unrestricted normal operation).');process.exit(0)
 }
 const s=read(),n=fs.readdirSync(leases).length;
 if(cmd==='status'){console.log(JSON.stringify({mode:s.mode,activeLeases:n}));process.exit(0)}
 if(!['open','freeze','operator'].includes(target))die('Invalid target');
 if(s.mode===target){console.log('Already '+target);process.exit(0)}
 if(target!=='freeze'&&(s.mode!=='freeze'||n!==0))die('Only a drained freeze can be reopened or enter operator acceptance');
 // Freeze admission first, then a later status operation verifies the active leases drained.
 write({...s,mode:target});console.log('Set mode '+target);
}catch(e){die('Control operation failed: '+String(e.code||e.name||'unknown'))}
