# Phase 18 — Exact Interaction Editor V3 + Arabic Scene UX

## الهدف

تحويل Exact/Legacy editing من تعديل Snapshot واحدة إلى تحرير **مشهد تفاعلي كامل** يحتفظ بالحالة الأساسية وكل حالات الضغط داخل نفس الشريحة، مع UX أقرب إلى Canva/PowerPoint وTimeline هجينة مخصصة للدرس التفاعلي.

## النموذج المعماري

الشريحة المستوردة لا تُضاعَف إلى HTML كامل لكل ضغطة عندما يمكن تمثيلها بصورة مضغوطة. تحفظ:

1. `LegacyInteractionSequence.template`: Template Exact واحدة من DOM/CSS الأصلي بعد ربط الـAssets بـtokens.
2. `LegacyInteractionSequence.states`: حالات مرتبة تبدأ بـBase ثم حالات التفاعل.
3. `legacyPatches`: تعديلات non-destructive ويمكن تقييدها بـ`stateId`.
4. `legacyCaptureSource`: مصدر authoring-only اختياري قد يحتوي JavaScript قديم، ولا يعمل إلا داخل Sandbox الالتقاط المعزول.
5. `capturedBodyHtml`: fallback آمن منزوع السكربتات للحالات التي تم التقاطها من Runtime قديم مخصص.

عند العرض يتم تركيب **Template + state snapshot + global/state patches + materialized assets**.

## ما تم تنفيذه

### الاستيراد والحالات

- تجميع `steps/rawSteps` حسب `_slide` بدل الاحتفاظ بحالة واحدة فقط.
- Base state + Click states داخل الشريحة نفسها.
- الاحتفاظ بكل local media المطلوبة في Exact template والحالات.
- Normalization للحالات عند فتح المشروع.
- كشف وجود `<script>` أو inline event handlers في المصادر القديمة العامة وإتاحة Safe Capture عند الحاجة.

### Exact Editor

- Navigation بين الحالات داخل الشريحة.
- حالات فرعية مصغّرة في Sidebar مع collapse/expand.
- Click Lane داخل Timeline.
- Patch scope: الحالة الحالية / من هنا وما بعدها / كل الحالات.
- تحديد DOM node داخل Exact iframe.
- Drag مباشر مع حفظ non-destructive transform patch.
- Resize handles مع حفظ width/height patch.
- Double-click لتحرير النص داخل Exact DOM.
- أدوات مبسطة: Font family، Font size `−/+`، وزن، محاذاة، Text/Background color، opacity.
- Advanced geometry مخفية خلف «المزيد» بدل عرض X/Y/W/H افتراضيًا.

### سلوك الظهور والتتابع

كل حالة بعد Base يمكن ضبطها كواحدة من:

- `click` — عند الضغط.
- `with-previous` — مع السابق.
- `after-previous` — بعد السابق؛ يستخدم Runtime انتقالًا افتراضيًا قصيرًا عند عدم وجود توقيت خاص.
- `auto` — تلقائي بعد مدة يحددها المستخدم.

التحرير يتم عبر `legacy.interactionStateUpdate`، واستبدال Sequence ملتقطة كاملة يتم كعملية واحدة عبر `legacy.interactionReplace` حتى تبقى قابلة لـUndo كخطوة منطقية واحدة.

### الصوت والفيديو

- Play/Pause للـAudio/Video الأصلي المحدد داخل Exact DOM.
- Replace media مع Asset جديد بدون تدمير الأصل.
- Promote إلى Native editable media track مع إخفاء النسخة القديمة Patch فقط.
- Timeline Playhead قابل للنقر.
- Split عند المؤشر لـAudio/Video باستخدام نفس Asset وtrim ranges بدل إنتاج ملفات جديدة.
- Voice-over split يحافظ على الجزء الأول كـvoiceOver وينشئ الجزء الثاني كـnarration audio track بنفس الأصل.

### Safe Legacy Capture — Phase 18B

لـJavaScript القديم المخصص الذي لا يمكن استنتاج حالاته Static:

