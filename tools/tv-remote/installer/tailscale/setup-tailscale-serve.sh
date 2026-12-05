#!/usr/bin/env bash
# 把本机 8090 的 TV gateway 通过 Tailscale Serve 暴露成 HTTPS。
# 用法：./setup-tailscale-serve.sh [端口]
set -euo pipefail

PORT="${1:-8090}"
TAILSCALE="${TAILSCALE:-tailscale}"
DRY_RUN="${DRY_RUN:-0}"

if ! command -v "$TAILSCALE" >/dev/null 2>&1; then
  echo "[ERROR] 找不到 tailscale，请先安装并登录。" >&2
  exit 1
fi

echo "Tailscale: $TAILSCALE"
echo "Gateway 端口: $PORT"

if [ "$DRY_RUN" = "1" ]; then
  echo "  [dry-run] tailscale status --json"
  echo "  [dry-run] tailscale serve --bg --https=443 $PORT"
  echo "  [dry-run] 预期地址：https://<machine>.<tailnet>.ts.net/"
  exit 0
fi

"$TAILSCALE" status >/dev/null
DNS="$("$TAILSCALE" status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')"
echo "设备名: $DNS"

echo "配置 Tailscale Serve..."
if [ "$(id -u)" -eq 0 ]; then
  "$TAILSCALE" serve --bg --https=443 "$PORT"
else
  sudo "$TAILSCALE" serve --bg --https=443 "$PORT"
fi

echo ""
"$TAILSCALE" serve status

echo ""
echo "HTTPS 地址：https://${DNS}/"
echo "只允许 tailnet 内设备访问；不要换成 funnel。"
