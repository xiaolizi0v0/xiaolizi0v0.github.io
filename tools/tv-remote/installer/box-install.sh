#!/usr/bin/env bash
# 给腾讯极光盒子 3C 安装 TVRemoteIME（Linux/macOS 版）
# 用法：./box-install.sh 192.168.1.60
set -euo pipefail

BOX_IP="${1:-}"
ADB="${ADB:-adb}"
HERE="$(cd "$(dirname "$0")" && pwd)"

for candidate in "$HERE/apk" "$HERE/../apk"; do
  if [ -d "$candidate" ]; then APK_DIR="$candidate"; break; fi
done
if [ -z "${APK_DIR:-}" ]; then
  echo "[ERROR] 找不到 apk 目录" >&2
  exit 1
fi

if ! command -v "$ADB" >/dev/null 2>&1; then
  echo "[ERROR] 找不到 adb，请安装 Android platform-tools" >&2
  exit 1
fi

if [ -n "$BOX_IP" ]; then
  case "$BOX_IP" in
    *:*) ENDPOINT="$BOX_IP" ;;
    *) ENDPOINT="$BOX_IP:5555" ;;
  esac
  echo "== 连接盒子 $ENDPOINT"
  "$ADB" connect "$ENDPOINT" || true
  sleep 1
fi

echo "== 查找 ADB 设备"
DEVICE_LINE="$("$ADB" devices | awk 'NR>1 && $2=="device" {print $1; exit}')"
if [ -z "$DEVICE_LINE" ]; then
  echo "[ERROR] 没有找到已授权的 ADB 设备。请开启盒子的 USB/网络调试，并在盒子上点允许。" >&2
  exit 1
fi
echo "设备: $DEVICE_LINE"

SDK="$("$ADB" -s "$DEVICE_LINE" shell getprop ro.build.version.sdk | tr -d '\r' | tr -d ' ')"
RELEASE="$("$ADB" -s "$DEVICE_LINE" shell getprop ro.build.version.release | tr -d '\r')"
if [ -z "$SDK" ]; then
  echo "[ERROR] 读不到 Android SDK 版本" >&2
  exit 1
fi
echo "Android SDK: $SDK (release $RELEASE)"

if [ "$SDK" -lt 21 ]; then
  APK="$APK_DIR/TVRemoteIME-1.4.1-Android4.4.apk"
  echo "选择：TVRemoteIME 1.4.1（Android 4.4）"
else
  APK="$APK_DIR/TVRemoteIME-2.5.0-Android5+.apk"
  echo "选择：TVRemoteIME 2.5.0（Android 5+）"
fi

if [ ! -f "$APK" ]; then
  echo "[ERROR] 缺少安装包：$APK" >&2
  exit 1
fi

echo "== 安装 APK"
"$ADB" -s "$DEVICE_LINE" install -r "$APK"

echo "== 设置默认输入法"
IME="com.android.tvremoteime/com.android.tvremoteime.IMEService"
"$ADB" -s "$DEVICE_LINE" shell ime enable "$IME" || true
"$ADB" -s "$DEVICE_LINE" shell ime set "$IME" || \
  "$ADB" -s "$DEVICE_LINE" shell settings put secure default_input_method "$IME" || true

echo "== 打开小盒精灵并保持唤醒"
"$ADB" -s "$DEVICE_LINE" shell am start -n com.android.tvremoteime/com.android.tvremoteime.MainActivity || true
"$ADB" -s "$DEVICE_LINE" shell appops set com.android.tvremoteime SYSTEM_ALERT_WINDOW allow || true
"$ADB" -s "$DEVICE_LINE" shell svc power stayon true || true
"$ADB" -s "$DEVICE_LINE" shell settings put system screen_off_timeout 2147483647 || true

BOX_ADDR="$BOX_IP"
if [ -z "$BOX_ADDR" ]; then
  BOX_ADDR="$("$ADB" -s "$DEVICE_LINE" shell ip route | sed -n 's/.*src \([0-9.]*\).*/\1/p' | head -1)"
fi
[ -n "$BOX_ADDR" ] || BOX_ADDR="<盒子IP>"

cat <<EOF

完成。
控制服务：http://${BOX_ADDR}:9978/
下一步：在常开电脑/树莓派上启动 ADB 画面桥（8088）和 tv_gateway.py（8090），
再运行 setup-tailscale-serve 生成 HTTPS 地址。
EOF
