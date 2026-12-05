@echo off
setlocal
cd /d "%~dp0"
set "PORT=%~1"
if "%PORT%"=="" set "PORT=8090"

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (
  where py >nul 2>nul && set "PY=py -3"
)
if not defined PY (
  echo [ERROR] Python 3 not found. Install Python 3.8+ and enable Add to PATH.
  pause
  exit /b 1
)

echo [gateway] starting http://127.0.0.1:%PORT%/
%PY% tv_gateway.py --port %PORT% %2 %3 %4 %5 %6 %7 %8 %9
pause
