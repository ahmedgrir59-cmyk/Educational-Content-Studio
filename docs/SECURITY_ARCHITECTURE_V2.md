# Security Architecture v2

المبدأ: JavaScript/UI غير موثوق بها لاتخاذ قرار ترخيص أو امتلاك مفاتيح الملفات.

- Ed25519 Private Key ومفتاح محتوى الخادم يبقيان على خدمة الترخيص فقط.
- العميل يحتوي Public Key فقط للتحقق من Lease.
- التحقق يتم عبر Rust Native Core.
- كل تشغيل تجاري يحتاج Online Session؛ بعد نجاحها يمكن العمل محليًا حتى انتهاء Lease/إغلاق التطبيق.
- Device Token محفوظ عبر OS credential store وليس LocalStorage.
- Content capability تفك داخل Rust وتبقى في الذاكرة فقط.
- فتح/حفظ `.ecsproj` يمر عبر Capabilities `open/save/decrypt_asset`.
- كل `.ecsproj` له File Key عشوائي مختلف ولا يحتوي HTML/JSON صالحًا في plaintext.
- الحفظ Atomic ويعيد قراءة الملف والتحقق من Authentication قبل اعتباره ناجحًا.

حدود واقعية: أي نظام Offline بعد بدء Session لا يمكن جعله مستحيل الهندسة العكسية لمهاجم خبير يملك الجهاز. التصميم يقلل الأسرار الثابتة على العميل ويجعل الكسر أصعب وغير عملي تجاريًا قدر الإمكان.
