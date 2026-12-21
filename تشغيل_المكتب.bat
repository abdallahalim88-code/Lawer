@echo off
chcp 65001 >nul
setlocal EnableExtensions
title Sanad System - Law Office Management and E-Archiving
cd /d "%~dp0"

echo ============================================================================
echo   Sanad System - Law Office Management and E-Archiving
echo   Starting Production System (Local and Online)
echo ============================================================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js / npm was not found on this machine.
  echo Please install Node.js 24+ and try again.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 (
  echo [1/3] Server is already running in the background on port 3001.
  goto open_browser
)

echo [1/3] Starting Sanad System production server (npm start) in the background on port 3001...
start "Sanad System Server (Port 3001)" /MIN cmd /c "npm start"

set /a TRIES=0
:wait_server
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 goto open_browser
set /a TRIES+=1
if %TRIES% GEQ 25 goto open_browser
if %TRIES% GEQ 25 goto server_failed
timeout /t 1 /nobreak >nul
goto wait_server

:server_failed
echo.
echo [ERROR] Sanad System server failed to start on port 3001 within 25 seconds.
echo Please check the minimized server window for error details and try again.
echo.
pause
exit /b 1

:open_browser
echo [2/3] Opening browser at local URL: http://127.0.0.1:3001
start "" "http://127.0.0.1:3001"
echo.

set "CF_CMD="
where cloudflared >nul 2>nul
if %errorlevel%==0 (
  set "CF_CMD=cloudflared"
  goto start_tunnel
)
if exist "%ProgramFiles%\cloudflared\cloudflared.exe" (
  set "CF_CMD=%ProgramFiles%\cloudflared\cloudflared.exe"
  goto start_tunnel
)
if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" (
  set "CF_CMD=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
  goto start_tunnel
)
if exist "%~dp0cloudflared.exe" (
  set "CF_CMD=%~dp0cloudflared.exe"
  goto start_tunnel
)
if exist "%~dp0scripts\launcher\cloudflared.exe" (
  set "CF_CMD=%~dp0scripts\launcher\cloudflared.exe"
  goto start_tunnel
)
if exist "%~dp0release\SanadSystem-Client\cloudflared.exe" (
  set "CF_CMD=%~dp0release\SanadSystem-Client\cloudflared.exe"
  goto start_tunnel
)

echo [3/3] Cloudflare Tunnel (cloudflared) is not installed on this machine.
echo You can use the system locally at: http://127.0.0.1:3001
echo To enable automatic online access, install cloudflared and run this file again.
echo.
pause
exit /b 0

:start_tunnel
echo [3/3] Cloudflare Tunnel detected! Starting tunnel and displaying online link...
echo Look below for the URL starting with https:// (trycloudflare.com) to share online.
echo To stop the internet tunnel, close this window or press Ctrl+C.
echo.
"%CF_CMD%" tunnel --url http://127.0.0.1:3001
pause
exit /b 0

