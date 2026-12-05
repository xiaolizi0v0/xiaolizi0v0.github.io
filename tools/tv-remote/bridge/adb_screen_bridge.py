#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ADB Screen Bridge
=================
给 Android 4.4 老电视盒子用的“外挂”画面/按键服务。

为什么需要它：
  Android 4.4 没有 MediaProjection 录屏 API，ScreenStream 这类纯 App 方案装不上/跑不了。
  这个脚本跑在一直开着的电脑、树莓派或 NAS 上，通过 ADB 抓取盒子画面，
  再用 HTTP 提供给 tv-remote/index.html 显示；同时也能转发按键。

依赖：
  - Python 3.8+
  - platform-tools 里的 adb（能 adb connect 盒子）
  - Pillow（强烈建议：pip install pillow；没有它只能发 PNG 快照，流畅模式不可用）

典型用法：
  python adb_screen_bridge.py --serial 192.168.1.60:5555 --port 8088 --fps 1 --width 960 --quality 55

接口（和 tv-remote 页面兼容）：
  GET  /health         状态 JSON
  GET  /stream.jpeg    单张快照（省电模式）
  GET  /stream.mjpeg   连续画面（流畅模式，需要 Pillow）
  POST /key            code=KEYCODE_DPAD_UP
  POST /keydown        长按重复时用（每次发一次 keyevent）
  POST /keyup          兼容接口，实际忽略
  POST /text           text=中文（需盒子装 ADBKeyboard；否则只支持英文/数字）
  POST /run            packageName=com.ktcp.video
  GET  /version        adb-bridge
