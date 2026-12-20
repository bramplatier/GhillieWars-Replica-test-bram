#!/usr/bin/env bash
# Ghillie Wars â€” 5-Player Online Server + Native Linux Omarchy Client
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
echo "[Ghillie Wars] Starting 5-Player Authoritative Server on ws://localhost:3001/ws ..."
(cd "$SCRIPT_DIR" && node server/multiplayerServer.mjs) &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

sleep 1.5
"$SCRIPT_DIR/play-linux-omarchy.sh" "$@"
