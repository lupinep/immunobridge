#!/usr/bin/env bash
# Run ImmunoBridge on this computer (API + app) with one command.
#
#   ./run-local.sh            development: reloads when you edit code
#   ./run-local.sh present    presentation: fast production build, works offline
#
# Then open http://localhost:3000  (Ctrl+C stops everything)
#
# Ports can be changed:  FRONTEND_PORT=3001 BACKEND_PORT=8001 ./run-local.sh

set -euo pipefail

MODE="${1:-dev}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"
BACKEND_PORT="${BACKEND_PORT:-8000}"

say()  { printf '\033[1;32m▸\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

# ── Node.js 20.9+ (Next.js 16) ──────────────────────────────────────────────
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$HOME/.nvm/nvm.sh" >/dev/null
  nvm use --silent default >/dev/null 2>&1 || true
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js 20.9 or newer is needed (found $(node --version 2>/dev/null || echo none)). Run: nvm install 22"

# ── Python virtual environment ──────────────────────────────────────────────
PYTHON="$ROOT/backend/venv/bin/python"
[ -x "$PYTHON" ] || fail "backend/venv not found. Run: cd backend && python3 -m venv venv && venv/bin/pip install -r requirements.txt"
[ -f "$ROOT/backend/.env" ] || say "No backend/.env: AI translation and voices will be off (copy backend/.env.example)."

# ── Ports must be free ──────────────────────────────────────────────────────
for port in "$BACKEND_PORT" "$FRONTEND_PORT"; do
  if ss -ltn 2>/dev/null | grep -q ":$port "; then
    fail "Port $port is already in use. Stop the other server first (Ctrl+C in its terminal)."
  fi
done

[ -d "$ROOT/frontend/node_modules" ] || { say "Installing app packages (first run)…"; (cd "$ROOT/frontend" && npm install); }

# ── Start the API ───────────────────────────────────────────────────────────
say "Starting the API on port $BACKEND_PORT…"
(cd "$ROOT/backend" && PORT="$BACKEND_PORT" exec "$PYTHON" main.py) &
API_PID=$!
cleanup() { kill "$API_PID" 2>/dev/null || true; wait "$API_PID" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

for _ in $(seq 1 40); do
  curl -s "http://127.0.0.1:$BACKEND_PORT/api/health" >/dev/null 2>&1 && break
  sleep 0.5
done
curl -s "http://127.0.0.1:$BACKEND_PORT/api/health" >/dev/null 2>&1 || fail "The API did not start. See the messages above."

# ── Start the app ───────────────────────────────────────────────────────────
export BACKEND_URL="http://127.0.0.1:$BACKEND_PORT"
cd "$ROOT/frontend"

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
banner() {
  echo
  say "ImmunoBridge is running ($1)"
  echo "    On this computer:  http://localhost:$FRONTEND_PORT"
  [ -n "$LAN_IP" ] && echo "    Same Wi-Fi:        http://$LAN_IP:$FRONTEND_PORT   (microphone needs https, see DEPLOY.md)"
  echo "    Stop:              Ctrl+C"
  echo
}

case "$MODE" in
  present|presentation|prod)
    # Separate build folder, so it never clashes with a development server.
    export NEXT_DIST_DIR=.next-present
    say "Building the presentation version (about a minute)…"
    npx next build >/tmp/immunobridge-build.log 2>&1 || { tail -30 /tmp/immunobridge-build.log; fail "Build failed (log: /tmp/immunobridge-build.log)"; }
    banner "presentation mode"
    npx next start --port "$FRONTEND_PORT"
    ;;
  dev|development)
    banner "development mode"
    npx next dev --port "$FRONTEND_PORT"
    ;;
  *)
    fail "Unknown mode '$MODE'. Use: ./run-local.sh   or   ./run-local.sh present"
    ;;
esac
