# استوديو الدرس — v1.15.5 Release Blockers / Memory Architecture

هذه النسخة مخصصة لإغلاق موانع الإصدار التي كشفها الفحص المشدد على v1.15.4، ولا تضيف Feature تعليمية جديدة. التركيز: منع OOM وتراكم الذاكرة، جعل الميديا والحاويات قابلة للتعامل مع الأحجام الكبيرة بصورة bounded، تقوية ZIP/Recovery/Session security، مزامنة أرقام الإصدار، وتقوية مسار البناء التجاري.

## أهم إصلاحات v1.15.5

- مراجعة خطط الأوامر تستخدم Working Clone واحدة و`applyCommandInPlace` بدل إعادة نسخ المشروع لكل Command.
- Web media لها Hard Budget، والـExact runtime يفضّل Blob URLs مؤقتة قابلة للإلغاء بدل تكرار Data URLs داخل HTML.
- Exact package references تخزن `ecs-asset://` tokens بدل تكرار Base64 داخل HTML؛ Web ZIP محدود 192MB مضغوط / 512MB موسع / 64MB للملف، وإجمالي Assets المضمنة 256MB.
- Desktop media import لا يمرر Base64 للـJavaScript؛ الملفات الكبيرة تبقى في Native cache bounded.
- ECS Bundle v2 (`ECSBND2`) يقسم الوسائط إلى Chunks 4MB مع AES-GCM وPer-file key وKey Epoch وتحقق قبل Atomic Replace.
- Native/Web ZIP عليه Entry/Expanded/Compression budgets، مع رفض traversal/duplicate normalized paths والتحقق من طول الناتج.
- Native plaintext cache له سقف إجمالي 12GB، تنظيف عند startup/session invalidation، وحذف package cache عند release.
- Security Gate يسبق فتح المحرر، وSession watchdog يعمل Hard Lock عند انتهاء/فشل الجلسة.
- Content Root Key لا يُرسل للعميل؛ السيرفر يشتق Epoch capabilities، والعميل يحتفظ Keyring محدودًا في الذاكرة.
- License Service يفرض App/Bridge compatibility ويحسن rate limiting بحسب IP/device.
- Project/Published Show parsers عليها Structural Resource Limits.
- Sidebar المشاريع الكبيرة أصبحت DOM-windowed بحد 120 شريحة في الصفحة بدل بناء آلاف الشرائح في كل render.
- `Save Slide` في Web Preview له مسار قراءة/استرجاع للـdraft، وRecovery append يحسب حجم كل Record داخل الدفعة.
- Release verification موحدة، وWindows secured build يرفض البناء إن لم تمر جميع البوابات.
- أرقام v1.15.5 متزامنة في Web/Tauri/Cargo/Runtime.

## حالة الإصدار

كل اختبارات المصدر والـstatic/native contracts والـstress الموجودة في هذه الحزمة ناجحة. **لكن الحزمة ليست Commercial Windows EXE نهائيًا بعد** لأن بيئة التحقق الحالية لا تحتوي Rust/Cargo ولا تستطيع توليد `Cargo.lock`، كما تعذر توليد `package-lock.json` الرئيسي لعدم توفر npm registry/cache. تم توليد `license-service/package-lock.json` لأنه لا يحتاج dependencies خارجية. لا يتم اختلاق أي lockfile.

على جهاز Windows المجهز للإصدار شغّل بالترتيب:

1. `GENERATE_RELEASE_LOCKS_WINDOWS.bat`
2. `BUILD_SECURED_DESKTOP_WINDOWS.bat`

الخطوة الثانية تشغّل `npm run release:verify` أولًا، وبالتالي تمنع بناء Release إذا كانت أي بوابة أو lockfile ناقصة.

راجع `docs/V1_15_5_RELEASE_BLOCKERS_MEMORY_ARCHITECTURE.md` و`VALIDATION_V1_15_5_RELEASE_BLOCKERS.txt`.

