# Native Security Core + Licensing Session Foundation

## الهدف

هذه المرحلة تنقل قرار الترخيص والصلاحيات الحساسة إلى Rust Native Core. واجهة TypeScript لا تتحقق من التوقيع ولا تملك مفتاحًا خاصًا ولا تعتبر ظهور زر في الواجهة صلاحية.

## دورة التشغيل التجارية

1. التطبيق يبدأ بدون Session صالحة.
2. يحتاج اتصال إنترنت قصير.
3. إذا كان الجهاز مفعلًا، يرسل Native Core الـDevice Token المحفوظ في مخزن بيانات الاعتماد لنظام التشغيل إلى خدمة الترخيص.
4. الخدمة تتحقق من الترخيص والجهاز وحالة النقل/الإلغاء والانتهاء وتعيد Session Lease موقعة.
5. Native Core يتحقق محليًا من Ed25519 signature + device fingerprint + nonce + timestamps + generation/features.
6. الـSession تبقى في الذاكرة فقط، بحد أقصى 12 ساعة في هذا العقد.
7. أثناء الجلسة يمكن فصل الإنترنت، لكن كل Capability حساسة تستمر في فحص صلاحية الـSession محليًا.
8. عند انتهاء الـSession لا تعمل العمليات المحمية حتى نجاح تحقق Online جديد.

## أول تفعيل / استبدال جهاز

`security_activate` يرسل كود الترخيص إلى الخدمة عبر HTTPS من Rust، وليس من JavaScript. الخدمة هي التي تقرر هل هذا أول تفعيل أو استبدال لجهاز قديم، وترفع `generation` عند النقل. الجهاز القديم لن يستطيع إصدار Session جديدة بعد الإلغاء.

## ما لا يرسل إلى خدمة الترخيص

- لا مشاريع.
- لا HTML/ZIP المستورد.
- لا صور أو فيديو أو صوت.
- لا محتوى علمي.

الخدمة تحتاج فقط بيانات الترخيص والجهاز وإصدار التطبيق وnonce.

## الأسرار

- لا يوجد Private Key في تطبيق العميل.
- `ECS_LICENSE_PUBLIC_KEY_B64` هو Public Key Ed25519 فقط ويُحقن وقت build.
- `ECS_LICENSE_SERVER_URL` يُحقن وقت build.
- Device Token يُخزن عبر OS credential store بواسطة `keyring`، وليس LocalStorage/JavaScript.
- Session Lease لا تُحفظ على القرص في هذه المرحلة.

## Debug

يوجد `ECS_DEBUG_SECURITY_BYPASS=1` فقط داخل builds المترجمة مع `debug_assertions`. Release build يُرجع `false` من مسار bypass مهما كانت Environment Variable. لا يجوز توزيع Debug build على عميل.

## Capability checks الحالية

Native ZIP/HTML import أصبح خلف capability `import`. العقد يدعم أيضًا: `open`, `save`, `present`, `decrypt_asset`, `authoring`, `content_builder`, `ai`. ربط فتح/حفظ ECS المشفر سيتم في المرحلة التالية مع Container Security.

## غير منفذ عمدًا في هذه المرحلة

- `.ecsproj/.ecsshow` encrypted containers.
- File-key wrapping/unwrapping.
- Teacher Runtime النهائي.
- Update signature verifier.
- خدمة الترخيص نفسها / Admin panel.

هذه العناصر لا يتم ادعاء اكتمالها في capabilities.
