@echo off
setlocal
cd /d "%~dp0"
if "%ECS_LICENSE_SERVER_URL%"=="" (
  echo ECS_LICENSE_SERVER_URL غير مضبوط.
  echo يجب أن يكون HTTPS URL لخدمة الترخيص الإنتاجية.
  pause
  exit /b 1
)
if "%ECS_LICENSE_PUBLIC_KEY_B64%"=="" (
  echo ECS_LICENSE_PUBLIC_KEY_B64 غير مضبوط.
  echo ضع Public Key Ed25519 فقط. لا تضع Private Key على جهاز البناء الخاص بالعميل.
  pause
  exit /b 1
)
where npm >nul 2>nul || (echo Node/npm غير موجود.& pause& exit /b 1)
where cargo >nul 2>nul || (echo Rust/Cargo غير موجود.& pause& exit /b 1)
if not exist package-lock.json (echo package-lock.json مفقود. شغّل GENERATE_RELEASE_LOCKS_WINDOWS.bat أولًا.& pause& exit /b 1)
if not exist src-tauri\Cargo.lock (echo src-tauri\Cargo.lock مفقود. شغّل GENERATE_RELEASE_LOCKS_WINDOWS.bat أولًا.& pause& exit /b 1)
if not exist license-service\package-lock.json (echo license-service\package-lock.json مفقود.& pause& exit /b 1)
node -e "const [maj,min]=process.versions.node.split('.').map(Number);process.exit(maj===22&&min>=5?0:1)" || (echo يلزم Node.js 22.5.x أو أحدث ضمن سلسلة 22.& pause& exit /b 1)

echo [1/4] تثبيت Node dependencies من Lockfile فقط...
call npm ci --include=dev --no-audit --no-fund
if errorlevel 1 (echo npm ci فشل؛ Lockfile غير مطابق أو dependency غير متاحة.& pause& exit /b 1)

echo [2/4] التحقق من Cargo.lock بدون تحديثه...
pushd src-tauri
cargo metadata --locked --format-version 1 >nul
if errorlevel 1 (popd& echo Cargo.lock يحتاج تحديث؛ أوقف البناء وأعد توليد Lockfiles.& pause& exit /b 1)
popd

echo [3/4] تشغيل Release Verification الكامل...
call npm run release:verify
if errorlevel 1 (echo Release Verification فشلت. أصلح كل البنود قبل البناء.& pause& exit /b 1)

echo [4/4] بناء Tauri Release...
call npm run desktop:build
if errorlevel 1 (echo فشل بناء النسخة المؤمنة.& pause& exit /b 1)

echo.
echo تم بناء Release مع Lockfiles متحققة وإعدادات خدمة الترخيص.
echo راجع src-tauri\target\release\bundle\
pause
endlocal
