@echo off
setlocal
cd /d "%~dp0..\.."
echo Open this on any family PC/phone on the same LAN:
echo   http://THIS-PC-IP:8000/tools/tv-remote/
echo Press Ctrl+C to stop.
python -m http.server 8000
pause
