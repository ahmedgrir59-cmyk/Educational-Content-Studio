@echo off
setlocal
cd /d "%~dp0"
title Educational Content Studio - Phase 20 Verification
echo ================================================
echo Phase 20 - Lesson Director V2 Verification
echo ================================================
call npm run phase20:check || goto :fail
call npm run typecheck || goto :fail
call npm test || goto :fail
echo.
echo [PASS] Phase 20 verification completed successfully.
exit /b 0
:fail
echo.
echo [FAIL] Phase 20 verification failed.
exit /b 1
