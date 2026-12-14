@echo off
setlocal
cd /d "%~dp0"
set "ECS_LICENSE_DB=%CD%\data\licenses.sqlite"
node scripts\create-license.mjs --days=30
pause