---

# استوديو الدرس — v1.15.4 Legacy Runtime / Performance / Fidelity Hotfix

هذه النسخة تقفل فجوات المراجعة الشاملة بعد v1.15.2 بدل إضافة Feature جديدة. التركيز: أداء الـEditor، حفظ الشريحة كمسودة مستقلة، حالات Click بصرية وتوقيت حقيقي، Auto-fit/Overflow، وإغلاق نقاط قبول عملية قبل Windows EXE.

## Hotfix v1.15.4 — مشاكل الاختبار الحقيقي

هذه النسخة تعالج أربع مشاكل ظهرت في اختبار المستخدم الفعلي على مشاريع Legacy: تراكم البطء ثم Chrome Out of Memory، شرائح تفاعلية تتحول إلى Static، انحراف الصور عن مواضع الأصل، وSafe Capture لا يلتقط الضغطات/الفويس بصورة قابلة للتحرير. الإصلاحات الأساسية تشمل History scoped مع memory budget، Web Preview recovery baseline+journal بدل نسخ المشروع كاملًا بعد كل دفعة أوامر، الحفاظ على هندسة DOM الأصلية عبر placeholders، منع Native heuristic overlays فوق العرض Exact، وCapture Runtime كامل مع DOM mutations وnested iframes وJavaScript-created Audio وحالات target compact.

## الجديد في v1.15.3

- Undo/Redo لم يعد يحتفظ بنسخة `structuredClone` كاملة إضافية للمشروع عند كل أمر؛ الـReducer ينسخ مرة واحدة فقط للأوامر العادية.
- أثناء Drag/Resize يتم Clone واحد عند بداية الـGesture ثم تحديث In-place؛ 100 حركة Mouse لا تعني 100 نسخ كاملة للمشروع.
- Dirty State لكل شريحة يعتمد Revision Counters بدل `JSON.stringify(slide)`.
- `حفظ الشريحة` يكتب Draft مشفرًا مستقلًا في Recovery Journal على Desktop؛ `حفظ المشروع` وحده يكتب `.ecsproj`.
- حالات Base / Click تظهر كـVisual Thumbnails فعلية تحت الشريحة عند التوسيع.
- اختيار Click يميز العناصر التي تتأثر به داخل الشريحة.
- حالات Legacy تقبل `atMs` حقيقي؛ Click Lane يوضح الحالات غير الموقّتة بعلامة مختلفة ويمكن سحب الـMarker لتحديد الزمن.
- Native click lane يستمد الزمن من Animation delay ويبرز عناصر Reveal Order المختارة.
- Text Box يدعم Auto-fit اختياري وتحذير Overflow واضح إذا كان Auto-fit متوقفًا، مع احترام Auto-fit في Teacher Runtime.
- BulletList العادية يمكن تحويل كل نقطة فيها إلى Text Element مستقل مع لون/مكان/Click مستقل وUndo واحد.
- عناصر `LI` في Legacy يمكن تحديدها كعنصر مستقل عندما يسمح DOM الأصلي بذلك.
- Safe Legacy Capture يتحقق أيضًا أن رسالة الالتقاط جاءت من iframe المعزول نفسه (`event.source`).
- Projects/Shows الأخيرة تظهر كقائمة Metadata محلية؛ إزالة العنصر من القائمة لا تحذف الملف، والفتح في Desktop يبقى عبر File Grant آمن.
- Stress guard اصطناعي يغطي 150 شريحة × 12 عنصر و100 تحديث حركة متصلة.

راجع `docs/V1_15_3_EDITOR_ACCEPTANCE_PERFORMANCE.md` و`VALIDATION_V1_15_3_EDITOR_ACCEPTANCE_PERFORMANCE.txt`.

---

# استوديو الدرس — v1.15.2 Editor UX Closure

