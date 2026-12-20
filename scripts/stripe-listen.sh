#!/usr/bin/env bash
# Start the Stripe CLI webhook forwarder, capture the signing secret it prints
# ("whsec_..."), write it into .env, and restart the local app so
# /api/billing/webhook verifies events instead of answering 400.
#
# Usage: sh scripts/stripe-listen.sh
#
# The listener keeps running in the background after the script exits; its log
# is /tmp/stripe-listen.log. Run the script again whenever you want a fresh
# listener (the secret changes on every restart).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PATH="/opt/homebrew/bin:/opt/homebrew/opt/postgresql@16/bin:$PATH"

ENV_FILE="$ROOT/.env"
LOG_FILE="/tmp/stripe-listen.log"
APP_LOG="/tmp/chess-start.log"
PID_FILE="/tmp/stripe-listen.pid"
PORT="${PORT:-3000}"

if [ ! -f "$ENV_FILE" ]; then
  echo "No .env in $ROOT" >&2
  exit 1
fi

if ! command -v stripe >/dev/null 2>&1; then
  echo "Stripe CLI not found. Install it with: brew install stripe/stripe-cli/stripe" >&2
  exit 1
fi

# Stop a listener this script started earlier (its secret is now stale).
if [ -f "$PID_FILE" ]; then
  OLD_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
fi
pkill -f "stripe listen --events checkout.session.completed" 2>/dev/null || true
sleep 0.5

: > "$LOG_FILE"
nohup npm run stripe:listen > "$LOG_FILE" 2>&1 &
LISTEN_PID=$!
echo "$LISTEN_PID" > "$PID_FILE"

SECRET=""
for _ in $(seq 1 60); do
  if ! kill -0 "$LISTEN_PID" 2>/dev/null; then
    echo "stripe listen exited before printing a secret:" >&2
    cat "$LOG_FILE" >&2
    exit 1
  fi
  SECRET="$(grep -Eo 'whsec_[A-Za-z0-9]+' "$LOG_FILE" | head -n 1 || true)"
  if [ -n "$SECRET" ]; then
    break
  fi
  sleep 0.5
done

if [ -z "$SECRET" ]; then
  echo "Did not see a webhook signing secret in $LOG_FILE after 30s:" >&2
  cat "$LOG_FILE" >&2
  exit 1
fi

python3 - "$ENV_FILE" "$SECRET" <<'PY'
import os
import sys

path, secret = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8") as fh:
    lines = fh.readlines()

replaced = False
for i, line in enumerate(lines):
    if line.startswith("STRIPE_WEBHOOK_SECRET="):
        lines[i] = f'STRIPE_WEBHOOK_SECRET="{secret}"\n'
        replaced = True
if not replaced:
    if lines and not lines[-1].endswith("\n"):
        lines[-1] += "\n"
    lines.append(f'STRIPE_WEBHOOK_SECRET="{secret}"\n')

tmp = path + ".tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    fh.writelines(lines)
os.chmod(tmp, os.stat(path).st_mode & 0o777)
os.replace(tmp, path)
PY

echo "Wrote new STRIPE_WEBHOOK_SECRET to .env"

# Restart the app so it picks up the new secret.
PIDS="$(lsof -ti tcp:"$PORT" 2>/dev/null || true)"
if [ -n "$PIDS" ]; then
  # shellcheck disable=SC2086
  kill $PIDS 2>/dev/null || true
  for _ in $(seq 1 20); do
    if ! lsof -ti tcp:"$PORT" >/dev/null 2>&1; then
      break
    fi
    sleep 0.25
  done
fi

nohup npm start > "$APP_LOG" 2>&1 &

for _ in $(seq 1 60); do
  CODE="$(curl -s -o /dev/null -m 2 -w '%{http_code}' "http://localhost:$PORT/" || true)"
  if [ -n "$CODE" ] && [ "$CODE" != "000" ]; then
    echo "App restarted on http://localhost:$PORT (HTTP $CODE)"
    echo "Stripe listener is running (pid $(cat "$PID_FILE")), log: $LOG_FILE"
    exit 0
  fi
  sleep 0.5
done

echo "App did not come back on port $PORT after 30s; see $APP_LOG" >&2
cat "$APP_LOG" >&2
exit 1
