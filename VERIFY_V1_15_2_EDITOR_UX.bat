@echo off
setlocal
cd /d "%~dp0"
call npm run typecheck || exit /b 1
call npm run build || exit /b 1
call npm run v1152:check || exit /b 1
call npm run phase18:check || exit /b 1
call npm run phase19:check || exit /b 1
call npm run phase20:check || exit /b 1
call npm test || exit /b 1
echo.
echo v1.15.2 Editor UX verification: PASS