هذه نسخة إغلاق لواجهة التحرير فوق `v1.15.1` بعد اختبار المستخدم الفعلي. الهدف الأساسي: **مجرد التحديد أو ترك الماوس لا يعيد تحميل الشريحة**، مع فصل `حفظ الشريحة` عن `حفظ المشروع` وإظهار أدوات Exact Legacy المتفق عليها للمستخدم العادي.

## الجديد في v1.15.2

- Selection/MouseUp بدون تعديل لا يعيد بناء مشهد الـLegacy Exact.
- `حفظ الشريحة` مستقل عن `حفظ المشروع`، مع Dirty state لكل شريحة ونقطة على الـThumbnail.
- أدوات النص والألوان والمحاذاة والحجم والشفافية والتدوير أصبحت ظاهرة كأدوات عادية؛ التفاصيل الرقمية خلف «المزيد».
- الصور والخلفيات والأيقونات/العناصر البصرية: استبدال/لون/حدود/ظل/طبقات/إخفاء/حذف غير تدميري وتحريك/Resize.
- وسائط HTML القديمة تظهر في قائمة واضحة ويمكن تشغيلها أو استبدالها أو نقلها لمسار المونتاج.
- Timeline/Zoom/Pan/Selection تم تقليل الـfull renders فيها، مع الحفاظ على iframe الأصلي عندما لا تتغير الشريحة أو الحالة.
- إضافة Click جديدة للعنصر من قائمة الظهور، مع النطاق الحالي/من هنا وما بعدها/كل الحالات.

راجع `docs/V1_15_2_EDITOR_UX_CLOSURE.md` و`VALIDATION_V1_15_2_EDITOR_UX.txt`.

---

# استوديو الدرس — v1.15.1 Legacy Click-State Hotfix

هذه نسخة تصحيح فوق `v1.15.0 Lesson Director V2` بعد اختبار مستخدم فعلي كشف أن مسار Legacy متعدد `.screen` كان يتعرف على `.reveal` لكنه لا ينشئ منها حالات داخلية في الشريط الجانبي.

## إصلاح v1.15.1

- ملفات `.screen + .reveal` تتحول وقت الاستيراد مباشرة إلى `Base + Click 1 + Click 2 ...` داخل نفس الشريحة، والمشاريع القديمة المحفوظة التي ما زال مرجعها Exact يحتوي `.reveal` تُصلح تلقائيًا عند الفتح.
- الشريحة النشطة تعرض الحالات الداخلية تحت Thumbnail فورًا؛ لا يلزم دخول Timeline لاكتشافها.
- كل حالة هي settled exact-DOM snapshot فوق نفس المرجع، وليست شريحة مستقلة أو إعادة بناء للمحتوى.
- إذا كان التفاعل JavaScript مخصصًا ولا يمكن استنتاجه من `.reveal`، تظهر في بطاقة الشريحة رسالة واضحة: **التفاعل يحتاج التقاط** مع زر يفتح Safe Legacy Capture.
- ملفات ZIP متعددة الشاشات تحصل على Capture Source معزول لكل شاشة بعد Hydration للـassets/scripts المحلية.
- لا تغيير في Project Schema v5 أو Desktop Bridge v5 أو Security Protocol v2.

راجع `VALIDATION_V1_15_1_LEGACY_CLICK_STATES.txt`.

---

# استوديو الدرس — Lesson Director V2 v1.15

هذه النسخة تبني فوق `v1.14 AI Scene Assistant` وتضيف **Phase 20: Lesson Director / Smart Scenario Builder V2**.

## الجديد في Phase 20

