# v1.15.4 — Legacy Runtime / Performance / Fidelity Hotfix

هذه المرحلة ناتجة مباشرة من اختبار مستخدم حقيقي، وليست Feature جديدة.

## بوابات القبول الأربع
1. سلسلة أوامر متتالية لا تؤدي إلى نمو History غير محدود أو Chrome Out of Memory بسبب نسخ المشروع الكامل.
2. التفاعل Legacy المخصص يمكن التقاطه كـ Base + Click states بدل بقاء الشريحة Static عندما يغيّر JavaScript الـDOM.
3. وضع Exact لا يضع نسخة Native تقديرية للصورة فوق الأصل، ويحافظ على ترتيب siblings اللازم لـ nth-child / grid / flex.
4. Safe Capture يتابع DOM mutations وnested iframes وAudio/Video، ويستطيع تحويل الصوت الملتقط إلى Voice-over قابل للتعديل عندما يكون Asset محليًا معروفًا.

## تغييرات الذاكرة
- Undo/Redo يستخدم scoped snapshots بدل project clone كامل.
- سقف History: 50 entry و48 MiB؛ entry منفرد أكبر من السقف لا يُحتفظ به.
- Legacy interaction timing يحتفظ بالحالة المتأثرة فقط.
- Web Preview Recovery أصبح baseline + append-only command journal؛ لا يعيد كتابة المشروع كاملًا بعد كل دفعة أوامر.
- Captured multi-screen states تحفظ target screen فقط (`capturedTargetHtml`) بدل body كامل، مع fallback للوثائق غير متعددة الشاشات.

## Fidelity
- Exact iframe هو المصدر البصري الأساسي.
- Native overlays في Exact مقتصرة على overlays صريحة/وسائط تحريرية، وليس الصور المستوردة heuristic.
- sibling `.screen` لا تُحذف عند بناء مرجع Exact؛ تتحول إلى placeholders خفيفة للحفاظ على selectors والهندسة.

## Capture
- العرض Legacy الكامل يبقى موجودًا أثناء الالتقاط.
- MutationObserver + click/input/change + media events.
- رصد `new Audio(...)` و`HTMLMediaElement.play()`.
- nested iframe bridge حتى عمق محدود للـsrcdoc المضمّن.
- Sanitization قبل الحفظ وإزالة scripts/inline handlers.
- `event.source` verification على نافذة الـcapture iframe.

## ما لا تدعيه هذه النسخة
- لا يوجد ضمان تلقائي لكل JavaScript Legacy عشوائي على الإنترنت؛ الشبكة تظل محظورة داخل Sandbox.
- قبول نهائي لنفس ملف المستخدم يتطلب إعادة تجربته بعد تثبيت هذه الحزمة.
- Windows Tauri EXE الحقيقي ما زال يحتاج Rust/Cargo وE2E منفصلًا.
