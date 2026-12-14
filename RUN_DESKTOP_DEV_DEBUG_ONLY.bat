@echo off
setlocal
cd /d "%~dp0"
echo =====================================================
echo  ECS DEBUG ONLY - SECURITY BYPASS
echo  لا تستخدم أو توزع هذه النسخة كنسخة عميل.
echo =====================================================
where cargo >nul 2>nul || (
  echo Rust/Cargo غير موجود.
  pause
  exit /b 1
)
if not exist node_modules (
  echo حزم التطوير غير موجودة. شغّل SETUP_DESKTOP_DEV.bat أولًا.
  pause
  exit /b 1
)
set ECS_DEBUG_SECURITY_BYPASS=1
call npm run desktop:dev
endlocal