- صانع السيناريو يفهم الـBlueprint أولًا ثم يخطط **الدرس كله** قبل اختيار شكل كل شريحة.
- Coverage Ledger يوضح أين استخدمت كل معلومة، وينبه للمفقود أو المكرر، ويمنع البناء إذا ضاع `Must Keep`.
- كل Storyboard Card لها: Visual Recipe + Primary Focus + Reveal Strategy + Media Intent.
- تنوع بصري قليل/متوازن/كبير مع منع التكرار القريب قدر الإمكان.
- وصف طبيعي في «توجيهات للمخرج» مثل: `كل نقطة بضغطة، تنوع بصري كبير، الصور مهمة، الشرح تفصيلي` ويظهر ما فهمه النظام قبل البناء.
- وصفات مشاهد تشمل: نقاط، بطاقات، تفريعات `ينقسم إلى`، أسباب/نتائج، مقارنة، تسلسل، قراءة، سؤال، خلاصة، ونقاط + مساحة وسيط.
- `Constraint Layout Engine` يحسب X/Y/W/H؛ الـDirector يحدد النية ولا يوزع الإحداثيات عشوائيًا.
- النقاط التي تحتاج Clicks تُبنى كعناصر مستقلة قابلة للتعديل، وليس List واحدة مغلقة.
- إدخال مباشر من TXT / MD / DOCX، مع مسار PDF محلي محافظ يرفض الاستخراج غير الموثوق بدل إسقاط المحتوى بصمت.
- داخل Desktop، التحليل والتخطيط والبناء محميون بـCapability `content_builder`.

> مهم: دعم PDF المعقد ليس مكتملًا بعد، ولا يوجد Remote Generative AI أو بحث/توليد صور في Phase 20. هذه الحدود موثقة صراحة في `docs/PHASE_20_LESSON_DIRECTOR_V2.md`.

راجع `VALIDATION_PHASE20.txt` و`docs/PHASE_20_LESSON_DIRECTOR_V2.md`.

---

# استوديو الدرس — AI Scene Assistant v1.14

هذه النسخة تبني فوق Teacher Runtime + Encrypted Recovery وتضيف **Phase 18: Exact Interaction Editor V3 + Arabic Scene UX**. الاستيراد المعروف القائم على `steps/rawSteps` يحتفظ الآن بالحالة الأساسية وكل حالات الضغط داخل نفس الشريحة، ويستطيع المحرر الانتقال بينها وتطبيق تعديلات غير إتلافية على الحالة الحالية أو من الحالة وما بعدها أو على الشريحة كلها.


## الجديد في Phase 19

- **AI Scene Assistant داخل الشريحة** مبني فوق نفس Command API، وليس شاتًا يغير الـDOM مباشرة.
- يفهم سيناريو عربي متعدد السطور ويحوّله إلى **Plan للمراجعة ثم Batch واحد وUndo واحد**.
- نطاق واضح: العنصر المحدد / الحالة الحالية / الشريحة / القسم / المشروع.
- Locks مستقلة: المحتوى، التصميم، الوسائط، الكليكات، التوقيت.
- يدعم Native scene edits مثل حجم/لون/محاذاة العنوان، خلفية الشريحة، خلفية قابلة للتحرير خلف العنوان، تحريك/تكبير الصورة، وتحديد ترتيب الظهور.
- يدعم Exact Legacy node edits كـPatches غير إتلافية مع State awareness بدل إعادة بناء الأصل.
- يمكنه شرح الشريحة الحالية Read-only قبل طلب التعديل.
- داخل Desktop، التخطيط والتنفيذ يتطلبان Capability `ai` من طبقة الأمان الأصلية.
- هذه النسخة **لا تدّعي Remote Generative AI**؛ المزود الحالي محلي وحتمي، والـRemote Provider لاحقًا يجب أن يستخدم نفس Review/Command/Undo contract.

راجع `docs/PHASE_19_AI_SCENE_ASSISTANT.md` و`VALIDATION_PHASE19.txt`.
القرارات التجارية والأمنية المقفلة للمراحل القادمة موثقة في `docs/COMMERCIAL_PRODUCT_DECISIONS.md`.

## الجديد في Phase 18

