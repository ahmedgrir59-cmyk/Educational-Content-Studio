@echo off
setlocal
cd /d "%~dp0"
title ECS Phase 15 - ZIP Package Check
if "%~1"=="" (
  echo Drag a ZIP file onto CHECK_ZIP_PACKAGE.bat
  echo or run: CHECK_ZIP_PACKAGE.bat "C:\path\lesson.zip"
  echo.
  pause
  exit /b 2
)
where node >nul 2>nul || (echo [ERROR] Node.js was not found.& pause & exit /b 1)
echo Checking: %~1
echo.
node scripts\check-package.mjs "%~1"
echo.
echo Exit code: %ERRORLEVEL%
pause
