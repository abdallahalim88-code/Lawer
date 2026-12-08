@echo off
chcp 65001 >nul
setlocal EnableExtensions
title سند سيستم (Sanad System) - لإدارة مكاتب المحاماة والأرشفة الإلكترونية
cd /d "%~dp0"

echo ============================================================================
echo   سند سيستم (Sanad System) - لإدارة مكاتب المحاماة والأرشفة الإلكترونية
echo   تشغيل النظام الإنتاجي محلياً وأونلاين
echo ============================================================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [خطأ] لم يتم العثور على Node.js / npm على هذا الجهاز.
  echo يرجى تثبيت Node.js 24+ ثم إعادة المحاولة.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 (
  echo [1/3] الخادم يعمل بالفعل في الخلفية على المنفذ 3001.
  goto open_browser
)

echo [1/3] جارٍ تشغيل خادم سند سيستم الإنتاجي (npm start) في الخلفية على المنفذ 3001...
start "Sanad System Server (Port 3001)" /MIN cmd /c "npm start"

set /a TRIES=0
:wait_server
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 goto open_browser
set /a TRIES+=1
if %TRIES% GEQ 25 goto open_browser
timeout /t 1 /nobreak >nul
goto wait_server

:open_browser
echo [2/3] جارٍ فتح المتصفح على الرابط المحلي: http://127.0.0.1:3001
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

echo [3/3] نفق Cloudflare Tunnel (cloudflared) غير مثبت حالياً على الجهاز.
echo يمكنك استخدام النظام محلياً عبر: http://127.0.0.1:3001
echo لتشغيل الدخول أونلاين تلقائياً، ثبّت cloudflared ثم أعد تشغيل هذا الملف.
echo.
pause
exit /b 0

:start_tunnel
echo [3/3] تم اكتشاف Cloudflare Tunnel! جارٍ تشغيل النفق وعرض رابط الدخول أونلاين...
echo ابحث أدناه عن الرابط الذي يبدأ بـ https:// (trycloudflare.com) لمشاركته أونلاين.
echo لإيقاف نفق الإنترنت أغلق هذه النافذة أو اضغط Ctrl+C.
echo.
"%CF_CMD%" tunnel --url http://127.0.0.1:3001
pause
exit /b 0

