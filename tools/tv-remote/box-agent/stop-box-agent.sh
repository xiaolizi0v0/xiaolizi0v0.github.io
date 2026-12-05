#!/system/bin/sh
DIR=/data/local/tmp/tv-remote
if [ -f "$DIR/tv-box-agent.pid" ]; then
    PID=$(cat "$DIR/tv-box-agent.pid" 2>/dev/null)
    if [ -n "$PID" ]; then
        kill "$PID" 2>/dev/null
        echo "stopped pid=$PID"
    fi
    rm -f "$DIR/tv-box-agent.pid"
else
    pkill -f "$DIR/tv-box-agent" 2>/dev/null
    echo "stopped (pkill)"
fi
