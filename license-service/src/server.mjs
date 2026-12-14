import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LicenseStore } from "./store.mjs";
import { loadPrivateKey, loadContentRootKey, rawEd25519PublicKeyB64 } from "./crypto.mjs";
import { createLicenseApp } from "./app.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const env = process.env.ECS_ENV ?? "production";
const isDev = env === "development" || env === "test";
const privateKeyFile = process.env.ECS_LICENSE_PRIVATE_KEY_FILE;
const contentKeyFile = process.env.ECS_CONTENT_ROOT_KEY_FILE;
if (!privateKeyFile || !contentKeyFile) {
  console.error("Missing ECS_LICENSE_PRIVATE_KEY_FILE or ECS_CONTENT_ROOT_KEY_FILE");
  process.exit(2);
}
const dbPath = process.env.ECS_LICENSE_DB ?? path.join(root, "data", "licenses.sqlite");
const host = process.env.ECS_LICENSE_HOST ?? "127.0.0.1";
const port = Number(process.env.ECS_LICENSE_PORT ?? 8787);
const privateKey = loadPrivateKey(privateKeyFile);
const contentRootKey = loadContentRootKey(contentKeyFile);
const store = new LicenseStore(dbPath);
const trustProxy = process.env.ECS_TRUST_PROXY === "1";
const minAppVersion = process.env.ECS_MIN_APP_VERSION ?? "1.15.5";
const contentKeyMinEpoch = Number(process.env.ECS_CONTENT_KEY_MIN_EPOCH ?? 1);
if (!Number.isInteger(contentKeyMinEpoch) || contentKeyMinEpoch < 1 || contentKeyMinEpoch > 255) { console.error("ECS_CONTENT_KEY_MIN_EPOCH must be 1..255"); process.exit(2); }
const contentKeyEpoch = Number(process.env.ECS_CONTENT_KEY_EPOCH ?? 1);
if (!Number.isInteger(contentKeyEpoch) || contentKeyEpoch < contentKeyMinEpoch || contentKeyEpoch > 255 || contentKeyEpoch-contentKeyMinEpoch>31) { console.error("ECS_CONTENT_KEY_EPOCH must be >= min epoch and retain at most 32 epochs"); process.exit(2); }
const handler = createLicenseApp({ store, privateKey, contentRootKey, contentKeyEpoch,contentKeyMinEpoch, requireHttps: !isDev, trustProxy, minAppVersion });
const server = http.createServer(handler);
server.listen(port, host, () => {
  console.log(`ECS License Service v2 listening on ${host}:${port} (${env})`);
  console.log(`Client public key (base64 raw Ed25519): ${rawEd25519PublicKeyB64(privateKey)}`);
  if (isDev) console.log("Development mode: HTTP is allowed locally. Production requires HTTPS/reverse proxy.");
});
function stop() { server.close(() => { store.close(); process.exit(0); }); }
process.on("SIGINT", stop); process.on("SIGTERM", stop);
