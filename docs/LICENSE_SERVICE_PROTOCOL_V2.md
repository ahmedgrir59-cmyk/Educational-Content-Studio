# ECS License Service Protocol v2

`POST /v2/activate` و `POST /v2/session/start` فقط للعميل.

الخدمة لا تستقبل أي بيانات مشروع. الطلب يضم إصدار البروتوكول، إصدار التطبيق، Install ID، Device Fingerprint، Client Nonce، وكود الترخيص عند التفعيل أو Device Token عند بدء Session.

الرد يضم:
- `ECSL2.<payload>.<ed25519-signature>`
- Device Token جديدًا (يتم تدويره في كل جلسة)
- `contentKeyEnvelope` باستخدام `A256GCM-HKDF-SHA256`

الـEnvelope مشتقة من Device Token الجديد + Client Nonce، ومربوطة بـLicense ID والجهاز والـGeneration عبر AAD. الـNative Core يفكها ويحتفظ بقدرة المحتوى في الذاكرة فقط.

عند تفعيل نفس الترخيص على جهاز جديد تزداد `generation` ويُستبدل Device Token، لذلك الجهاز السابق لا يستطيع إنشاء Session جديدة.
