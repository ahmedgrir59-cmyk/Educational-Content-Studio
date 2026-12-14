# ECS License Service Protocol v1

الخدمة المقترحة لا تستقبل المحتوى. كل طلب/رد JSON عبر HTTPS.

## POST /v1/activate

Request:
```json
{
  "protocolVersion": 1,
  "appVersion": "1.10.0",
  "bridgeProtocol": 3,
  "licenseCode": "...",
  "installId": "...",
  "deviceFingerprint": "sha256...",
  "clientNonce": "uuid"
}
```

Response:
```json
{
  "deviceToken": "opaque-rotatable-token",
  "replacedPreviousDevice": false,
  "lease": "ECSL1.<base64url-json>.<base64url-ed25519-signature>"
}
```

الخدمة يمكنها جعل `replacedPreviousDevice=true` إذا نفس كود الترخيص استُخدم على جهاز جديد وكانت سياسة المنتج تسمح بالاستبدال. في هذه الحالة ترفع license generation وتبطل الجهاز السابق من إصدار Sessions لاحقة.

## POST /v1/session/start

Request:
```json
{
  "protocolVersion": 1,
  "appVersion": "1.10.0",
  "bridgeProtocol": 3,
  "deviceToken": "opaque-token",
  "installId": "...",
  "deviceFingerprint": "sha256...",
  "clientNonce": "uuid"
}
```

Response يحتوي `lease` ويمكن أن يحتوي `deviceToken` جديدًا لعمل token rotation.

## Signed Lease Claims

```json
{
  "protocolVersion": 1,
  "issuer": "ecs-license-service",
  "licenseId": "LIC-...",
  "sessionId": "SES-...",
  "deviceFingerprint": "...",
  "generation": 7,
  "issuedAt": 1789020000,
  "expiresAt": 1789056000,
  "licenseExpiresAt": 1790000000,
  "features": ["open", "save", "import", "present", "decrypt_asset", "authoring", "content_builder"],
  "nonce": "same-client-nonce"
}
```

التوقيع يكون على bytes النصية: `ECSL1.<payload-base64url>` باستخدام Ed25519 Private Key الموجودة على خادم الترخيص فقط.

## قواعد Native verifier

- issuer ثابت.
- protocolVersion = 1.
- deviceFingerprint مطابق للجهاز الحالي.
- nonce مطابق للطلب الحالي لمنع replay.
- lease غير منتهية.
- license غير منتهية.
- session expiry لا تتجاوز license expiry.
- مدة session لا تتجاوز 12 ساعة (+ clock skew صغير).
- feature المطلوبة موجودة أو `*`.
