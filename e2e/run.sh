#!/usr/bin/env bash
# One-command end-to-end check for the Blatbot console: starts a real backend
# (the real inkbox_claude.console routes from the backend working copy, bound to
# this box's Tailscale address) and the real frontend (this repo's static/ +
# index.html, unmodified) on their own ports, runs the headless Playwright
# checks, then shuts everything down. Exits non-zero on any check failure.
#
# Usage: ./run.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV="${E2E_PYTHON:-$HOME/scratch/pw-venv/bin/python}"
export E2E_BACKEND_REPO="${E2E_BACKEND_REPO:-$HOME/blatbot/app}"

# The backend runs the gateway's own code (its inbox and owner session answer the composer), so it needs
# the gateway's packages; the browser checks need playwright. Two interpreters when they are not one.
BACKEND_VENV="${E2E_BACKEND_PYTHON:-}"
if [[ -z "$BACKEND_VENV" ]]; then
  for candidate in "$E2E_BACKEND_REPO/.venv/bin/python" "$HOME/blatbot/app/.venv/bin/python" "$VENV"; do
    if [[ -x "$candidate" ]]; then BACKEND_VENV="$candidate"; break; fi
  done
fi

BACKEND_PORT="${E2E_BACKEND_PORT:-18794}"
# A second bot's backend, for the bot switcher check: same code, its own made-up store.
SECOND_PORT="${E2E_SECOND_PORT:-$((BACKEND_PORT + 2))}"
FRONTEND_PORT="${E2E_FRONTEND_PORT:-18795}"

TAILNET_IP="$(tailscale ip -4 2>/dev/null | head -n1 || true)"
if [[ -z "$TAILNET_IP" ]]; then
  echo "FAIL: no Tailscale IPv4 address on this machine (tailscale ip -4 returned nothing)." >&2
  echo "Refusing to weaken the tailnet gate by binding to 127.0.0.1 instead." >&2
  exit 1
fi

TMPDIR_RUN="$(mktemp -d /tmp/blatbot-console-e2e.XXXXXX)"
DB_PATH="$TMPDIR_RUN/console.db"
BACKEND_LOG="$TMPDIR_RUN/backend.log"
SECOND_LOG="$TMPDIR_RUN/backend2.log"
FRONTEND_LOG="$TMPDIR_RUN/frontend.log"

FRONTEND_ORIGIN="http://127.0.0.1:${FRONTEND_PORT}"
BACKEND_TAILNET_BASE="http://${TAILNET_IP}:${BACKEND_PORT}"
BACKEND_LOOPBACK_BASE="http://127.0.0.1:${BACKEND_PORT}"

cleanup() {
  [[ -n "${BACKEND_PID:-}" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  [[ -n "${SECOND_PID:-}" ]] && kill "$SECOND_PID" 2>/dev/null || true
  [[ -n "${FRONTEND_PID:-}" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT

echo "Starting backend on 0.0.0.0:${BACKEND_PORT} (tailnet ${TAILNET_IP}), origins=${FRONTEND_ORIGIN}"
"$BACKEND_VENV" "$HERE/backend_launcher.py" 0.0.0.0 "$BACKEND_PORT" "$FRONTEND_ORIGIN" "$DB_PATH" \
  > "$BACKEND_LOG" 2>&1 &
BACKEND_PID=$!
E2E_SEED_VARIANT=second "$BACKEND_VENV" "$HERE/backend_launcher.py" 0.0.0.0 "$SECOND_PORT" "$FRONTEND_ORIGIN" "$TMPDIR_RUN/second.db" \
  > "$SECOND_LOG" 2>&1 &
SECOND_PID=$!

echo "Starting frontend on 127.0.0.1:${FRONTEND_PORT} -> api ${BACKEND_TAILNET_BASE}/console/api"
"$VENV" "$HERE/frontend_server.py" 127.0.0.1 "$FRONTEND_PORT" \
  "${BACKEND_TAILNET_BASE}/console/api" "${BACKEND_TAILNET_BASE}/console/events" \
  > "$FRONTEND_LOG" 2>&1 &
FRONTEND_PID=$!

# wait for both to report ready
for i in $(seq 1 200); do
  grep -q READY "$BACKEND_LOG" 2>/dev/null && grep -q READY "$FRONTEND_LOG" 2>/dev/null && grep -q READY "$SECOND_LOG" 2>/dev/null && break
  sleep 0.2
done
if ! grep -q READY "$BACKEND_LOG" 2>/dev/null; then
  echo "FAIL: backend never became ready"; cat "$BACKEND_LOG" >&2; exit 1
fi
if ! grep -q READY "$FRONTEND_LOG" 2>/dev/null; then
  echo "FAIL: frontend never became ready"; cat "$FRONTEND_LOG" >&2; exit 1
fi

set +e
E2E_SECOND_BASE="http://${TAILNET_IP}:${SECOND_PORT}" "$VENV" "$HERE/${E2E_CHECK:-check.py}" "$FRONTEND_ORIGIN" "$BACKEND_TAILNET_BASE" "$BACKEND_LOOPBACK_BASE"
STATUS=$?
# The calm check reads every page at rest against the same made-up backend (check_calm.py).
if [[ -z "${E2E_CHECK:-}" ]]; then
  "$VENV" "$HERE/check_calm.py" "$FRONTEND_ORIGIN"
  CALM=$?
  [[ $STATUS -eq 0 ]] && STATUS=$CALM
  # The brain check answers the brain's reads with invented data in the browser (check_brain.py).
  "$VENV" "$HERE/check_brain.py" "$FRONTEND_ORIGIN"
  BRAIN=$?
  [[ $STATUS -eq 0 ]] && STATUS=$BRAIN
  # The access check answers the brain's access reads with invented data in the browser (check_access.py).
  "$VENV" "$HERE/check_access.py" "$FRONTEND_ORIGIN"
  ACCESS=$?
  [[ $STATUS -eq 0 ]] && STATUS=$ACCESS
  # The memory check answers the Memory page's reads with invented data in the browser (check_memory_open.py).
  "$VENV" "$HERE/check_memory_open.py" "$FRONTEND_ORIGIN"
  MEMOPEN=$?
  [[ $STATUS -eq 0 ]] && STATUS=$MEMOPEN
  # The approval card check answers the waiting asks with made-up cards (check_cards.py).
  "$VENV" "$HERE/check_cards.py" "$FRONTEND_ORIGIN"
  CARDS=$?
  [[ $STATUS -eq 0 ]] && STATUS=$CARDS
  # The Settings page check answers the settings reads with made-up settings in the browser (check_settings_style.py).
  "$VENV" "$HERE/check_settings_style.py" "$FRONTEND_ORIGIN"
  SETSTYLE=$?
  [[ $STATUS -eq 0 ]] && STATUS=$SETSTYLE
  # The Tools section check runs the stub's made-up tool table on its own ports (check_tools.py).
  "$VENV" "$HERE/check_tools.py"
  TOOLS=$?
  [[ $STATUS -eq 0 ]] && STATUS=$TOOLS
fi
set -e

echo "--- backend log tail ---"
tail -n 20 "$BACKEND_LOG"
echo "--- frontend log tail ---"
tail -n 20 "$FRONTEND_LOG"

exit "$STATUS"
