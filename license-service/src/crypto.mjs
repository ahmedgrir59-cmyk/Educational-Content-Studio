import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  sign,
  hkdfSync,
  createCipheriv,
} from "node:crypto";
import fs from "node:fs";

export const SECURITY_PROTOCOL_VERSION = 2;
export const LEASE_PREFIX = "ECSL2";
export const ENVELOPE_ALGORITHM = "A256GCM-HKDF-SHA256";
export const ENVELOPE_INFO = Buffer.from("ecs-session-content-key-envelope-v1", "utf8");
export const CONTENT_EPOCH_INFO = Buffer.from("ecs-content-capability-epoch-v1", "utf8");

export function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

export function fromB64url(input) {
  return Buffer.from(input, "base64url");
}

export function sha256Hex(input) {
  return createHash("sha256").update(input).digest("hex");
}

export function randomToken(bytes = 32) {
  return b64url(randomBytes(bytes));
}

export function normalizeLicenseCode(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

export function licenseCodeHash(value) {
  return sha256Hex(Buffer.from(`ecs-license-code-v1\0${normalizeLicenseCode(value)}`, "utf8"));
}

export function deviceTokenHash(value) {
  return sha256Hex(Buffer.from(`ecs-device-token-v1\0${String(value ?? "")}`, "utf8"));
}

export function loadPrivateKey(filePath) {
  return createPrivateKey(fs.readFileSync(filePath));
}

export function loadContentRootKey(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").trim();
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("ECS content root key must decode to exactly 32 bytes");
  return key;
}


export function deriveContentEpochKey(contentRootKey, keyEpoch = 1) {
  const epoch=Number(keyEpoch);
  if(!Number.isInteger(epoch)||epoch<1||epoch>255)throw new Error("Content key epoch must be an integer from 1 to 255");
  return Buffer.from(hkdfSync(
    "sha256",
    contentRootKey,
    Buffer.from(`ecs-content-epoch-${epoch}`, "utf8"),
    CONTENT_EPOCH_INFO,
    32,
  ));
}

export function rawEd25519PublicKeyB64(privateKey) {
  const spki = createPublicKey(privateKey).export({ type: "spki", format: "der" });
  // Ed25519 SPKI DER ends with the raw 32-byte public key.
  if (spki.length < 32) throw new Error("Invalid Ed25519 public key DER");
  return spki.subarray(spki.length - 32).toString("base64");
}

export function signLease(privateKey, claims) {
  const payload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  const signedText = `${LEASE_PREFIX}.${payload}`;
  const signature = sign(null, Buffer.from(signedText, "utf8"), privateKey);
  return `${signedText}.${signature.toString("base64url")}`;
}

export function makeContentKeyEnvelope({ contentRootKey, keyEpoch = 1, deviceToken, clientNonce, licenseId, deviceFingerprint, generation }) {
  if (!deviceToken || !clientNonce) throw new Error("Missing envelope inputs");
  const contentEpochKey = deriveContentEpochKey(contentRootKey, keyEpoch);
  const wrappingKey = Buffer.from(hkdfSync(
    "sha256",
    Buffer.from(deviceToken, "utf8"),
    Buffer.from(clientNonce, "utf8"),
    ENVELOPE_INFO,
    32,
  ));
  const nonce = randomBytes(12);
  const aad = Buffer.from(`ECSCE1|${licenseId}|${deviceFingerprint}|${generation}|${clientNonce}`, "utf8");
  const cipher = createCipheriv("aes-256-gcm", wrappingKey, nonce);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(contentEpochKey), cipher.final()]);
  contentEpochKey.fill(0);
  const tag = cipher.getAuthTag();
  wrappingKey.fill(0);
  return {
    protocolVersion: 1,
    algorithm: ENVELOPE_ALGORITHM,
    keyEpoch: Number(keyEpoch),
    nonce: nonce.toString("base64url"),
    ciphertext: ciphertext.toString("base64url"),
    tag: tag.toString("base64url"),
  };
}
