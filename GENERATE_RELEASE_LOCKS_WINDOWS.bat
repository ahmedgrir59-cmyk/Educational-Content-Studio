@echo off
setlocal
cd /d "%~dp0"
where npm >nul 2>nul || (echo Node/npm غير موجود.& pause& exit /b 1)
where cargo >nul 2>nul || (echo Rust/Cargo غير موجود.& pause& exit /b 1)
node -e "const [maj,min]=process.versions.node.split('.').map(Number);process.exit(maj===22&&min>=5?0:1)" || (echo يلزم Node.js 22.5.x أو أحدث ضمن سلسلة 22.& pause& exit /b 1)
for /f "tokens=1 delims=." %%V in ('npm -v') do set NPM_MAJOR=%%V
if not "%NPM_MAJOR%"=="10" (echo يلزم npm 10.x لتوليد Lockfiles المرجعية.& pause& exit /b 1)

echo [1/4] تثبيت dependencies الرئيسية وإنشاء package-lock.json...
call npm install --include=dev --no-audit --no-fund
if errorlevel 1 (echo فشل npm install.& pause& exit /b 1)

echo [2/4] إنشاء Lockfile لخدمة الترخيص...
pushd license-service
call npm install --package-lock-only --ignore-scripts --no-audit --no-fund
if errorlevel 1 (popd& echo فشل إنشاء license-service package-lock.json.& pause& exit /b 1)
popd

echo [3/4] إنشاء Cargo.lock...
pushd src-tauri
cargo generate-lockfile
if errorlevel 1 (popd& echo فشل cargo generate-lockfile.& pause& exit /b 1)
cargo metadata --locked --format-version 1 >nul
if errorlevel 1 (popd& echo Cargo.lock لا يطابق Cargo.toml.& pause& exit /b 1)
popd

echo [4/4] تحقق reproducibility gate...
call npm ci --include=dev --no-audit --no-fund
if errorlevel 1 (echo package-lock.json غير صالح لـ npm ci.& pause& exit /b 1)
node scripts\release-gate.mjs
if errorlevel 1 (echo Release gate ما زال محجوبًا.& pause& exit /b 1)

echo.
echo تم إنشاء Lockfiles والتحقق منها. لا تعدّل dependencies بعد هذه الخطوة بدون إعادة التوليد والاختبار.
pause
endlocal
