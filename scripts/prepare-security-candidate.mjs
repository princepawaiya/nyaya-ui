// Temporary CI-only resolution step; its reviewed lockfile is committed separately.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const before=JSON.parse(readFileSync('package-lock.json','utf8'));
const pkg=JSON.parse(readFileSync('package.json','utf8'));
pkg.dependencies.next='16.5.1';
pkg.devDependencies['eslint-config-next']='16.5.1';
writeFileSync('package.json',JSON.stringify(pkg,null,2)+'\n');
execFileSync('npm',['install','--package-lock-only','--ignore-scripts'],{stdio:'inherit'});
execFileSync('npm',['update','--package-lock-only','--ignore-scripts','@babel/core','typescript-eslint','@typescript-eslint/eslint-plugin','@typescript-eslint/parser','@typescript-eslint/type-utils','@typescript-eslint/typescript-estree','@typescript-eslint/utils','baseline-browser-mapping','brace-expansion','browserslist','cross-spawn','js-yaml','minimatch','nanoid','postcss','source-map-js','zod'],{stdio:'inherit'});
const after=JSON.parse(readFileSync('package-lock.json','utf8'));
console.log('CANDIDATE_PACKAGE='+JSON.stringify(JSON.parse(readFileSync('package.json','utf8'))));
for(const key of new Set([...Object.keys(before.packages),...Object.keys(after.packages)])){
 if(JSON.stringify(before.packages[key])!==JSON.stringify(after.packages[key]))console.log('LOCK_PACKAGE='+JSON.stringify([key,after.packages[key]??null]));
}
