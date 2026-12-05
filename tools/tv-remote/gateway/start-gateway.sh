#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PORT="${1:-8090}"
shift || true
exec python3 tv_gateway.py --port "$PORT" "$@"
