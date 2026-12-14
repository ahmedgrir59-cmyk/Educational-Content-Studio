import { randomUUID } from "node:crypto";
import {
  SECURITY_PROTOCOL_VERSION,
  licenseCodeHash,
  deviceTokenHash,
  randomToken,
  signLease,
  makeContentKeyEnvelope,
} from "./crypto.mjs";

const MAX_BODY = 64 * 1024;
const MAX_SESSION_SECONDS = 12 * 60 * 60;
const DEFAULT_SESSION_SECONDS = 8 * 60 * 60;
const SUPPORTED_BRIDGE_PROTOCOL = 5;

function versionTuple(value) {
  const m = String(value ?? "").match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function compareVersions(a,b){for(let i=0;i<3;i++){const d=a[i]-b[i];if(d)return d;}return 0;}

function unixNow() { return Math.floor(Date.now() / 1000); }
function json(res, status, value) {
  const body = Buffer.from(JSON.stringify(value), "utf8");
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": String(body.length),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  res.end(body);
}
function fail(res, status, code, message) { json(res, status, { error: code, message }); }

async function readJson(req) {
  const chunks = []; let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY) throw Object.assign(new Error("request too large"), { statusCode: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function validFingerprint(value) { return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value); }
function validNonce(value) { return typeof value === "string" && value.length >= 16 && value.length <= 128; }
function validInstall(value) { return typeof value === "string" && value.length >= 16 && value.length <= 128; }

function validateBase(body, minAppVersion) {
  if (body?.protocolVersion !== SECURITY_PROTOCOL_VERSION) return "إصدار بروتوكول الترخيص غير متوافق";
  if (body?.bridgeProtocol !== SUPPORTED_BRIDGE_PROTOCOL) return "إصدار Desktop Bridge غير متوافق";
  const app = versionTuple(body?.appVersion);
  const min = versionTuple(minAppVersion);
  if (!app) return "إصدار التطبيق غير صالح";
  if (min && compareVersions(app,min) < 0) return `إصدار التطبيق قديم؛ الحد الأدنى المدعوم ${minAppVersion}`;
  if (!validFingerprint(body?.deviceFingerprint)) return "هوية الجهاز غير صالحة";
  if (!validNonce(body?.clientNonce)) return "Nonce غير صالح";
  if (!validInstall(body?.installId)) return "Install ID غير صالح";
  return null;
}

function assertUsable(row) {
  if (!row) return { status: 401, code: "LICENSE_NOT_FOUND", message: "الترخيص غير صالح" };
  if (row.status !== "active") return { status: 403, code: "LICENSE_REVOKED", message: "الترخيص موقوف" };
  if (Number(row.expires_at) <= unixNow()) return { status: 403, code: "LICENSE_EXPIRED", message: "انتهت مدة الترخيص" };
  return null;
}

function makeLease({ privateKey, row, deviceFingerprint, nonce, sessionSeconds }) {
  const now = unixNow();
  const expiresAt = Math.min(now + Math.min(sessionSeconds, MAX_SESSION_SECONDS), Number(row.expires_at));
  const claims = {
    protocolVersion: SECURITY_PROTOCOL_VERSION,
    issuer: "ecs-license-service",
    licenseId: row.id,
    sessionId: `SES-${randomUUID()}`,
    deviceFingerprint,
    generation: Number(row.generation),
    issuedAt: now,
    expiresAt,
    licenseExpiresAt: Number(row.expires_at),
    features: JSON.parse(row.features_json),
    nonce,
  };
  return { claims, lease: signLease(privateKey, claims) };
}

export function createLicenseApp({ store, privateKey, contentRootKey, contentKeyEpoch = 1, contentKeyMinEpoch = 1, sessionSeconds = DEFAULT_SESSION_SECONDS, requireHttps = true, trustProxy = false, minAppVersion = "1.15.5" }) {
  if (!Number.isInteger(contentKeyMinEpoch) || !Number.isInteger(contentKeyEpoch) || contentKeyMinEpoch < 1 || contentKeyEpoch < contentKeyMinEpoch || contentKeyEpoch > 255 || contentKeyEpoch - contentKeyMinEpoch > 31) throw new Error("Invalid content-key epoch range");
  const makeContentKeyEnvelopes = (args) => Array.from({length: contentKeyEpoch-contentKeyMinEpoch+1},(_,i)=>makeContentKeyEnvelope({...args,keyEpoch:contentKeyMinEpoch+i}));
  const rate = new Map();
  const clientIp = (req) => {
    if (trustProxy) {
      const forwarded=String(req.headers["x-forwarded-for"]??"").split(",")[0].trim();
      if (forwarded) return forwarded;
      const real=String(req.headers["x-real-ip"]??"").trim();
      if (real) return real;
    }
    return req.socket.remoteAddress ?? "unknown";
  };
  const allow = (key, limit) => {
    const now = Date.now(); const windowMs = 60_000;
    // Bound attacker-controlled limiter keys; stale IP/device buckets are disposable.
    if (rate.size > 10_000) for (const [bucket,value] of rate) if (now-value.start > windowMs*2) rate.delete(bucket);
    const item = rate.get(key) ?? { start: now, count: 0 };
    if (now - item.start > windowMs) { item.start = now; item.count = 0; }
    item.count += 1; rate.set(key, item);
    return item.count <= limit;
  };
  const isHttps = (req) => {
    if (!requireHttps) return true;
    if (req.socket.encrypted) return true;
    if (trustProxy && String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim().toLowerCase() === "https") return true;
    return false;
  };

  return async function handler(req, res) {
    try {
      const ip=clientIp(req);
      if (!allow(`ip:${ip}`, 600)) return fail(res, 429, "RATE_LIMITED", "عدد محاولات كبير من هذا العنوان؛ حاول لاحقًا");
      if (!isHttps(req)) return fail(res, 426, "HTTPS_REQUIRED", "خدمة الترخيص تتطلب HTTPS");
      if (req.method === "GET" && req.url === "/health") return json(res, 200, { ok: true, protocolVersion: SECURITY_PROTOCOL_VERSION });
      if (req.method !== "POST") return fail(res, 404, "NOT_FOUND", "المسار غير موجود");
      const body = await readJson(req);
      const baseError = validateBase(body, minAppVersion);
      if (validFingerprint(body?.deviceFingerprint) && !allow(`device:${body.deviceFingerprint}`, 120)) return fail(res, 429, "RATE_LIMITED", "عدد محاولات كبير لهذا الجهاز؛ حاول لاحقًا");
      if (baseError) return fail(res, 400, "INVALID_REQUEST", baseError);

      if (req.url === "/v2/activate") {
        if (typeof body.licenseCode !== "string" || body.licenseCode.length < 8 || body.licenseCode.length > 512) return fail(res, 400, "INVALID_LICENSE_CODE", "كود الترخيص غير صالح");
        let row = store.getByCodeHash(licenseCodeHash(body.licenseCode));
        const unusable = assertUsable(row); if (unusable) return fail(res, unusable.status, unusable.code, unusable.message);
        const replacedPreviousDevice = Boolean(row.active_device_fingerprint && row.active_device_fingerprint !== body.deviceFingerprint);
        const deviceToken = randomToken(32);
        row = store.activateDevice({ licenseId: row.id, deviceFingerprint: body.deviceFingerprint, installId: body.installId, tokenHash: deviceTokenHash(deviceToken), replaceDevice: replacedPreviousDevice });
        const { lease } = makeLease({ privateKey, row, deviceFingerprint: body.deviceFingerprint, nonce: body.clientNonce, sessionSeconds });
        const contentKeyEnvelopes = makeContentKeyEnvelopes({ contentRootKey, deviceToken, clientNonce: body.clientNonce, licenseId: row.id, deviceFingerprint: body.deviceFingerprint, generation: Number(row.generation) });
        const contentKeyEnvelope = contentKeyEnvelopes.at(-1);
        return json(res, 200, { lease, deviceToken, replacedPreviousDevice, contentKeyEnvelope, contentKeyEnvelopes });
      }

      if (req.url === "/v2/session/start") {
        if (typeof body.deviceToken !== "string" || body.deviceToken.length < 16 || body.deviceToken.length > 8192) return fail(res, 400, "INVALID_DEVICE_TOKEN", "Device Token غير صالح");
        let row = store.getByDeviceTokenHash(deviceTokenHash(body.deviceToken));
        const unusable = assertUsable(row); if (unusable) return fail(res, unusable.status, unusable.code, unusable.message);
        if (row.active_device_fingerprint !== body.deviceFingerprint || row.active_install_id !== body.installId) return fail(res, 403, "DEVICE_MISMATCH", "الترخيص مفعل على جهاز مختلف");
        const newDeviceToken = randomToken(32);
        row = store.rotateDeviceToken({ licenseId: row.id, tokenHash: deviceTokenHash(newDeviceToken), deviceFingerprint: body.deviceFingerprint });
        const { lease } = makeLease({ privateKey, row, deviceFingerprint: body.deviceFingerprint, nonce: body.clientNonce, sessionSeconds });
        const contentKeyEnvelopes = makeContentKeyEnvelopes({ contentRootKey, deviceToken: newDeviceToken, clientNonce: body.clientNonce, licenseId: row.id, deviceFingerprint: body.deviceFingerprint, generation: Number(row.generation) });
        const contentKeyEnvelope = contentKeyEnvelopes.at(-1);
        return json(res, 200, { lease, deviceToken: newDeviceToken, replacedPreviousDevice: false, contentKeyEnvelope, contentKeyEnvelopes });
      }

      return fail(res, 404, "NOT_FOUND", "المسار غير موجود");
    } catch (error) {
      const status = Number(error?.statusCode) || 500;
      return fail(res, status, status === 500 ? "INTERNAL_ERROR" : "INVALID_REQUEST", status === 500 ? "حدث خطأ داخلي في خدمة الترخيص" : String(error.message));
    }
  };
}
