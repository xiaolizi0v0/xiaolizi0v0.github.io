@echo off
setlocal
chcp 65001 >nul

REM ===== EDIT THESE TWO LINES =====
set "BOX_IP=192.168.1.60"
set "ADB=adb"
REM =================================

set "PORT=8088"
set "HERE=%~dp0"

echo [1/3] Connecting to box %BOX_IP%:5555 ...
"%ADB%" connect %BOX_IP%:5555
if errorlevel 1 (
  echo.
  echo adb connect failed. Check:
  echo   - box is on and connected to the same router
  echo   - ADB debugging is enabled on the box
  echo   - adb is in PATH, or edit ADB= above to the full adb.exe path
  pause
  exit /b 1
)

echo [2/3] Checking Python and Pillow ...
python -c "import PIL" >nul 2>nul
if errorlevel 1 (
  echo Pillow is missing. Run: python -m pip install pillow
  echo The bridge can still run, but only PNG snapshots will work.
)

echo [3/3] Starting bridge on port %PORT% ...
echo Open http://THIS-PC-IP:%PORT%/ on the PC to test.
echo Press Ctrl+C to stop.
python "%HERE%adb_screen_bridge.py" --adb "%ADB%" --serial %BOX_IP%:5555 --port %PORT% --fps 1 --width 960 --quality 55 --idle-timeout 60

pause
