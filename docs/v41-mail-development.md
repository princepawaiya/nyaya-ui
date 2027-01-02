# V4.1 isolated communication foundation — NOT a release candidate

Base: 1ff6af34be41ef16bfec65aba517f0fa2aa768db (V4.0 production release).
Branch: empanelment-v4.1-staging. This increment is not deployable V4.1.

Implemented: separate opt-in mail policy, role/sender-grant primitives, immutable
draft/recipient/attachment fingerprint, expiry and attempt/replay validation
primitives, standard template generation, additive draft schema, PDF MIME builder,
synthetic SMTP command harness, and an authentication-only TLS probe for GoDaddy
Professional Email/Titan. No application routes, cron, production flags, or live
transport are changed. No emails are transmitted by the tests.

Proposed defaults: empanelment@samanjasya.com; approval mailbox
contact@samanjasya.com. Sender addresses must correspond to provisioned, verified
mailboxes or provider-authorized identities, not arbitrary From headers. The
existing production communication flags must remain unchanged. Verify the
actual GoDaddy subscription type and existing mailbox entitlements first.
Professional Email/Titan documentation:
Microsoft 365 SMTP AUTH is a separate provider path: if existing security policy
blocks SMTP AUTH, do not weaken that policy; evaluate an authorized modern-auth
transport under the existing subscription. No mailbox purchases or changes.

The Titan probe uses fixed smtpout.secureserver.net:465, validated TLS, bounded
timeouts, EHLO/AUTH/QUIT only, and generic failures. It was tested with a mock
channel, not against a real mailbox. Hostinger egress, provider account type,
authentication and sender rights are not verified. No real credentials needed
for synthetic tests; never put credentials in a repository or reports.

Remaining release blockers:
- Implement transactional OTP issue, reservation, attempt counting, consumption
  and dispatch; independently encrypted payload storage, key separation,
  idempotency and uncertainty handling; enforce permissions at every route.
- Implement Super Admin sender and per-role/user grants UI, sender verification,
  approved template composer on records and protected bulk selection, audit
  history and attachment authorization/decryption/scan against existing storage.
- Wire applicant acknowledgement only after successful submission, without
  logging plaintext access codes; transactional recovery under individually
  authorized OTP and stored applicant email only.
- Implement email + access code lookup with ambiguity handling, uniform errors,
  throttling, existing access-code verification and privacy notice/consent.
- Validate additive schema against disposable MariaDB, including backup/restore,
  retention and deletion compatibility; add synthetic DB, HTTP, worker and
  browser acceptance for all above flows. Do not apply schema to production.
- Do not enable live dispatch, deployment, migration, merge or real delivery
  unless separate release authorization and all gates pass.

Targeted test: `npx tsc scripts/test-v41-mail.ts --outDir /tmp/sam-v41-test --module commonjs --target es2022 --esModuleInterop --skipLibCheck --strict && node /tmp/sam-v41-test/scripts/test-v41-mail.js`.
