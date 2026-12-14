@echo off
setlocal
cd /d "%~dp0"
if not exist "secrets\license-ed25519-private.pem" (
  echo [ECS] Generate secrets first with GENERATE_SERVER_SECRETS.bat
  pause
  exit /b 1
)
set "ECS_ENV=development"
set "ECS_LICENSE_PRIVATE_KEY_FILE=%CD%\secrets\license-ed25519-private.pem"
set "ECS_CONTENT_ROOT_KEY_FILE=%CD%\secrets\content-root-key.b64"
set "ECS_LICENSE_DB=%CD%\data\licenses.sqlite"
node src\server.mjs
