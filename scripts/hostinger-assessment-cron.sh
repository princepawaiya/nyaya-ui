#!/bin/bash
# Copy outside the web root; see docs/hostinger-assessment-cron.md.
set -eu
umask 077
PRIVATE_DIR=/home/u172829258/samanjasya-private/assessment
APP_LINK=/home/u172829258/domains/samanjasya-odr-empanelment.samanjasya.com/hbuilds/current/nodejs
NODE=/opt/alt/alt-nodejs22/root/bin/node
ENV_FILE="$PRIVATE_DIR/worker.env"
LOG_DIR="$PRIVATE_DIR/logs"
mkdir -p "$LOG_DIR"
exec >> "$LOG_DIR/timeout-$(date -u +%F).log" 2>&1
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
exec 9> "$PRIVATE_DIR/worker.lock"
if ! /usr/bin/flock -n 9; then
  log 'SKIP previous timeout worker is still running'
  exit 0
fi
trap 'code=$?; log "END exit=$code"' EXIT
log 'START timeout worker'
# Resolve the current release once, so deployment switching cannot mix releases.
cd -P "$APP_LINK"
APP_DIR=$(pwd -P)
test -x "$NODE"
test -r "$ENV_FILE"
test -f "$APP_DIR/.assessment-worker/scripts/score-expired-assessments.js"
# Refuse shared-readable credentials. Never source the file as shell code.
test "$(stat -c %a "$ENV_FILE")" = 600
test "$(stat -c %u "$ENV_FILE")" = "$(id -u)"
/usr/bin/timeout -k 5 50 /usr/bin/env -i PATH=/usr/bin:/bin TZ=UTC NODE_ENV=production \
  "$NODE" --env-file="$ENV_FILE" "$APP_DIR/.assessment-worker/scripts/score-expired-assessments.js"
