@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

if exist "%~dp0release\SanadVendor-Owner\SanadVendorStudio.exe" (
  start "" "%~dp0release\SanadVendor-Owner\SanadVendorStudio.exe"
  exit /b 0
)

echo Launching Sanad Vendor Studio via Node.js on http://127.0.0.1:3099 ...
start "" "http://127.0.0.1:3099"
npm run vendor
