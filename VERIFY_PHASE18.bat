@echo off
setlocal
cd /d "%~dp0"
title Educational Content Studio - Phase 18 Verification

echo Phase 18 - Exact Interaction Editor V3 Verification
echo ==================================================
echo.
call npm run phase18:check || goto :fail
call npm run typecheck || goto :fail
call npm test || goto :fail
call npm run license:test || goto :fail
call npm run security:check || goto :fail
call npm run security:v2:check || goto :fail
call npm run teacher:check || goto :fail
call npm run desktop:check || goto :fail
call npm run native:check || goto :fail

echo.
echo [PASS] Phase 18 verification completed successfully.
pause
exit /b 0

:fail
echo.
echo [FAIL] Verification stopped. See the output above.
pause
exit /b 1
