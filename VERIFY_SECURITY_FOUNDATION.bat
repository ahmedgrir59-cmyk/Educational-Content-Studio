@echo off
setlocal
cd /d "%~dp0"
node scripts\check-security-foundation.mjs
if errorlevel 1 (
  echo.
  echo فشل فحص طبقة الأمان.
  pause
  exit /b 1
)
echo.
echo Security Foundation Contract: PASS
pause
endlocal
