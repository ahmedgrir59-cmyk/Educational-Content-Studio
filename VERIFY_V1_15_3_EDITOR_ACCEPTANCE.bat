@echo off
cd /d %~dp0
call npm run typecheck || exit /b 1
call npm test || exit /b 1
call npm run phase18:check || exit /b 1
call npm run phase19:check || exit /b 1
call npm run phase20:check || exit /b 1
call npm run v1152:check || exit /b 1
call npm run v1153:check || exit /b 1
call npm run license:test || exit /b 1
call npm run container:test || exit /b 1
call npm run security:check || exit /b 1
call npm run security:v2:check || exit /b 1
call npm run teacher:check || exit /b 1
call npm run desktop:check || exit /b 1
call npm run native:check || exit /b 1
echo v1.15.3 acceptance/performance validation PASS
