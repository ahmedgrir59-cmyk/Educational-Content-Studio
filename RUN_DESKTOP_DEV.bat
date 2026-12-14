@echo off
setlocal
cd /d "%~dp0"
where cargo >nul 2>nul || (
  echo Rust/Cargo غير موجود. شغّل SETUP_DESKTOP_DEV.bat بعد تثبيت Rust.
  pause
  exit /b 1
)
if not exist node_modules (
  echo حزم التطوير غير موجودة. شغّل SETUP_DESKTOP_DEV.bat أولًا.
  pause
  exit /b 1
)
call npm run desktop:dev
endlocal
