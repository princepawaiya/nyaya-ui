# Official assessment persistence and verification

Answers are saved in the existing `official_assessment_attempts.answers_json` column. No schema, question-bank, examination settings, authentication policy, or feature-flag default is changed. Each save is an authenticated patch; omitted questions are retained. Concurrent requests serialize on the application row, then the attempt row. For the same question, the last accepted save wins. Candidates should use one tab.

After refresh, candidates re-enter their reference and confidential tracking code. The server returns the saved answers and original paper with its remaining time. Credentials are never persisted in browser storage. Failed saves remain pending and retry; the page distinguishes pending answers from acknowledged saves. Answers never acknowledged by the server cannot be recovered after closing the browser.

The database clock rejects late answers. Submission and timeout scoring atomically write the attempt, assessment record, and audit entry. Timeout scores only already saved answers (zero if none); `expired` remains the attempt state, with the resulting passed/failed assessment record. Duplicate submissions and concurrent timeout workers cannot create duplicate results. Previously expired attempts are not retrospectively changed.

Administrative eligibility, assessment, scrutiny, and document verification mutations are blocked once an official attempt exists. Training and institutional decisions are blocked while an attempt is authorized or started. Completed official results cannot be manually overwritten through assessment reviews. These checks run while holding the same application lock used by saves and scoring.

## Timeout scheduling — deployment prerequisite

The browser synchronizes automatically on timeout. To score when the browser is closed, follow [the exact Hostinger cron runbook](hostinger-assessment-cron.md). The build compiles the worker; the private scheduler executes it every minute with restricted environment and logging. `npm run assessment:expire` runs the precompiled worker locally using the existing official-assessment/review feature gates. This command processes up to 100 due attempts per invocation; monitor job failures and backlog, and increase scheduling frequency if required. It exposes no public endpoint and is safe to retry or run concurrently. Scoring may occur up to the scheduler interval after the deadline, but late answers are never accepted.

This change does not install a production schedule, enable examinations, modify production data, or approve/import questions. Configure and verify the scheduler in staging before any separately authorized production activation. Preserve the existing global request limit; confirm expected candidate concurrency against that limit before rollout.

## Consolidated checks

- `npm run test:unit`: synthetic submission/persistence, document encryption, assessment selection and validation, unchanged examination defaults, pass boundary, answer-key redaction.
- `npm run test:integration`: requires a fresh disposable MariaDB at `127.0.0.1:33077`, database/user `sam_ci`, password `synthetic-only`. Uses synthetic tables and questions only. Covers existing institutional workflow/certificates plus actual applicant HTTP handler autosaves, restoration, concurrent requests, timeout workers, late writes, workflow locks, origin/authentication/MFA, feature gates, and idempotency.
- `npx tsc --noEmit` and `npm run build` validate the complete application.
- `.github/workflows/empanelment-ci.yml` runs these checks in its isolated MariaDB container with production feature flags off outside the test processes.

Do not run the integration fixtures against an existing application database.
