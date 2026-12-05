#!/system/bin/sh
# 在 6SE 盒子上启动 tv-box-agent（Tailscale tsnet + HTTPS + 控制页 + 反向代理）
# 不需要 root；用 adb shell 或 install-box-agent 脚本调用。

DIR=/data/local/tmp/tv-remote
cd "$DIR" || exit 1

# 读取认证 key / 主机名（可选）
if [ -f "$DIR/box-agent.env" ]; then
    . "$DIR/box-agent.env"
fi
BOX_HOST="${BOX_HOST:-aurora-6se}"
# Android 没有常规 /etc/resolv.conf；强制走 bionic/netd 的 cgo 解析器。
export GODEBUG="netdns=cgo${GODEBUG:+,$GODEBUG}"

# 停掉旧进程
if [ -f "$DIR/tv-box-agent.pid" ]; then
    OLD=$(cat "$DIR/tv-box-agent.pid" 2>/dev/null)
    if [ -n "$OLD" ]; then
        kill "$OLD" 2>/dev/null
        sleep 1
    fi
fi

# 日志超过 1MB 就截断，避免 6SE 的 32GB 存储被慢慢吃掉
if [ -f "$DIR/box-agent.log" ]; then
    SIZE=$(wc -c < "$DIR/box-agent.log" 2>/dev/null | tr -d ' ')
    if [ "${SIZE:-0}" -gt 1048576 ]; then
        mv "$DIR/box-agent.log" "$DIR/box-agent.log.old"
    fi
fi

chmod 755 "$DIR/tv-box-agent"

# nohup 让进程在 adb shell 退出后继续跑
if command -v nohup >/dev/null 2>&1; then
    nohup "$DIR/tv-box-agent" \
        -hostname "$BOX_HOST" \
        -state "$DIR/tsnet" \
        -listen ":443" \
        -tv "http://127.0.0.1:9978" \
        -screen "http://127.0.0.1:8080" \
        >> "$DIR/box-agent.log" 2>&1 &
else
    "$DIR/tv-box-agent" \
        -hostname "$BOX_HOST" \
        -state "$DIR/tsnet" \
        -listen ":443" \
        -tv "http://127.0.0.1:9978" \
        -screen "http://127.0.0.1:8080" \
        >> "$DIR/box-agent.log" 2>&1 &
fi

PID=$!
echo "$PID" > "$DIR/tv-box-agent.pid"
echo "tv-box-agent started: pid=$PID host=$BOX_HOST"
echo "log: $DIR/box-agent.log"