- حالات داخلية للشريحة: Base / Click 1 / Click 2 ... بدل إسقاط ما بعد أول ضغطة.
- شريط حالات مصغّر داخل قائمة الشرائح + Click Lane داخل Timeline.
- Exact DOM editing بالسحب وتغيير الحجم، مع تحرير النص Double-click.
- أدوات عربية مبسطة للنص: الخط، الحجم `− / +`، المحاذاة، اللون والشفافية؛ الأرقام التقنية خلف «المزيد».
- تحكم في نطاق Patch: الحالة الحالية / من هنا وما بعدها / كل الحالات.
- Audio/Video الأصلي يمكن تشغيله، استبداله، أو نقله لمسار مونتاج قابل للتحرير.
- Timeline هجين يدعم Playhead وSplit غير إتلافي للصوت/الفيديو مع الحفاظ على الأصل.
- Teacher Runtime يتنقل داخل حالات الضغط قبل الانتقال للشريحة التالية، ويدعم: عند الضغط / مع السابق / بعد السابق / تلقائي بعد مدة.
- نسخ/دمج الشرائح وتنظيف الـAssets يحافظ على وسائط حالات التفاعل ولا يحذفها بالخطأ.
- **Phase 18B Safe Legacy Capture**: عند اكتشاف JavaScript تفاعلي مخصص في ملف قديم، يمكن فتحه يدويًا داخل Sandbox معزول بلا وصول للشبكة أو صفحة المحرر، ثم تسجيل Base/Click DOM states وحفظها كـHTML منزوع السكربتات والـinline handlers.
- الـAssets التي تظهر فقط داخل حالة ملتقطة تدخل في النسخ/الدمج والنشر `.ecsshow` بصورة صحيحة.

> الحد المقصود المتبقي: Capture Engine لا يسمح بالاعتماد على شبكة خارجية، ولا يحاول تخمين JavaScript يعتمد على خدمات خارجية أو تنقلات خاصة متعددة الصفحات. الملفات المعروفة `steps/rawSteps` تظل على المسار الأسرع والأكثر دقة، والملفات المخصصة تستخدم الالتقاط المعزول عند الحاجة.

## الاستخدام داخل التطبيق

- **عرض**: يشغّل المشروع الحالي في وضع التدريس داخل البرنامج.
- **المزيد → حفظ نسخة عرض**: ينشئ `.ecsshow` مشفرة (Desktop فقط وبعد Session صالحة).
- **المزيد → فتح عرض محفوظ** أو من شاشة المشاريع: يفتح `.ecsshow` في وضع التدريس بدون تحويلها لمشروع تحرير.
- الحفظ العادي في Desktop يظل `.ecsproj` مشفرًا.

## حماية الاسترجاع

في Desktop لا يتم حفظ نسخة JSON كاملة في كل حركة. يتم استخدام Baseline مشفرة + Journal مشفر للأوامر الملتزمة، مع checkpoint عند الحاجة وAtomic project save. IndexedDB موجود فقط كـWeb-development fallback.

## تشغيل التطوير

`RUN_STUDIO.bat` = Web Preview للتطوير. لبناء Desktop على Windows يلزم Rust/Cargo وMicrosoft Build Tools، ثم استخدم `SETUP_DESKTOP_DEV.bat` و`RUN_DESKTOP_DEV.bat` أو `BUILD_SECURED_DESKTOP_WINDOWS.bat`.

يمكن تشغيل فحوص المرحلة من `VERIFY_TEACHER_RUNTIME.bat` بعد تجهيز dependencies.

> مهم: لا تنقل مجلد `license-service` ولا أسراره إلى جهاز العميل. الـRelease النهائي يحتوي Client Runtime فقط مع Public Key وعنوان خدمة الترخيص، ولا يحتوي Private Key أو License Generator أو server content secret.

راجع `docs/PHASE_18_EXACT_INTERACTION_EDITOR_V3.md` و`VALIDATION_PHASE18.txt` بالإضافة إلى توثيق Phase 17 و`license-service/README.md`.
