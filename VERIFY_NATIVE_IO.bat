@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (
  echo Node.js غير موجود.
  pause
  exit /b 1
)
node scripts\check-desktop-foundation.mjs || goto :failed
node scripts\check-native-io.mjs || goto :failed
echo.
echo Native I/O contract: PASS
echo ملاحظة: فحص Rust compile نفسه يحتاج Cargo/Rust على Windows.
pause
exit /b 0
:failed
echo.
echo Native I/O contract: FAILED
pause
exit /b 1
