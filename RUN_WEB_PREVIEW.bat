@echo off
setlocal
cd /d "%~dp0"
echo.
echo [استوديو الدرس] تشغيل المعاينة الحالية من dist بدون Build...
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js غير موجود. ثبّت Node.js ثم حاول مرة أخرى.
  pause
  exit /b 1
)
node scripts\serve.mjs
endlocal
