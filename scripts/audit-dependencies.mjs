import {spawnSync} from 'node:child_process';
let findings = false;
for (const [scope, args] of [['all', []], ['production', ['--omit=dev']]]) {
  const result = spawnSync('npm', ['audit', '--package-lock-only', '--json', ...args], {encoding:'utf8'});
  const report = JSON.parse(result.stdout || '{}');
  if (result.error || report.error || !report.metadata || result.status > 1) throw new Error('Dependency audit unavailable: ' + scope);
  console.log('AUDIT_' + scope + '=' + JSON.stringify(report));
  findings ||= report.metadata.vulnerabilities.total > 0;
}
if (findings && !process.argv.includes('--report-only')) process.exitCode = 1;
