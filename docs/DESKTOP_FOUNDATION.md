# Desktop Foundation — Tauri + Rust Native Boundary

## الهدف
نقل استوديو الدرس من Browser prototype إلى تطبيق Desktop تدريجيًا بدون إعادة كتابة المحرر.

## الحدود المعتمدة

```text
Arabic Editor UI (TypeScript/DOM)
        ↓ typed desktop bridge
Tauri IPC
        ↓
Rust Native Core
```

الواجهة غير موثوقة أمنيًا. أي صلاحية حساسة لاحقًا يجب أن يقررها Native Core، وليس JavaScript.

## ما تم في هذه المرحلة
- Tauri v2 project scaffold داخل `src-tauri/`.
- نافذة Desktop باسم `استوديو الدرس` ومقاس مناسب للمحرر.
- Bridge protocol v1 بين TypeScript وRust.
- Native commands محدودة وغير حساسة:
  - `desktop_runtime_info`
  - `desktop_capabilities`
- كل Security capabilities غير المنفذة ترجع `false` صراحةً.
- Frontend root مخصص لـTauri يتم توليده أثناء `npm run build`.
- Browser preview القديم ما زال يعمل لتسهيل التطوير.

## ما لم يتم عمدًا
هذه المرحلة لا تدعي وجود:
- Licensing service.
- Device binding.
- Encrypted `.ecsproj/.ecsshow` containers.
- Native ZIP/file I/O.
- Session entitlement.
- Production installer.

هذه الأجزاء تأتي بعد تثبيت Desktop runtime نفسه.

## لماذا لا ننفذ Placeholder Security؟
لأن Allow-by-default أو License check صوري داخل JavaScript أخطر من عدم وجوده. لذلك Capability flags الحساسة تظل OFF حتى تنفيذها داخل Rust واختبارها.

## تشغيل المعاينة الحالية
`RUN_WEB_PREVIEW.bat`

## تجهيز بيئة Tauri على Windows
بعد تثبيت Node.js + Rust stable/Cargo + Microsoft C++ Build Tools/Windows SDK + WebView2:

1. شغّل `SETUP_DESKTOP_DEV.bat`.
2. شغّل `RUN_DESKTOP_DEV.bat`.
3. للبناء: `BUILD_DESKTOP_WINDOWS.bat`.

## المرحلة التالية
Native Filesystem + Native ZIP importer + project handle abstraction، ثم Security/Licensing/Encrypted Container فوق نفس Native boundary.
