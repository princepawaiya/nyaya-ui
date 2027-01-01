# V4 protected staging lab – release preparation

**Synthetic data only. No merge, public domain, live database, live SMTP, real credentials or production activation.** This is a portable private lab, not a production-ready deployment. Use a fresh checkout of the verified staging commit after its CI succeeds. Never run it in a production app directory.

## Isolation design

- Separate Compose project `sam-v4-protected-lab`, disposable MariaDB 11.4 database, only synthetic fixture data. The DB listens on loopback in its own container network namespace; the app shares that namespace. The bridge is internal and has no external network route. The only published port is host **127.0.0.1:3443**, not 0.0.0.0. No production volumes, network, secrets or database imported.
- Exact existing V4 synthetic database guard is unchanged. The login and logout routes use the existing institutional origin guard: only in the exact isolated DB with feature flag and explicit non-production origin does the alternate origin apply. The normal production origin rule remains unchanged.
- The synthetic fixture creates random separate passwords and encrypted TOTP secrets for six roles, using a generated MFA encryption key. Credentials are written only to a private file inside the app container, not printed in application or CI logs. Never enter real data or credentials in this lab. The seed encryption keys and database passwords are published synthetic fixture values, not secrets suitable for real data.
- The UI shows the existing communication register and synthetic capture evidence generated during initialization. Runtime mail dispatch is disabled, and the real SMTP integration is still unimplemented. Do not enable dispatch or add remote SMTP credentials. Scanner is intentionally disabled and uploads requiring scanning fail closed. Existing synthetic document data is incomplete; this lab does not represent every live file or full live schema.

## Preflight and private activation (only on an expressly selected existing machine)

Use a dedicated trusted single-user Mac with Docker Desktop, or an already authorized Linux VPS with Docker and spare resources. No new plan, DNS, public reverse proxy, firewall opening, or paid service. Do not assume any of the existing production servers is the target. Verify the selected Docker context and ensure no existing project/container uses the lab name or port 3443; abort if any collision or insufficient resources. Do not stop any existing service.

From a **new clone** of the verified staging branch (never a live checkout):

```bash
git rev-parse HEAD
docker context show
docker compose version
docker compose ls
docker ps -a --format 'table {{.Names}}\t{{.Ports}}'
docker compose -f staging/v4/compose.yml config --quiet
docker compose -f staging/v4/compose.yml up --build -d
docker compose -f staging/v4/compose.yml ps
docker compose -f staging/v4/compose.yml logs --tail=25 app
```

The first initialization compiles the app, seeds synthetic workflow evidence and creates test accounts. Wait for the exact readiness message. If startup fails, inspect logs and stop only this lab; do not run the seed again against a reused database. A repeat or partial initialization is intentionally not supported; do not overwrite existing data. No deletion command is included.

For a local Mac, access `https://127.0.0.1:3443/admin/login`. For a selected remote VPS, from your Mac use `ssh -N -L 127.0.0.1:3443:127.0.0.1:3443 YOUR_AUTHORIZED_VPS_SSH_TARGET`; then use the same local URL. Verify SSH host key as usual, never expose port 3443 to the internet. Self-signed TLS is generated for this synthetic lab; verify the certificate fingerprint independently before proceeding through a browser warning, and use a dedicated browser profile. Never disable TLS verification globally.

```bash
docker compose -f staging/v4/compose.yml exec -T app openssl x509 -in /tmp/sam-v4-lab/cert.pem -noout -fingerprint -sha256
# Private terminal only: contains synthetic passwords and authenticator setup keys.
docker compose -f staging/v4/compose.yml exec -T app cat /tmp/sam-v4-lab/accounts.json
```

Enter the corresponding Base32 secret in an authenticator as a time-based 6-digit code, 30-second period, SHA-1. Keep accounts separate, do not send credentials to chat, and restrict terminal access. Log in as Registrar, scrutiny officer, committee member and audit officer, capture non-sensitive acceptance evidence only. For normal shutdown (does not delete volumes or data): `docker compose -f staging/v4/compose.yml stop`. Lab restart/reinitialization is not automatic; use a new approved disposable lab only after reviewing the prior evidence. Do not delete existing containers, volumes or files.

## Acceptance matrix

1. Registrar: verify successful login using real password and TOTP, no unauthorized cross-origin actions, create/edit invitation, verify independent review and history, inspect handover/corrections/communications.
2. Scrutiny officer and committee member: correct assigned record scope and independent approvals; no Registrar-only actions. Audit officer: no invitation writes or unauthorized API access. Super Admin: no unilateral formal exemption. Verify consent, training prerequisite, certificate issuance and correction gates using synthetic fixture evidence.
3. Access recovery: verify single-use recovery and no plaintext permanent password email; synthetic SMTP fixtures capture PDF MIME and never deliver externally. Real SMTP must remain disabled.
4. Document scanning: verify fail-closed state; provision reviewed standalone staging scanner with fresh signatures separately before testing real synthetic uploads end-to-end. No scanner bypass.
5. Desktop Chromium and mobile WebKit, at 1440, 390 and 320 px; check route protection, secure session cookies, TOTP replay, logout revocation, form layout, and no uncaught errors.
6. Review fresh production encrypted backups, verify actual MariaDB schema and restore in a compatible isolated environment, independently review release-enablement gates, production scanning, sender authentication and SMTP controls, retention policy and Rules, then obtain separate authorization before any release. See [Batch 10 gates](v4-batch-10-release-acceptance.md).

Automated CI covers the real MFA login/logout and synthetic workflows; the hosted lab requires an actual machine and owner acceptance. A green CI is not evidence of a hosted deployment or production readiness.
