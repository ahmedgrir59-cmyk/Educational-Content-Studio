@echo off
setlocal
cd /d "%~dp0"
node scripts\generate-secrets.mjs
pause
