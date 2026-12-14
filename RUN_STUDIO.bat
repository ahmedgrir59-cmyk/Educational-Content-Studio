@echo off
setlocal
cd /d "%~dp0"
title Estudio Eldars - v1.15.5 Release Blockers & Memory Architecture

echo Estudio Eldars - v1.15.5 Release Blockers & Memory Architecture
echo ==================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found.
  echo Install Node.js, then run this file again.
  echo.
  pause
  exit /b 1
)

if not exist "dist\web\index.html" (
  echo [ERROR] The prebuilt application is missing.
  echo Run npm install then npm run build only if you modified the source.
  echo.
  pause
  exit /b 1
)

echo Starting the PREBUILT studio - no build is required.
echo URL: http://127.0.0.1:4173/web/
echo Keep this window open while using the studio.
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 900; Start-Process 'http://127.0.0.1:4173/web/'"
node scripts\serve.mjs

if errorlevel 1 (
  echo.
  echo [ERROR] The local server stopped unexpectedly.
  pause
  exit /b 1
)
