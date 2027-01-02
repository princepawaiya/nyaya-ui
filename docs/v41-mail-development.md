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

## Increment 2 — synthetic database and UI integration

Added a strictly synthetic-only database service with independent encryption,
transactional sender grants and one-time authorization, application-sourced
recipients, individual/bulk queueing, synthetic acceptance state and history.
The applicant record includes an opt-in composer, and Super Admin has a
synthetic identity/grant settings page. The application persistence transaction
can queue an acknowledgement and index the email when the isolated fixture is
explicitly configured. The status API and screen can use consented email/code
lookup for indexed records and submit non-enumerating recovery requests.
The admin dashboard has a pending-request register; it cannot reset credentials.
The existing reference/code flow remains the default. The synthetic sink is
invoked only by the acceptance runner; it is not a live dispatcher or an
interactive mailbox. No real email delivery is implemented.

CI #129 had passed V4.1 unit and existing institutional/invitation tests until
the legacy release-schema check rejected the V4.1 branch name. The exact new
branch is now admitted in the existing CI-only schema/browser checks, with their
fixed loopback database and browser guards retained. Additive V4.1 schema and
transactional tests are included before the existing backup/restore rehearsal.
No migration has been applied to production.

Still blocked: authenticated provider feasibility and live transport; actual
mailbox delivery of OTPs; provider-backed sender verification; bulk selection
UI; certificate and official document attachment retrieval, authorization and
revalidation; official decision and recovery message integration; automatic
acknowledgement dispatch; existing-record email index backfill; credential reset
and recovery completion; secret expiry/retention and existing deletion workflow
compatibility; complete database, browser and security acceptance. Do not deploy.


## Increment 3 — consolidated CI #130 correction and synthetic integration

The institutional TypeScript test compiler does not resolve Next path aliases;
the applicant status route now uses a relative import. The pending-applications
register can compose separate editable drafts for up to 25 selected records.
Certificate messages retrieve the existing valid issued PDF and bind its hash
to OTP approval and synthetic dispatch. Approval/rejection reason choices
require a matching latest institutional decision. Recovery requests require an
assigned permitted officer and a one-time approval, bind the pending request
and prior tracking hash, generate a code server-side, and rotate it only upon
synthetic acceptance. Automatic acknowledgements can be consumed by the
synthetic sink; no real recipient can be used. Existing email+code records
without an index may match the exact normalized submitted email. Sender
retirement retains history. The existing authorized permanent deletion
transaction now removes V4.1 personal payloads and cancels pending challenges
while preserving unrelated recipients' history; partial schema fails closed.
The fixture test covers acknowledgement, OTP-bound recovery, code rotation
and certificate delivery. No production changes or live email.

Still NOT ready for release: provider-authenticated delivery and sender
verification, production outbox/OTP dispatcher, team communications, official
letters and authorized scanned non-certificate document attachments, full
HTTP/browser acceptance of V4.1 flows and retention scheduling. Actual
GoDaddy mailbox type, entitlement, TLS connectivity and credentials have not
been verified. Do not activate or deploy this branch. The synthetic acceptance
runner does not deliver any mailbox message.

### Consolidated isolated follow-up
- Added team communication from the admin dashboard, with active stored recipients,
  separate per-recipient drafts, individual/bulk sender grants, exact-target OTP
  binding, authenticated synthetic acceptance and an actor-scoped history.
- Applicant attachments may now include current scanned-clean PDF evidence already
  in encrypted private storage (up to three PDFs and 5 MiB total including a
  certificate). Recheck scope, effective version, content hash and length at
  draft, OTP request, authorization and dispatch. Cross-applicant documents,
  unchecked uploads and historical versions are not eligible.
- Added GoDaddy/Titan TLS delivery adapter using authenticated SMTP and a confirmed
  DATA response. The adapter requires explicit live-mode gates and is deliberately
  not connected to a production queue or scheduler. SMTP authentication and
  sending are simulated in CI; no mailbox credentials are stored or requested.
  A real provider session and durable live dispatcher/reconciliation (especially
  uncertain DATA acceptance and access-code rotation) remain release blockers.
- Added browser coverage of team composition, approval and the synthetic sink
  under the existing loopback HTTPS authenticated Chromium/WebKit acceptance.
- No arbitrary letter upload is provided: only existing authorized scanned PDFs
  and issued certificates can be attached. No production configuration or
  deployment changes.

### Durable dispatch continuation (not activated)
The V4.1 workspace and CLI dispatcher now share the durable claim/acceptance
path. Each message is permanently claimed in a committed transaction before
transport; the worker rechecks current authorization, revision, recipient,
consent and document hashes before sending. Confirmed SMTP DATA acceptance is
not inbox delivery. Pre-DATA errors are failed; ambiguous DATA acceptance and
abandoned claims older than two minutes are uncertain and never automatically
retried. Recovery leaves the old code intact on any failed or uncertain outcome.
If acceptance occurs but the database commit fails, the claim remains terminal
on subsequent stale-claim inspection. Do not reset claims or resend an uncertain
message. Investigate using the restricted audit register and provider evidence,
and start a new separately authorized recovery request where appropriate.

The production workspace and dispatcher remain disabled without the original
V4.1 live gates plus separate SAMANJASYA_V41_MAIL_WORKSPACE_ENABLED and
SAMANJASYA_V41_DISPATCH_WORKER_ENABLED switches. Live credential mapping is
server-only JSON in SAMANJASYA_V41_SMTP_CREDENTIALS keyed by exact official
mailbox address; do not commit, print or expose it in browser configuration.
The approval mailbox remains contact@samanjasya.com; each configured sender and
the approval mailbox must pass AUTH-only verification. The migration is still
development-only, and no cron or deployment is installed. Future release must
review provider sending limits, private credential provisioning and storage,
migration/rollback, scheduler and production-host egress separately.

Authentication-only feasibility on an authorized local Mac checkout (Node 22
and existing dependency installation; use the V4.1 staging branch, never the
production checkout). GoDaddy Professional Email powered by Titan uses
smtpout.secureserver.net:465 with verified implicit TLS; confirm the subscribed
mailbox product is Titan, not Microsoft 365. For each existing mailbox:
```bash
npx --no-install tsc scripts/verify-v41-smtp.ts --outDir /tmp/sam-v41-smtp-probe --module commonjs --target es2022 --esModuleInterop --skipLibCheck --strict
# zsh: no secret echoed or written to history; no database connection.
read -rs 'MAIL_PASSWORD?Existing mailbox password: '
printf '\n'
printf '%s' "$MAIL_PASSWORD" | SAMANJASYA_V41_SMTP_PROBE_ONLY=true node /tmp/sam-v41-smtp-probe/scripts/verify-v41-smtp.js empanelment@samanjasya.com
unset MAIL_PASSWORD
```
Repeat for contact@samanjasya.com where authorized. This sends only EHLO, AUTH
and QUIT (plus TLS handshake); never MAIL FROM, RCPT TO or DATA. Do not paste
credentials or AUTH responses in chat. A local PASS does not establish Hostinger
egress or delivery permission. No live mailbox authentication was attempted by CI.
