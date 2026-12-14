@echo off
setlocal
cd /d "%~dp0"
echo =====================================================
echo   استوديو الدرس - تجهيز بيئة تطوير سطح المكتب
 echo =====================================================
echo.
where node >nul 2>nul || (
  echo [ناقص] Node.js
  goto :requirements
)
where cargo >nul 2>nul || (
  echo [ناقص] Rust/Cargo
  goto :requirements
)
echo [1/3] تثبيت حزم JavaScript الخاصة بالتطوير...
call npm install
if errorlevel 1 goto :failed
echo [2/3] تثبيت Cargo lock للإصدارات القابلة لإعادة البناء...
pushd src-tauri
cargo generate-lockfile
if errorlevel 1 (popd& goto :failed)
popd
echo [3/3] فحص هيكل Tauri...
call npm run desktop:check
if errorlevel 1 goto :failed
call npm run native:check
if errorlevel 1 goto :failed
echo.
echo تم تجهيز بيئة التطوير. استخدم RUN_DESKTOP_DEV.bat.
pause
exit /b 0

:requirements
echo.
echo المطلوب لبناء نسخة Windows Desktop:
echo - Node.js
 echo - Rust stable + Cargo
 echo - Microsoft C++ Build Tools / Windows SDK
 echo - Microsoft Edge WebView2 Runtime
 echo.
echo بعد تثبيت المتطلبات شغّل هذا الملف مرة أخرى.
pause
exit /b 1

:failed
echo.
echo فشل تجهيز بيئة التطوير.
pause
exit /b 1
