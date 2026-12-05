#!/usr/bin/env bash
# ADB screen bridge for Raspberry Pi / Linux PC.
# Edit BOX_IP, then: chmod +x start-bridge.sh && ./start-bridge.sh
set -u

BOX_IP="${BOX_IP:-192.168.1.60}"
ADB="${ADB:-adb}"
PORT="${PORT:-8088}"
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "[1/3] adb connect ${BOX_IP}:5555"
"$ADB" connect "${BOX_IP}:5555" || {
  echo "adb connect failed. Check box power, network, and ADB debugging."
  exit 1
}

echo "[2/3] checking Pillow"
python3 -c "import PIL" 2>/dev/null || echo "Pillow missing: sudo apt install python3-pil (only PNG snapshots will work)"

echo "[3/3] starting bridge on :${PORT}"
exec python3 "${HERE}/adb_screen_bridge.py" \
  --adb "$ADB" \
  --serial "${BOX_IP}:5555" \
  --port "$PORT" \
  --fps 1 \
  --width 960 \
  --quality 55 \
  --idle-timeout 60
