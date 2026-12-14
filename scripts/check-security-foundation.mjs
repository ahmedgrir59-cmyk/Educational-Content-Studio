import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const lib = readFileSync(resolve(root,"src-tauri/src/lib.rs"),"utf8");
const sec = readFileSync(resolve(root,"src-tauri/src/security.rs"),"utf8");
const bridge = readFileSync(resolve(root,"src/desktop/security.ts"),"utf8");
const cargo = readFileSync(resolve(root,"src-tauri/Cargo.toml"),"utf8");

const checks = [
  ["Security protocol v2", /SECURITY_PROTOCOL_VERSION:\s*u32\s*=\s*2/.test(sec)],
  ["Session lease max 12h", /MAX_SESSION_SECONDS:\s*i64\s*=\s*12\s*\*\s*60\s*\*\s*60/.test(sec)],
  ["Production server configured at build time", /option_env!\("ECS_LICENSE_SERVER_URL"\)/.test(sec)],
  ["Production public key configured at build time", /option_env!\("ECS_LICENSE_PUBLIC_KEY_B64"\)/.test(sec)],
  ["Ed25519 verification", /VerifyingKey/.test(sec) && /\.verify\(/.test(sec)],
  ["Nonce replay protection", /claims\.nonce\s*!=\s*expected_nonce/.test(sec)],
  ["Device-bound lease", /claims\.device_fingerprint\s*!=\s*expected_device/.test(sec)],
  ["HTTPS-only licensing client", /https_only\(!allow_http\)/.test(sec)],
  ["OS credential store for device token", /keyring::Entry/.test(sec) && /DEVICE_TOKEN_ACCOUNT/.test(sec)],
  ["Device fingerprint includes OS machine identity", /machine_uid::get/.test(sec) && /Sha256/.test(sec)],
  ["Session stays in native memory", /session:\s*Mutex<Option<VerifiedSession>>/.test(sec)],
  ["Release build cannot enable debug bypass", /#\[cfg\(not\(debug_assertions\)\)\]\s*fn debug_bypass_enabled\(\) -> bool \{ false \}/s.test(sec)],
  ["Native import requires security capability", (lib.match(/Capability::Import/g)||[]).length >= 5],
  ["Unknown capabilities fail closed", /_ => return Err\("Capability غير معروفة"/.test(lib)],
  ["Encrypted containers enabled", /encrypted_project_containers:\s*true/.test(lib)],
  ["Licensing/session capabilities enabled", /licensing:\s*true/.test(lib) && /session_entitlements:\s*true/.test(lib)],
  ["Bridge protocol v5", /DESKTOP_BRIDGE_PROTOCOL:\s*u32\s*=\s*5/.test(lib)],
  ["UI only invokes native security commands", /security_require_capability/.test(bridge) && !/ed25519|private.?key/i.test(bridge)],
  ["Rust crypto/network deps declared", /ed25519-dalek/.test(cargo) && /reqwest/.test(cargo) && /keyring/.test(cargo)],
  ["No production private key marker in client", !/ECS_LICENSE_PRIVATE_KEY|BEGIN PRIVATE KEY|PRIVATE_KEY_B64/.test(lib+sec+bridge)],
];

let failed=0;
for(const [name,ok] of checks){ console.log(`${ok?"PASS":"FAIL"}  ${name}`); if(!ok)failed++; }
console.log(`\nSecurity foundation checks: ${checks.length-failed}/${checks.length} PASS`);
if(failed)process.exit(1);
