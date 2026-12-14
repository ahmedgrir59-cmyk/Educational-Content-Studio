# ECS Binary Container v1

الامتدادات التجارية المخططة: `.ecsproj` للمشروع القابل للتعديل و`.ecsshow` للعرض.

الحاوية ليست ZIP ولا HTML. تبدأ ببصمة ثنائية `ECSBIN1\0` ثم معلومات الإصدار والنوع وFile ID وNonces وأطوال البيانات. المحتوى نفسه مشفر بـAES-256-GCM.

لكل ملف:
1. يولد Native Core مفتاح File Key عشوائي 256-bit.
2. File Key يُشفّر تحت Session Content Capability.
3. Payload يُشفّر تحت File Key مستقل.
4. كل عملية تستخدم Nonce مستقل وAAD يربط النوع وFile ID.
5. أي تغيير في ciphertext أو tag يؤدي لفشل الفتح.

الإصدار الحالي يربط واجهة Desktop فعليًا بـ`.ecsproj`. دعم `KIND_SHOW` موجود في codec ليستخدمه Teacher/Presentation Runtime لاحقًا؛ لا ندّعي أن Publish Runtime اكتمل بعد.