1. الاستيراد يحتفظ بنسخة `legacyCaptureSource` authoring-only عند اكتشاف runtime interaction signals.
2. المستخدم يختار **التقاط الكليكات القديمة** صراحةً؛ لا يتم تشغيل JavaScript مجهول أثناء static import.
3. المصدر يعمل داخل `<iframe sandbox="allow-scripts">` بدون `allow-same-origin`.
4. CSP الالتقاط تمنع network connections وobjects/forms/base navigation، وتسمح فقط بموارد محلية materialized كـ`data:`/`blob:` حيث يلزم.
5. Capture bridge يرسل `body.innerHTML` بعد الحالة الأساسية والضغطات/settled state فقط.
6. قبل الحفظ يتم حذف `script`, `object`, `embed`, كل inline `on*`، و`javascript:` URLs.
7. روابط الوسائط materialized تعاد إلى `ecs-project-asset://...` حتى تظل Portable.
8. حفظ الحالات الجديدة يتم كـ`legacy.interactionReplace` واحد.

### Hybrid Timeline

- Click Lane للحالة الأساسية وحالات التفاعل.
- Marker يوضح نوع كل حالة: Base / Click / مع السابق / بعد السابق / تلقائي.
- State markers قابلة للاختيار ومتزامنة مع Sidebar/Canvas.
- Tracks الحالية للصوت والفيديو والعناصر تظل متاحة.

### Teacher Runtime / Publish

- `.ecsshow` يحتفظ بـinteraction sequence والـAssets التي تشير إليها الـTemplate أو أي `capturedBodyHtml`.
- Teacher Runtime يمر على Base ثم الحالات الداخلية قبل الانتقال للشريحة التالية.
- الحالات التلقائية يمكن تجاوزها يدويًا عند الحاجة.
- الرجوع للخلف لا يعيد تشغيل chain تلقائيًا فورًا، حتى يستطيع المدرس مراجعة الحالة السابقة.

### سلامة المشروع

- Portable slide copy/merge يجمع interaction-only assets ويرمّز IDs الجديدة داخل template/captured snapshots/capture source.
- Asset cleanup يعتبر assets المستخدمة فقط في حالات التفاعل أو Capture Source مستخدمة ولا يحذفها.
- الـCommand API يحتوي الآن `105` أمرًا مع بقاء review-first/stale-plan protection.

## Backward compatibility

`legacyInteraction` و`LegacyPatch.stateId` و`legacyCaptureSource` و`capturedBodyHtml` حقول اختيارية، لذلك بقي Project Schema عند v5. المشاريع القديمة بدون Interaction Sequence تستمر في المسار السابق.

## التحقق

- Phase 18 static contract: `21/21 PASS`.
- Full core regression: `105/105 PASS`.
- Safe Capture اختُبر أيضًا في Chrome فعلي باستخدام DOM/iframe حقيقي: تم التقاط Base + حالتين متتاليتين، وتم التأكد أن الناتج المحفوظ منزوع السكربتات/inline handlers وأن sandbox لا يستطيع قراءة DOM صفحة الأب.
- بقية Security/Licensing/Teacher/Native preservation gates موثقة في `VALIDATION_PHASE18.txt`.

## الحدود المقصودة المتبقية

- Capture sandbox يمنع الشبكة عمدًا، لذلك ملف قديم يعتمد أثناء التفاعل على API/CDN خارجي أو navigation خاص قد يحتاج معالجة مصدر مخصصة أو تضمين موارده محليًا أولًا.
- الالتقاط موجه لتغيرات DOM داخل المشهد؛ workflows التي تفتح نوافذ/صفحات منفصلة ليست جزءًا من هذا المسار.
- الاختبار على **درس المستخدم الحقيقي بعينه** يظل Acceptance عمليًا منفصلًا عندما يتوفر ذلك الملف بجانب النسخة.
- لم يتم إنتاج Windows Tauri executable حقيقي في بيئة التحقق الحالية لأن Rust/Cargo غير متاحين؛ فحوص TypeScript/Node/browser والـcontracts لا تستبدل اختبار EXE فعلي على Windows.
