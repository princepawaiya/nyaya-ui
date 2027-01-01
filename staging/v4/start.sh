#!/usr/bin/env bash
set -euo pipefail
umask 077
test "${SAMANJASYA_PROTECTED_FIXTURE:-}" = true
test "${DB_HOST:-}" = 127.0.0.1
test "${DB_PORT:-}" = 33078
test "${DB_NAME:-}" = sam_ci_invitation
test "${DB_USER:-}" = sam_ci
test "${DB_PASSWORD:-}" = synthetic-only
test "${SAMANJASYA_INVITATION_ORIGIN:-}" = https://127.0.0.1:3443
test "${SAMANJASYA_SYNTHETIC_SMTP_ENABLED:-}" = false
# Refuse reuse rather than overwrite existing accounts or test rows.
mkdir -m 700 /tmp/sam-v4-lab
mkdir -m 700 /tmp/sam-v4-lab/private
export SAMANJASYA_ADMIN_MFA_KEY="$(openssl rand -hex 32)"
# Seed exactly the same isolated fixture used in CI. Never import a production backup.
for script in test-invitations test-invitation-documents test-invitation-review test-invitation-handover test-application-communications test-application-corrections; do
  node node_modules/typescript/bin/tsc "scripts/$script.ts" --outDir .ci-invitations --module commonjs --target es2022 --esModuleInterop --skipLibCheck --strict
  node ".ci-invitations/scripts/$script.js"
done
node scripts/v4-protected-auth-fixture.cjs --write-lab-accounts
openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' -keyout /tmp/sam-v4-lab/key.pem -out /tmp/sam-v4-lab/cert.pem >/dev/null 2>&1
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3001 >/tmp/sam-v4-lab/next.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for i in $(seq 1 60); do
  if curl --fail --silent http://127.0.0.1:3001 >/dev/null; then break; fi
  sleep 2
done
curl --fail --silent http://127.0.0.1:3001 >/dev/null
node staging/v4/https-proxy.cjs
