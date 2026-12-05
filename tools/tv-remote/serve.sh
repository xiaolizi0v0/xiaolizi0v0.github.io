#!/usr/bin/env bash
# Serve the repo root so the control page is available over local HTTP.
set -u
cd "$(dirname "$0")/../.."
echo "Open: http://THIS-PC-IP:8000/tools/tv-remote/"
exec python3 -m http.server 8000
