@echo off
chcp 65001 >nul
setlocal EnableExtensions
title Sanad Vendor Studio - Owner Dashboard
cd /d "%~dp0"

if exist "%~dp0release\SanadVendor-Owner\SanadVendorStudio.exe" (
  start "" "%~dp0release\SanadVendor-Owner\SanadVendorStudio.exe"
  exit /b 0
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js / npm was not found on this machine.
  echo Please install Node.js 24+ and try again.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3099/api/vendor/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:3099"
  exit /b 0
)

echo Launching Sanad Vendor Studio via Node.js on http://127.0.0.1:3099 ...
start "Sanad Vendor Studio (Port 3099)" /MIN cmd /c "npm run vendor"

set /a TRIES=0
:wait_vendor
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3099/api/vendor/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 goto open_vendor
set /a TRIES+=1
if %TRIES% GEQ 25 goto vendor_failed
timeout /t 1 /nobreak >nul
goto wait_vendor

:open_vendor
start "" "http://127.0.0.1:3099"
exit /b 0

:vendor_failed
echo [ERROR] Sanad Vendor Studio failed to start on port 3099 within 25 seconds.
echo Please check the minimized server window for details.
pause
exit /b 1
