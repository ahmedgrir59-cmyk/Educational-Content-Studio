@echo off
setlocal
cd /d "%~dp0"
echo [1/5] TypeScript...
call npm run typecheck || goto :fail
echo [2/5] Build + regression...
call npm test || goto :fail
echo [3/5] Licensing...
call npm run license:test || goto :fail
echo [4/5] Security contracts...
call npm run security:v2:check || goto :fail
echo [5/5] Teacher runtime + recovery...
call npm run teacher:check || goto :fail
echo.
echo PASS - Teacher Runtime + Encrypted Recovery verified.
pause
exit /b 0
:fail
echo.
echo FAILED - review the error above.
pause
exit /b 1
