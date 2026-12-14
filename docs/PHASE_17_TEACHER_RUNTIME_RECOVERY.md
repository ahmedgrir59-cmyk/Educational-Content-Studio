# Teacher / Presentation Runtime + Native Encrypted Recovery

Version: `1.12.0-teacher-runtime-recovery`

## هدف المرحلة

هذه المرحلة تجعل العرض جزءًا من التطبيق نفسه وتحوّل `.ecsshow` من نوع حاوية موجود في الـcodec إلى Runtime فعلي قابل للنشر والفتح داخل استوديو الدرس. كما تنقل الاسترجاع التلقائي في Desktop إلى Native encrypted journal بدل حفظ Snapshot كامل مكشوف مع كل تعديل.

## Teacher Runtime

- زر **عرض** يشغّل وضع التدريس داخل التطبيق.
- يدعم التالي/السابق، Reveal اليدوي، الإجابات، ملاحظات المدرس، وملء الشاشة.
- يحترم الشرائح Native والشرائح Legacy Exact؛ الأخيرة تُعرض من المرجع الأصلي مع الـPatches المطبقة.
- الوسائط وVoice-over تعمل داخل Runtime، مع إعدادات الـtrim/fade/volume/timeline الحالية.
- وضع العرض لا يفتح Editor جديدًا ولا يحتاج HTML خارجيًا.

## `.ecsshow`

`compilePublishedShow()` ينتج Runtime-only representation ويزيل بيانات التحرير غير اللازمة مثل group metadata، content provenance الخاصة بالمحرر، waveform، components/masters ككيانات تحرير مستقلة. الـMaster الفعلي يُحل ويُسطح في الشريحة.

في Desktop:

1. **حفظ نسخة عرض** يمر عبر `native_publish_ecs_show`.
2. Rust يطلب capability `present` و`save`.
3. أي assets موجودة في native import cache تُضمّن فقط عند النشر الكامل.
4. Runtime JSON يُشفّر كحاوية ECS `KIND_SHOW` باستخدام authenticated encryption.
5. **فتح عرض محفوظ** يفك `.ecsshow` بعد Session صالحة ويشغّله مباشرة في Teacher Runtime.

لا يوجد Export HTML/PDF/MP4 في هذا المسار.

## Native Encrypted Recovery

Desktop recovery يعتمد:

- `latest.ecsbase`: Baseline مشفرة.
- `latest.ecslog`: Journal append-only؛ كل record عبارة عن Command Batch مشفر مستقلًا.
- مفتاح الاسترجاع مشتق داخل Rust من session content capability + device fingerprint باستخدام HKDF-SHA256.
- لا توجد recovery plaintext في LocalStorage.
- بعد Save نظيف يتم إنشاء Baseline جديدة وحذف journal، لذلك لا تظهر رسالة استرجاع كاذبة.
- لو انقطع آخر record أثناء الكتابة، القراءة تحافظ على آخر prefix صالح.
- Undo/Redo يعملان checkpoint للحالة الحالية لأن journal لا يحاول تمثيل معنى undo نفسه.
- continuous timeline edits تُحفظ كأمر نهائي واحد عند pointer-up بدل حفظ كل حركة.

Web Preview يحتفظ IndexedDB fallback للتطوير فقط؛ المسار التجاري Desktop يستخدم Native recovery.

## الحدود الحالية

- Rust/Cargo غير متاحين في بيئة التحقق الحالية؛ تم فحص Source contracts/static security، لكن لم يتم تجميع Windows Release executable هنا.
- Container v1 ما زال يضمّن native-cache media في JSON المشفر عند Full Save/Publish. Asset أكبر من 512MB يُرفض حاليًا حتى تنفيذ chunked container لاحقًا.
- هذه المرحلة لا تغيّر Project Schema؛ ما زالت v5. Desktop bridge أصبح v5.
