# v1.15.1 — Legacy Screen Click-State Hotfix

## سبب الإصلاح
اختبار مستخدم فعلي لملف Legacy متعدد `.screen` أظهر 17 شريحة صحيحة بصريًا، لكن لم تظهر الحالات بعد الضغطات في الشريط الجانبي.

## السبب الجذري
`importLegacyStandaloneHtml()` كان يعدّ عناصر `.reveal` ويحوّلها إلى animations في editable reconstruction فقط، لكنه لم ينشئ `slide.source.legacyInteraction.states`. مسار `steps/rawSteps` كان صحيحًا، لذلك اختبارات Phase 18 السابقة لم تغطِّ هذا الفرع.

## الإصلاح
1. بناء Interaction Sequence فوري من `.reveal`: Base + حالة بعد كل reveal.
2. استخدام Exact screen reference كـtemplate وحفظ settled DOM snapshots للحالات.
3. بعد ZIP hydration يعاد بناء snapshots من المرجع المـhydrated حتى لا تضيع media tokens.
4. لكل screen تفاعلية يتم تجهيز Safe Capture Source مستقل.
5. لو لا توجد حالات deterministic لكن يوجد runtime تفاعلي، تظهر حالة UX صريحة `التفاعل يحتاج التقاط` بدل الصمت.

## قاعدة القبول
- ملف `.screen` يحتوي N عناصر `.reveal` يجب أن ينتج N+1 حالات داخلية.
- الشريحة الحالية تتوسع تلقائيًا في Sidebar وتعرض Base/Clicks.
- custom JS غير القابل للاستنتاج يجب أن يظهر Capture CTA واضحًا.
- لا كسر لمسارات history `steps/rawSteps` أو publish/copy/merge/security.
