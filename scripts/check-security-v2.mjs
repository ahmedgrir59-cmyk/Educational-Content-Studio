import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
const root=resolve(new URL("..",import.meta.url).pathname);
const lib=readFileSync(join(root,"src-tauri/src/lib.rs"),"utf8");
const sec=readFileSync(join(root,"src-tauri/src/security.rs"),"utf8");
const cont=readFileSync(join(root,"src-tauri/src/container.rs"),"utf8");
const bridge=readFileSync(join(root,"src/desktop/bridge.ts"),"utf8");
const serviceCrypto=readFileSync(join(root,"license-service/src/crypto.mjs"),"utf8");
const serviceApp=readFileSync(join(root,"license-service/src/app.mjs"),"utf8");
const store=readFileSync(join(root,"license-service/src/store.mjs"),"utf8");
const cargo=readFileSync(join(root,"src-tauri/Cargo.toml"),"utf8");
const allClient=lib+sec+cont+bridge;
const checks=[
 ["Security protocol v2",/SECURITY_PROTOCOL_VERSION:\s*u32\s*=\s*2/.test(sec)],
 ["Lease prefix v2",/prefix != "ECSL2"/.test(sec)&&/ECSL2\.\{payload_b64\}/.test(sec)],
 ["Session max 12h",/MAX_SESSION_SECONDS:\s*i64\s*=\s*12\s*\*\s*60\s*\*\s*60/.test(sec)],
 ["Production URL and public key build-time only",/option_env!\("ECS_LICENSE_SERVER_URL"\)/.test(sec)&&/option_env!\("ECS_LICENSE_PUBLIC_KEY_B64"\)/.test(sec)],
 ["Production HTTPS enforced; HTTP escape is debug-only localhost",/fn allow_http_localhost/.test(sec)&&/cfg\(not\(debug_assertions\)\)[\s\S]*allow_http_localhost\(\) -> bool \{ false \}/.test(sec)&&/خدمة الترخيص الإنتاجية يجب أن تستخدم HTTPS/.test(sec)],
 ["Ed25519 lease verification",/VerifyingKey/.test(sec)&&/\.verify\(/.test(sec)],
 ["Device + nonce replay checks",/claims\.device_fingerprint\s*!=\s*expected_device/.test(sec)&&/claims\.nonce\s*!=\s*expected_nonce/.test(sec)],
 ["Device token in OS credential store",/keyring::Entry/.test(sec)&&/DEVICE_TOKEN_ACCOUNT/.test(sec)],
 ["Session content capability keyring is memory-only Zeroizing",/key:\s*Zeroizing<Vec<u8>>/.test(sec)&&/content_capabilities:\s*Vec<ContentCapability>/.test(sec)&&/session:\s*Mutex<Option<VerifiedSession>>/.test(sec)],
 ["Content capability envelope uses HKDF + AES-GCM",/Hkdf::<Sha256>/.test(sec)&&/Aes256Gcm/.test(sec)&&/ECSCE1/.test(sec)],
 ["Content root key never leaves service; epoch keys derived server-side",/deriveContentEpochKey/.test(serviceCrypto)&&/contentKeyEnvelopes/.test(serviceApp)&&/session_content_key_for_epoch/.test(sec)],
 ["Encrypted project containers enabled",/encrypted_project_containers:\s*true/.test(lib)],
 ["ECS container is not ZIP and has custom magic",/ECSBIN1/.test(cont)&&/MAGIC:\s*\[u8;\s*8\]/.test(cont)],
 ["Per-file random key",/file_key/.test(cont)&&/OsRng\.fill_bytes\(file_key/.test(cont)],
 ["Authenticated encryption detects tamper",/Aes256Gcm/.test(cont)&&/Payload \{ msg: sealed, aad: aad_bytes \}/.test(cont)],
 ["Atomic write with last-good rollback",/ecs-last-good/.test(cont)&&/sync_all/.test(cont)&&/fs::rename/.test(cont)],
 ["Open/save commands require native capabilities",/Capability::OpenProject/.test(lib)&&/Capability::SaveProject/.test(lib)&&/native_open_ecs_project/.test(lib)&&/native_save_ecs_project/.test(lib)],
 ["No raw private key marker in desktop client",!/BEGIN PRIVATE KEY|ECS_LICENSE_PRIVATE_KEY_FILE|content-root-key\.b64/.test(allClient)],
 ["Debug bypass fails closed in release",/#\[cfg\(not\(debug_assertions\)\)\][\s\S]*fn debug_bypass_enabled\(\) -> bool \{ false \}/.test(sec)],
 ["Service hashes license codes",/licenseCodeHash/.test(serviceApp)&&/code_hash/.test(store)],
 ["Service hashes and rotates device tokens",/deviceTokenHash/.test(serviceApp)&&/rotateDeviceToken/.test(serviceApp)],
 ["Service replaces device by generation increment",/replaceDevice/.test(serviceApp)&&/generation/.test(store)],
 ["Service signs leases with Ed25519",/signLease/.test(serviceApp)&&/sign\(null/.test(serviceCrypto)],
 ["Service content key comes from external secret file",/loadContentRootKey/.test(serviceCrypto)&&!/contentRootKey\s*=\s*Buffer\.from\(["']/.test(serviceApp)],
 ["No HTTP admin API",!/\/admin|\/v2\/license\/create|\/v2\/revoke/.test(serviceApp)],
 ["Rust crypto deps declared",/aes-gcm/.test(cargo)&&/hkdf/.test(cargo)&&/ed25519-dalek/.test(cargo)&&/keyring/.test(cargo)],
 ["Bridge protocol v5",/DESKTOP_BRIDGE_PROTOCOL:\s*u32\s*=\s*5/.test(lib)],
];
let failed=0;for(const [name,ok] of checks){console.log(`${ok?"PASS":"FAIL"}  ${name}`);if(!ok)failed++;}
const secrets=join(root,"license-service/secrets");
if(existsSync(secrets)&&readdirSync(secrets).some(f=>/private|root-key/i.test(f))){console.log("FAIL  No generated server secrets packaged");failed++;}else console.log("PASS  No generated server secrets packaged");
console.log(`\nSecurity v2 checks: ${checks.length+1-failed}/${checks.length+1} PASS`);if(failed)process.exit(1);
