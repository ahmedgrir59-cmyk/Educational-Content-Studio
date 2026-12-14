# v1.15.3 — Editor Acceptance & Performance Closure

## الهدف

هذه المرحلة جاءت بعد مراجعة شاملة لـv1.15.2. لم تضف نظام تأليف جديدًا؛ بل أغلقت نقاط قبول وتجربة وأداء كانت قادرة على جعل المشروع الكبير بطيئًا أو تجعل واجهة Click/Save مضللة.

## الحفظ

- `حفظ الشريحة` مستقل عن `حفظ المشروع`.
- على Desktop، حفظ الشريحة يكتب أمر `slide.replace` في الـEncrypted Recovery Journal؛ لا يعيد كتابة ملف `.ecsproj` كله.
- الحفظ العام وحده يكتب ECS Container النهائي ويجعل كل الشرائح Clean.
- Dirty State أصبح Revision Counter لكل شريحة، وليس مقارنة `JSON.stringify`.

## الأداء وUndo

- الـUndo history يحتفظ بمراجع Immutable مستقرة للمشروعات السابقة بدل Clone إضافي قبل كل أمر.
- Batch commands تنسخ المشروع مرة واحدة ثم تنفذ داخليًا In-place على النسخة الجديدة.
- Drag/Resize: Clone واحد في بداية Gesture، ثم Pointer moves In-place، وUndo واحد في النهاية.
- Stress Guard: مشروع اصطناعي 150 شريحة × 12 عنصر، مع 100 Pointer updates في Gesture واحدة، ويجب أن يحافظ على Undo واحد وحد ذاكرة معقول.

## Click States

- Visual thumbnails حقيقية لـBase / Click states.
- اختيار حالة Click يبرز الـDOM nodes / native elements التي تتغير في هذه الحالة.
- `LegacyInteractionState.atMs` يمثل Time Marker حقيقي اختياري.
- الحالات التي بلا Time Marker تظهر بوضوح كـUntimed بدل ادعاء مزامنة غير موجودة.
- Marker الموقّت قابل للسحب على الـTimeline ويحدث الزمن كعملية واحدة عند الإفلات.

## النص

- Auto-fit اختياري للصندوق، منفصل عن authored font size.
- إذا Auto-fit متوقف والنص أكبر من المساحة يظهر Overflow Warning بدل تغيير التصميم تلقائيًا.
- Teacher Runtime يحترم Auto-fit أيضًا.

## القوائم

- BulletList يمكن تحويلها إلى Text elements مستقلة؛ كل نقطة تصبح قابلة للون/المكان/Click المستقل، وUndo يعيد العملية كلها.
- في Legacy DOM، عنصر `LI` يُعامل كهدف مستقل عندما يكون موجودًا فعليًا في المصدر.

## Projects / Shows الأخيرة

- التطبيق يحتفظ فقط بMetadata خفيفة محلية: الاسم، النوع، آخر استخدام، وPath hint عند توفره.
- إزالة Recent لا تحذف الملف من الجهاز.
- لا يُعاد فتح Path قديم مباشرة من JavaScript. في Desktop يجب المرور عبر File Grant / file dialog، حفاظًا على نموذج الأمان الحالي.

## Hardening

Safe Legacy Capture يتحقق من Token القناة **ومن `event.source`** ليضمن أن رسالة Snapshot جاءت من iframe الالتقاط المعزول نفسه.

## ما لا تدعي المرحلة إغلاقه

- Arbitrary semantic Group/Ungroup لأي Legacy DOM غير معروف ما زال يحتاج Structural Patch model أقوى.
- Voice split عند Click يحتاج Time Marker حقيقي؛ لا يوجد تخمين.
- Recent direct-reopen عبر Path persistent لم يُنفذ لأن ذلك يحتاج Native persisted-grant design بدل تجاوز File Grants.
- Full browser acceptance على درس المستخدم الحقيقي وWindows Tauri EXE ما زالا بوابتي قبول منفصلتين.
- Complex PDF وRemote Generative AI خارج نطاق هذه المرحلة.