"""

import argparse
import base64
import html
import io
import json
import os
import shlex
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

try:
    from PIL import Image
except ImportError:
    Image = None


KEYCODES = {
    "KEYCODE_DPAD_UP": 19,
    "KEYCODE_DPAD_DOWN": 20,
    "KEYCODE_DPAD_LEFT": 21,
    "KEYCODE_DPAD_RIGHT": 22,
    "KEYCODE_DPAD_CENTER": 23,
    "KEYCODE_ENTER": 66,
    "KEYCODE_BACK": 4,
    "KEYCODE_HOME": 3,
    "KEYCODE_MENU": 82,
    "KEYCODE_VOLUME_UP": 24,
    "KEYCODE_VOLUME_DOWN": 25,
    "KEYCODE_VOLUME_MUTE": 164,
    "KEYCODE_POWER": 26,
    "KEYCODE_MEDIA_REWIND": 89,
    "KEYCODE_MEDIA_PLAY_PAUSE": 85,
    "KEYCODE_MEDIA_FAST_FORWARD": 90,
    "KEYCODE_DEL": 67,
    "KEYCODE_0": 7,
    "KEYCODE_1": 8,
    "KEYCODE_2": 9,
    "KEYCODE_3": 10,
    "KEYCODE_4": 11,
    "KEYCODE_5": 12,
    "KEYCODE_6": 13,
    "KEYCODE_7": 14,
    "KEYCODE_8": 15,
    "KEYCODE_9": 16,
    "KEYCODE_CHANNEL_UP": 166,
    "KEYCODE_CHANNEL_DOWN": 167,
    "KEYCODE_SETTINGS": 176,
}

BOUNDARY = "frame"
STOP = threading.Event()
ARGS = None
ADB_KEYBOARD = None


class State:
    def __init__(self):
        self.lock = threading.RLock()
        self.condition = threading.Condition(self.lock)
        self.capture_lock = threading.Lock()
        self.latest = b""
        self.latest_type = "image/jpeg"
        self.seq = 0
        self.last_frame_at = 0.0
        self.last_client = time.time()
        self.viewers = 0
        self.last_error = ""


STATE = State()


def log(message):
    print("[%s] %s" % (time.strftime("%H:%M:%S"), message), flush=True)


def adb_base():
    cmd = [ARGS.adb]
    if ARGS.serial:
        cmd.extend(["-s", ARGS.serial])
    return cmd


def run_adb(args, timeout=12, binary=False):
    """执行 adb，返回 bytes（binary=True）或 str；失败返回 None。"""
    cmd = adb_base() + list(args)
    # Windows 下 .bat/.cmd 需要 cmd /c；正常的 adb.exe 不走这里。
    if os.name == "nt" and cmd[0].lower().endswith((".bat", ".cmd")):
        cmd = ["cmd", "/c"] + cmd
    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
            check=False,
        )
    except Exception as exc:
        with STATE.lock:
            STATE.last_error = str(exc)
        return None

    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", "replace").strip()
        with STATE.lock:
            STATE.last_error = err or ("adb exit %s" % proc.returncode)
        return None

    if binary:
        return proc.stdout
    return proc.stdout.decode("utf-8", "replace")


def ensure_device():
    """确认 adb 设备在线；断线时尝试 adb connect。"""
    if ARGS.serial:
        out = run_adb(["get-state"], timeout=6)
        if out and out.strip() == "device":
            return True
        if ":" in ARGS.serial:
            run_adb(["connect", ARGS.serial], timeout=6)
            time.sleep(0.6)
            out = run_adb(["get-state"], timeout=6)
            if out and out.strip() == "device":
                return True
        return False

    out = run_adb(["devices"], timeout=6)
    if not out:
        return False
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[1] == "device":
            ARGS.serial = parts[0]
            log("自动选择设备: %s" % ARGS.serial)
            return True
    return False


def capture_png():
    """adb exec-out screencap -p，返回 PNG bytes。"""
    png = run_adb(["exec-out", "screencap", "-p"], timeout=20, binary=True)
    if not png:
        return None
    if not png.startswith(b"\x89PNG\r\n\x1a\n"):
        with STATE.lock:
            STATE.last_error = "screencap 返回的不是 PNG（可能是旧 adb 或权限问题）"
        return None
    return png


def encode_frame(png):
    """PNG -> JPEG；没有 Pillow 时原样返回 PNG。"""
    if Image is None:
        return png, "image/png"

    try:
        image = Image.open(io.BytesIO(png)).convert("RGB")
        if ARGS.width and image.width > ARGS.width:
            height = max(1, round(image.height * ARGS.width / image.width))
            resample = getattr(Image, "Resampling", Image).BILINEAR
            image = image.resize((ARGS.width, height), resample)
        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=max(20, min(90, ARGS.quality)), optimize=False)
        return buffer.getvalue(), "image/jpeg"
    except Exception as exc:
        with STATE.lock:
            STATE.last_error = "转码失败: %s" % exc
        return png, "image/png"


def capture_once():
    """抓一帧并更新缓存。"""
    if not STATE.capture_lock.acquire(blocking=False):
        return False
    try:
        if not ensure_device():
            return False
        png = capture_png()
        if not png:
            return False
        frame, frame_type = encode_frame(png)
        with STATE.condition:
            STATE.latest = frame
            STATE.latest_type = frame_type
            STATE.seq += 1
            STATE.last_frame_at = time.time()
            STATE.last_error = ""
            STATE.condition.notify_all()
        return True
    finally:
        STATE.capture_lock.release()


def get_frame():
    """拿最新帧；没有就同步抓一帧。"""
    with STATE.lock:
        if STATE.latest:
            return STATE.latest, STATE.latest_type
    if capture_once():
        with STATE.lock:
            return STATE.latest, STATE.latest_type
    return None, None


def touch_client():
    with STATE.lock:
        STATE.last_client = time.time()


def capture_loop():
    while not STOP.is_set():
        with STATE.lock:
            idle = STATE.viewers == 0 and (time.time() - STATE.last_client) > ARGS.idle_timeout
        if ARGS.idle_timeout > 0 and idle:
            time.sleep(1)
            continue

        started = time.time()
        ok = capture_once()
        if not ok:
            if ARGS.serial and ":" in ARGS.serial:
                run_adb(["connect", ARGS.serial], timeout=5)
            time.sleep(2)
            continue

        elapsed = time.time() - started
        time.sleep(max(0.2, (1.0 / max(0.2, ARGS.fps)) - elapsed))


def keycode_of(code):
    code = str(code or "").strip()
    if code in KEYCODES:
        return KEYCODES[code]
    if code.isdigit():
        return int(code)
    return None


def send_key(code):
    keycode = keycode_of(code)
    if keycode is None:
        return False
    return run_adb(["shell", "input", "keyevent", str(keycode)], timeout=10) is not None


def has_adb_keyboard():
    global ADB_KEYBOARD
    if ADB_KEYBOARD is None:
        out = run_adb(["shell", "pm", "list", "packages", "com.android.adbkeyboard"], timeout=8)
        ADB_KEYBOARD = bool(out and "package:com.android.adbkeyboard" in out)
        log("ADBKeyboard: %s" % ("已安装" if ADB_KEYBOARD else "未安装（中文输入会退回 input text，可能失败）"))
    return ADB_KEYBOARD


def send_text(text):
    text = str(text or "")
    if not text:
        return True

    if has_adb_keyboard():
        encoded = base64.b64encode(text.encode("utf-8")).decode("ascii")
        out = run_adb(
            ["shell", "am", "broadcast", "-a", "ADB_INPUT_B64", "--es", "msg", encoded],
            timeout=10,
        )
        if out and "Broadcast completed" in out:
            return True

    # 没有 ADBKeyboard：只能发 ASCII；空格用 %s 代替。
    if any(ord(ch) > 127 for ch in text):
        log("警告：未安装 ADBKeyboard，中文 text 无法通过 input text 发送")
    remote = "input text " + shlex.quote(text.replace(" ", "%s"))
    return run_adb(["shell", remote], timeout=10) is not None


def run_app(package):
    package = str(package or "").strip()
    if not package:
        return False
    return run_adb(
        ["shell", "monkey", "-p", package, "-c", "android.intent.category.LAUNCHER", "1"],
        timeout=12,
    ) is not None


def health():
    with STATE.lock:
        age = (time.time() - STATE.last_frame_at) if STATE.last_frame_at else None
        return {
            "ok": bool(STATE.latest),
            "device": ARGS.serial or "auto",
            "fps": ARGS.fps,
            "width": ARGS.width,
            "quality": ARGS.quality,
            "viewers": STATE.viewers,
            "last_frame_age": round(age, 2) if age is not None else None,
            "last_error": STATE.last_error,
            "control": not ARGS.no_control,
            "pillow": Image is not None,
        }


class Handler(BaseHTTPRequestHandler):
    server_version = "ADBScreenBridge/1.0"
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):
        # 快照请求太频繁，不打印；只打印错误。
        if args and str(args[1]).startswith(("4", "5")):
            log("%s - %s" % (self.address_string(), fmt % args))

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def send_body(self, status, content_type, body, extra=None):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.cors()
        if extra:
            for key, value in extra.items():
                self.send_header(key, value)
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/health":
            self.send_body(200, "application/json; charset=utf-8", json.dumps(health(), ensure_ascii=False))
            return

        if path in ("/stream.jpeg", "/stream.jpg"):
            touch_client()
            frame, frame_type = get_frame()
            if not frame:
                self.send_body(503, "text/plain; charset=utf-8", "没有画面：检查 adb 连接和盒子是否开机")
                return
            self.send_body(200, frame_type, frame)
            return

        if path == "/stream.mjpeg":
            self.stream_mjpeg()
            return

        if path == "/version":
            self.send_body(200, "text/plain; charset=utf-8", "adb-bridge")
            return

        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return

        if path == "/":
            info = health()
            rows = "".join(
                "<tr><th>%s</th><td>%s</td></tr>" % (html.escape(str(k)), html.escape(str(v)))
                for k, v in info.items()
            )
            page = """<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ADB 画面桥</title>
