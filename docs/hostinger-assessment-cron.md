# Private examination timeout cron — Hostinger

Prepared for `samanjasya-odr-empanelment.samanjasya.com`, hosting account `u172829258`, Node.js **22**. Read-only account inspection on 2026-12-12 found no examination cron; the existing hourly antivirus updater must remain unchanged. Git auto-deployment is already enabled for this branch. No cron, environment values, or examination activation is changed by this document.

## Build and deployment prerequisite

`npm run build` now compiles `.assessment-worker/scripts/score-expired-assessments.js` before the unchanged Next.js webpack build. Cron runs the compiled worker, not TypeScript or npm installation. `npm run assessment:expire` runs the same artifact. The artifact and runtime `node_modules` must exist in the deployed release; they must not be placed in `public/` or served as static content.

Hostinger's Node.js cron documentation specifies `hbuilds/current/nodejs` for current deployments and `/opt/alt/alt-nodejs22/root/bin/node` for Node 22. Verify these paths by SSH as the hosting account **after the tested commit is deployed**:

```sh
/opt/alt/alt-nodejs22/root/bin/node --version
test -f /home/u172829258/domains/samanjasya-odr-empanelment.samanjasya.com/hbuilds/current/nodejs/.assessment-worker/scripts/score-expired-assessments.js
test -d /home/u172829258/domains/samanjasya-odr-empanelment.samanjasya.com/hbuilds/current/nodejs/node_modules/mysql2
command -v flock timeout stat
```

Stop if a check fails. Confirm the deployed layout/build artifact with Hostinger; do not guess another release path or compile in cron. The wrapper resolves `current` once to avoid mixing files during deployment.

## Private files and environment

Create only the dedicated directory, without replacing any existing private files:

```sh
umask 077
mkdir -p /home/u172829258/samanjasya-private/assessment/logs
chmod 700 /home/u172829258/samanjasya-private/assessment /home/u172829258/samanjasya-private/assessment/logs
```

Copy the reviewed `scripts/hostinger-assessment-cron.sh` from this release to `/home/u172829258/samanjasya-private/assessment/run-timeouts.sh`, owned by `u172829258`, mode `700`. It contains no credentials. Create `worker.env` in that same private directory, owned by the same account, mode `600`; if it already exists, review it instead of overwriting it. Enter values in a secure server editor or file manager, never in a command argument, chat, Git, logs, or a public directory:

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=<existing application database user>
DB_NAME=<existing application database name>
DB_PASSWORD="<existing database password; use Node dotenv quoting>"
SAMANJASYA_OFFICIAL_ASSESSMENT_ENABLED=false
SAMANJASYA_REVIEW_RECORDING_ENABLED=false
```

The placeholder lines must be replaced privately before use. Use the existing application's database identity; no schema changes or new database grants are required. Node parses the file as dotenv, never as shell code. Quote values containing `#` or spaces according to Node dotenv syntax; do not shell-escape them. No admin session, tracking token, API token, storage key, or question-bank secret is needed.

Hostinger cron does **not** inherit the website's environment variables. The wrapper starts with a clean environment and uses `--env-file` so inherited values cannot silently override these flags. Keep both flags `false` throughout production-readiness work. Any future activation must be separately authorized and keep the worker gates consistent with the website's gates; enabling only the worker must never be used as a workaround.

```sh
chmod 600 /home/u172829258/samanjasya-private/assessment/worker.env
/bin/bash /home/u172829258/samanjasya-private/assessment/run-timeouts.sh
```

With gates false, expect a disabled message and `END exit=0`, with no database connection or scoring. This is the only production smoke check described here. Before future activation, exercise timeout scoring on isolated staging data and confirm one assessment/audit record per attempt. CI tests that behavior in a disposable MariaDB database.

## Exact hPanel configuration (prepared; not installed)

Open the website dashboard → **Advanced → Cron Jobs** → custom command. Use:

```text
/bin/bash /home/u172829258/samanjasya-private/assessment/run-timeouts.sh
```

Set **Minute `*`, Hour `*`, Day `*`, Month `*`, Weekday `*`** (every minute, UTC). The equivalent crontab entry is:

```cron
* * * * * /bin/bash /home/u172829258/samanjasya-private/assessment/run-timeouts.sh
```

The hPanel command is under 255 characters and has no `%` or redirection characters; date formatting and redirection are inside the private wrapper. Do not paste the schedule fields into hPanel's command field. Do not replace the existing antivirus cron. Save the job only after the path and disabled-gate smoke checks pass; this task prepares instructions and does not create the job.

## Logging and execution limits

The wrapper appends UTC start/end records, the existing worker's aggregate scoring count or disabled message, and errors to:

```text
/home/u172829258/samanjasya-private/assessment/logs/timeout-YYYY-MM-DD.log
```

New logs use mode `600` under mode `700` directories. No credential values, applicant answers or identifiers are logged. Do not enable shell tracing (`set -x`) or dump the environment. The wrapper preserves a nonzero worker exit code; `124` indicates the 50-second timeout (with a five-second kill grace). `SKIP` means another invocation owns the lock. Repeated errors, missing successful runs, or repeated skips require investigation. Keep logs private, review disk usage, and apply the institution's approved retention policy; the script does not delete existing logs.

The worker processes at most 100 expired attempts per run, using the existing database clock and transactional scoring. A job delayed beyond one minute cannot accept late answers. If the backlog exceeds one batch per minute, address capacity before activation; this change does not alter examination settings or institutional workflows. Killing a run may leave some earlier attempts committed; retries are safe and score each remaining attempt once.

## Sources and limits of verification

- [Hostinger Node.js cron paths, environment loading, UTC and command limits](https://www.hostinger.com/support/how-to-run-cron-jobs-for-node-js-websites-at-hostinger/)
- [Hostinger cron output](https://www.hostinger.com/support/5647075-how-to-check-the-output-of-a-cron-job-at-hostinger/)
- [Hostinger wrapper scripts for special characters](https://www.hostinger.com/support/5646919-how-to-set-up-a-cron-job-with-special-characters-at-hostinger/)

Account, runtime and current cron inventory were verified through the Hostinger connector. The private filesystem paths, permissions, runtime artifact and live scheduler execution still require the SSH preflight above. No production secrets were read or changed.
