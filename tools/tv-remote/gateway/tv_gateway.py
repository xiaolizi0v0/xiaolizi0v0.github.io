#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TV Remote Gateway
=================
把“控制页 + 极光盒子控制 + ADB 画面”收拢到同一个 HTTP 服务里，
再由 Tailscale Serve 在前面加 HTTPS：

    https://<主机名>.<tailnet>.ts.net/
        /                 控制页 index.html
        /api/tv/*         -> TVRemoteIME  http://127.0.0.1:9978/*
        /api/screen/*     -> ADB 画面桥   http://127.0.0.1:8088/*
        /api/ir/*         -> 可选红外网关

这样做的好处：
  1. 页面和接口同源，GitHub Pages / 本机 HTTPS 都不会触发混合内容拦截；
  2. 只需要一个 Tailscale 地址，不用给 9978、8088 各开一个域名；
  3. 盒子仍然只跑 TVRemoteIME，Tailscale 跑在常开电脑/树莓派上
     （极光盒子 3C 是 Android 4.4，官方 Tailscale 要求 Android 8+，装不了）。

只依赖 Python 3.8+ 标准库，不需要 Flask / Pillow。
"""

import argparse
import http.client
import json
import mimetypes
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

VERSION = "1.0.0"
GATEWAY_ID = "tv-remote-gateway"

HOP_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
}

CFG = None


class Backend:
    def __init__(self, url, name):
        if not url:
            self.name = name
            self.enabled = False
            return

        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise ValueError("%s 地址必须以 http:// 或 https:// 开头：%s" % (name, url))

        self.name = name
        self.enabled = True
        self.scheme = parts.scheme
        self.host = parts.hostname
        self.port = parts.port or (443 if parts.scheme == "https" else 80)
        self.netloc = parts.netloc
        self.prefix = parts.path.rstrip("/")

    def connection(self):
        if self.scheme == "https":
            return http.client.HTTPSConnection(self.host, self.port, timeout=30)
        return http.client.HTTPConnection(self.host, self.port, timeout=30)


def log(message):
    print("[gateway %s] %s" % (time.strftime("%H:%M:%S"), message), flush=True)


def json_body(value):
    return json.dumps(value, ensure_ascii=False).encode("utf-8")


def default_web_root():
    here = os.path.dirname(os.path.abspath(__file__))
    candidates = (
        os.path.join(here, "..", "web"),
        os.path.join(here, "..", ".."),
        here,
    )
    for candidate in candidates:
        if os.path.isfile(os.path.join(candidate, "index.html")):
            return os.path.realpath(candidate)
    return os.path.realpath(os.path.join(here, "..", "web"))


def split_mount(path, mount):
    """把 /api/tv/key 拆成 /key；不匹配返回 None。"""
    if path == mount:
        return "/"
    if path.startswith(mount + "/"):
        return path[len(mount):]
    return None


class Handler(BaseHTTPRequestHandler):
    server_version = "TVRemoteGateway/" + VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        # 正常请求不刷屏，只记录 4xx/5xx。
        if args and str(args[1]).startswith(("4", "5")):
            log("%s - %s" % (self.address_string(), fmt % args))

    # ---------- 基础响应 ----------

    def cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")
        self.send_header(
            "Access-Control-Expose-Headers",
            "Content-Length, Content-Range, Accept-Ranges",
        )

    def common_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        self.cors_headers()

    def send_text(self, status, text, content_type="text/plain; charset=utf-8"):
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.common_headers()
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
        self.close_connection = True

    def send_json(self, status, value):
        self.send_text(status, json.dumps(value, ensure_ascii=False), "application/json; charset=utf-8")

    # ---------- 静态页面 ----------

    def serve_static(self, path):
        root = CFG.web_root
        rel = unquote(path).lstrip("/") or "index.html"
        if rel.endswith("/"):
            rel += "index.html"

        full = os.path.realpath(os.path.join(root, rel))
        root_real = os.path.realpath(root)
        if full != root_real and not full.startswith(root_real + os.sep):
            self.send_text(403, "forbidden")
            return
        if os.path.isdir(full):
            full = os.path.join(full, "index.html")
        if not os.path.isfile(full):
            if rel == "favicon.ico":
                self.send_response(204)
                self.send_header("Content-Length", "0")
                self.common_headers()
                self.end_headers()
                return
            self.send_text(404, "not found: " + rel)
            return

        try:
            with open(full, "rb") as handle:
                body = handle.read()
        except OSError as exc:
            self.send_text(500, "read failed: %s" % exc)
            return

        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.common_headers()
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
        self.close_connection = True

    # ---------- 反向代理 ----------

    def read_request_body(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return None
        return self.rfile.read(length)

    def proxy(self, backend, suffix):
        if backend is None or not backend.enabled:
            self.send_text(503, "%s 未配置" % (backend.name if backend else "backend"))
            return

        parts = urlsplit(self.path)
        if not suffix.startswith("/"):
            suffix = "/" + suffix
        target = backend.prefix + suffix
        if parts.query:
            target += "?" + parts.query

        body = self.read_request_body()
        headers = {}
        for key, value in self.headers.items():
            lower = key.lower()
            if lower in HOP_HEADERS or lower == "host" or lower.startswith("access-control-"):
                continue
            headers[key] = value
        headers["Host"] = backend.netloc
        headers["Connection"] = "close"

        conn = None
        started = False
        try:
            conn = backend.connection()
            conn.request(self.command, target, body=body, headers=headers)
            response = conn.getresponse()

            self.send_response(response.status)
            for key, value in response.getheaders():
                lower = key.lower()
                if lower in HOP_HEADERS:
                    continue
                if lower in ("content-length", "content-type", "connection", "server", "date", "cache-control"):
                    continue
                if lower.startswith("access-control-"):
                    continue
                self.send_header(key, value)

            content_type = response.getheader("Content-Type") or "application/octet-stream"
            content_length = response.getheader("Content-Length")
            self.send_header("Content-Type", content_type)
            if content_length is not None:
                self.send_header("Content-Length", content_length)
            self.common_headers()
            self.send_header("Connection", "close")
            self.end_headers()
            started = True
            self.close_connection = True

            if self.command == "HEAD":
                return

            if content_length is not None:
                remaining = int(content_length)
                while remaining > 0:
                    chunk = response.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
            else:
                while True:
                    chunk = response.read(8192)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            # 浏览器断开连接（尤其 MJPEG 很常见），不当成服务错误。
            pass
        except Exception as exc:
            log("代理 %s 失败：%s" % (backend.name, exc))
            if not started:
                try:
                    self.send_text(502, "代理失败：%s" % exc)
                except Exception:
                    pass
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

    # ---------- 路由 ----------

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.common_headers()
        self.end_headers()

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)

        if path in ("/api/healthz", "/healthz"):
            self.send_json(
                200,
                {
                    "gateway": GATEWAY_ID,
                    "version": VERSION,
                    "control": bool(CFG.control and CFG.control.enabled),
                    "screen": bool(CFG.screen and CFG.screen.enabled),
                    "ir": bool(CFG.ir and CFG.ir.enabled),
                },
            )
            return

        suffix = split_mount(path, "/api/tv")
        if suffix is not None:
            self.proxy(CFG.control, suffix)
            return

        suffix = split_mount(path, "/api/screen")
        if suffix is not None:
            self.proxy(CFG.screen, suffix)
            return

        suffix = split_mount(path, "/api/ir")
        if suffix is not None:
            self.proxy(CFG.ir, suffix)
            return

        # 兼容旧配置：页面如果直接请求 /stream.jpeg、/health，也能工作。
        if path in ("/stream.jpeg", "/stream.jpg", "/stream.mjpeg", "/health", "/version"):
            self.proxy(CFG.screen, path)
            return

        self.serve_static(path)

    def do_POST(self):
        path = unquote(urlsplit(self.path).path)

        suffix = split_mount(path, "/api/tv")
        if suffix is not None:
            self.proxy(CFG.control, suffix)
            return

        suffix = split_mount(path, "/api/screen")
        if suffix is not None:
            self.proxy(CFG.screen, suffix)
            return

        suffix = split_mount(path, "/api/ir")
        if suffix is not None:
            self.proxy(CFG.ir, suffix)
            return

        self.send_text(404, "not found")


def parse_args():
    parser = argparse.ArgumentParser(description="TV remote HTTPS gateway for Tailscale Serve")
    parser.add_argument("--bind", default="127.0.0.1", help="监听地址，默认 127.0.0.1（只给 Tailscale Serve 用）")
    parser.add_argument("--port", type=int, default=8090, help="HTTP 端口，默认 8090")
    parser.add_argument("--control", default="http://127.0.0.1:9978", help="TVRemoteIME 控制服务")
    parser.add_argument("--screen", default="http://127.0.0.1:8088", help="ADB 画面桥")
    parser.add_argument("--ir", default="", help="可选红外网关，例如 http://192.168.1.50:8080")
    parser.add_argument("--web", default="", help="控制页目录，默认自动查找 web/ 或仓库 tools/tv-remote/")
    return parser.parse_args()


def main():
    global CFG
    args = parse_args()
    if not (1 <= args.port <= 65535):
        raise SystemExit("端口不合法：%s" % args.port)

    try:
        control = Backend(args.control, "控制服务")
        screen = Backend(args.screen, "画面服务")
        ir = Backend(args.ir, "红外网关") if args.ir else Backend("", "红外网关")
    except ValueError as exc:
        raise SystemExit(str(exc))

    web_root = os.path.realpath(args.web) if args.web else default_web_root()
    if not os.path.isfile(os.path.join(web_root, "index.html")):
        log("警告：%s 下没有 index.html，页面会 404" % web_root)

    CFG = argparse.Namespace(
        control=control,
        screen=screen,
        ir=ir,
        web_root=web_root,
    )

    server = ThreadingHTTPServer((args.bind, args.port), Handler)
    server.daemon_threads = True
    server.allow_reuse_address = True

    log("控制服务：%s" % (args.control if control.enabled else "未配置"))
    log("画面服务：%s" % (args.screen if screen.enabled else "未配置"))
    log("页面目录：%s" % web_root)
    log("本机监听：http://%s:%s/" % (args.bind, args.port))
    log("Tailscale：tailscale serve --bg %s" % args.port)
    log("按 Ctrl+C 停止")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log("收到 Ctrl+C，退出")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