<style>
body{font-family:system-ui,sans-serif;background:#0b1020;color:#eef4ff;margin:0;padding:24px}
main{max-width:720px;margin:0 auto}h1{font-size:22px}table{width:100%;border-collapse:collapse;margin:16px 0}
th,td{text-align:left;padding:8px;border-bottom:1px solid #26324a;font-size:14px}th{color:#93a0b8;width:38%%}
a{color:#82a7ff}img{width:100%%;border-radius:12px;background:#000;margin-top:12px}
code{background:#1b2740;padding:2px 6px;border-radius:5px}
</style>
<main><h1>ADB 画面桥</h1>
<p>电视画面：<a href="/stream.jpeg">/stream.jpeg</a> · <a href="/stream.mjpeg">/stream.mjpeg</a></p>
<table>%s</table>
<img src="/stream.jpeg?t=%s" alt="电视画面">
<p style="color:#93a0b8;font-size:12px">把这个地址填到 tv-remote 的“画面服务”：<code>http://电脑IP:%s</code></p>
</main>""" % (rows, int(time.time()), ARGS.port)
            self.send_body(200, "text/html; charset=utf-8", page)
            return

        self.send_body(404, "text/plain; charset=utf-8", "not found")

    def stream_mjpeg(self):
        if Image is None:
            self.send_body(503, "text/plain; charset=utf-8", "流畅模式需要 Pillow：pip install pillow")
            return

        touch_client()
        with STATE.lock:
            STATE.viewers += 1
            last_seq = 0
        try:
            self.send_response(200)
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=%s" % BOUNDARY)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Pragma", "no-cache")
            self.cors()
            self.end_headers()

            while not STOP.is_set():
                with STATE.condition:
                    STATE.condition.wait(timeout=5)
                    frame = STATE.latest
                    frame_type = STATE.latest_type
                    seq = STATE.seq
                if not frame or seq == last_seq:
                    continue
                last_seq = seq
                touch_client()
                header = (
                    "--%s\r\nContent-Type: %s\r\nContent-Length: %s\r\n\r\n"
                    % (BOUNDARY, frame_type, len(frame))
                ).encode("ascii")
                self.wfile.write(header)
                self.wfile.write(frame)
                self.wfile.write(b"\r\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            with STATE.lock:
                STATE.viewers = max(0, STATE.viewers - 1)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        body = self.rfile.read(length).decode("utf-8", "replace") if length else ""
        params = parse_qs(body, keep_blank_values=True)

        def param(name):
            values = params.get(name)
            return values[0] if values else ""

        if ARGS.no_control and path in ("/key", "/keydown", "/keyup", "/text", "/run"):
            self.send_body(403, "text/plain; charset=utf-8", "control disabled")
            return

        if path in ("/key", "/keydown"):
            ok = send_key(param("code"))
            self.send_body(200 if ok else 400, "text/plain; charset=utf-8", "ok" if ok else "bad keycode")
            return

        if path == "/keyup":
            self.send_body(200, "text/plain; charset=utf-8", "ok")
            return

        if path == "/text":
            ok = send_text(param("text"))
            self.send_body(200 if ok else 500, "text/plain; charset=utf-8", "ok" if ok else "text failed")
            return

        if path == "/run":
            ok = run_app(param("packageName"))
            self.send_body(200 if ok else 500, "text/plain; charset=utf-8", "ok" if ok else "run failed")
            return

        self.send_body(404, "text/plain; charset=utf-8", "not found")


def parse_args():
    parser = argparse.ArgumentParser(description="ADB screen/control bridge for Android TV boxes")
    parser.add_argument("--adb", default=os.environ.get("ADB", "adb"), help="adb 可执行文件路径")
    parser.add_argument("--serial", default=os.environ.get("BOX_ADB", ""), help="盒子 ADB 地址，如 192.168.1.60:5555")
    parser.add_argument("--host", default="0.0.0.0", help="HTTP 监听地址")
    parser.add_argument("--port", type=int, default=8088, help="HTTP 端口，默认 8088")
    parser.add_argument("--fps", type=float, default=1.0, help="抓帧频率，默认 1；老盒子建议 0.5-1")
    parser.add_argument("--width", type=int, default=960, help="画面宽度，默认 960；0 表示不缩放")
    parser.add_argument("--quality", type=int, default=55, help="JPEG 质量 20-90，默认 55")
    parser.add_argument("--idle-timeout", type=int, default=60, help="无人观看多少秒后暂停抓帧，0 表示不暂停")
    parser.add_argument("--no-control", action="store_true", help="只提供画面，不转发按键")
    return parser.parse_args()


def main():
    global ARGS
    ARGS = parse_args()
    ARGS.quality = max(20, min(90, ARGS.quality))
    ARGS.fps = max(0.2, min(5.0, ARGS.fps))

    log("ADB: %s" % ARGS.adb)
    log("设备: %s" % (ARGS.serial or "自动选择第一台"))
    log("Pillow: %s" % ("已安装" if Image is not None else "未安装，只能发 PNG 快照"))
    if ensure_device():
        log("ADB 设备在线")
    else:
        log("暂时没找到 ADB 设备，会每 2 秒重试；请先 adb connect 盒子")

    thread = threading.Thread(target=capture_loop, name="capture", daemon=True)
    thread.start()

    server = ThreadingHTTPServer((ARGS.host, ARGS.port), Handler)
    server.daemon_threads = True
    log("HTTP 已启动: http://%s:%s/" % (ARGS.host, ARGS.port))
    log("画面地址: http://电脑IP:%s/stream.mjpeg（省电模式自动用 /stream.jpeg）" % ARGS.port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log("收到 Ctrl+C，退出")
    finally:
        STOP.set()
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()

