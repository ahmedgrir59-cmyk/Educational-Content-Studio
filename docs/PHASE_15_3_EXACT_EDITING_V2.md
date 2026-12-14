# Exact Editing Engine V2 — Original + Patches

## القرار المعماري
الـLegacy source هو المرجع البصري. لا يتم استبداله بـECS reconstruction عند الدخول لوضع التحرير.

كل تعديل يُخزن في `slide.source.legacyPatches` ويطبق عند materialization فقط. المرجع الأصلي `fidelity.reference.html` لا يتغير.

## أنواع Patch الحالية
- text
- style
- attribute
- visibility

استبدال الصورة يستخدم Asset داخل المشروع و`ecs-project-asset://<id>`، لذلك يظل الـDOM الأصلي وموقع الصورة كما هما.

## السلامة
- Original view لا يطبق Patches.
- Edit view يطبق Patches ويعطل Scripts الأصلية كما في Exact Import.
- Copy/Merge ينقل Assets الخاصة بالـPatches ويعمل لها ID remap.
- Asset Manager يعتبر Patch assets مستخدمة.
- Undo/Redo يتم عبر Command System.

## ما هو مؤجل
إضافة عناصر جديدة فوق Legacy canvas، تحريك DOM nodes الأصلية بحرية، وتحويل complex legacy widgets إلى Native ECS يتم لاحقًا بعد تثبيت هذا المسار.
