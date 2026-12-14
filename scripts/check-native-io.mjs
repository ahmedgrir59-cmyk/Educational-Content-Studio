import { access, readFile } from "node:fs/promises";
import assert from "node:assert/strict";

for (const path of [
  "src-tauri/src/lib.rs",
  "src-tauri/Cargo.toml",
  "src-tauri/tauri.conf.json",
  "src/desktop/bridge.ts",
  "src/import/nativeZipArchive.ts",
  "src/import/packageImporter.ts",
]) await access(path);

const rust=await readFile("src-tauri/src/lib.rs","utf8");
for(const marker of [
  "native_pick_import_file",
  "native_open_zip",
  "native_zip_read_text",
  "native_zip_materialize_entry",
  "safe_relative",
  "app_local_data_dir",
]) assert.match(rust,new RegExp(marker));
assert.match(rust,/native_file_system:\s*true/);
assert.match(rust,/native_zip_import:\s*true/);
assert.match(rust,/encrypted_project_containers:\s*true/);
assert.match(rust,/licensing:\s*true/);assert.match(rust,/session_entitlements:\s*true/);
assert.doesNotMatch(rust,/fn\s+read_arbitrary_path/i);

const cargo=await readFile("src-tauri/Cargo.toml","utf8");
assert.match(cargo,/zip\s*=\s*\{/);
assert.match(cargo,/rfd\s*=/);

const config=JSON.parse(await readFile("src-tauri/tauri.conf.json","utf8"));
assert.equal(config.app.withGlobalTauri,true);
assert.equal(config.app.security.assetProtocol.enable,true);
assert.ok(config.app.security.assetProtocol.scope.some(v=>v.includes("APPLOCALDATA")));

const bridge=await readFile("src/desktop/bridge.ts","utf8");
assert.match(bridge,/pickNativeImportFile/);
assert.match(bridge,/nativeFileUrl/);
assert.match(bridge,/native_open_zip/);

const archive=await readFile("src/import/nativeZipArchive.ts","utf8");
assert.match(archive,/Binary payloads should stay out of the WebView/);
assert.match(archive,/runtimeUrl/);

const importer=await readFile("src/import/packageImporter.ts","utf8");
assert.match(importer,/archive\.runtimeUrl/);
assert.match(importer,/runtimeUrl:native\.url/);

console.log("Native filesystem + ZIP static contract: PASS");
