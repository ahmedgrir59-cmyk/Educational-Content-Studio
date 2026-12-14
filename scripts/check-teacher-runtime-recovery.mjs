import { readFileSync } from "node:fs";
const read=(p)=>readFileSync(new URL(`../${p}`,import.meta.url),"utf8");
const lib=read("src-tauri/src/lib.rs");
const sec=read("src-tauri/src/security.rs");
const rec=read("src-tauri/src/recovery.rs");
const bridge=read("src/desktop/bridge.ts");
const bundle=read("src-tauri/src/container_v2.rs");
const editor=read("src/editor/main.ts");
const runtime=read("src/runtime/teacherRuntime.ts");
const publish=read("src/runtime/publishedShow.ts");
const css=read("web/styles.css");
const checks=[
 ["Bridge protocol v5",/DESKTOP_BRIDGE_PROTOCOL:\s*u32\s*=\s*5/.test(lib)&&/DESKTOP_BRIDGE_PROTOCOL_VERSION\s*=\s*5/.test(read("src/core/version.ts"))],
 ["Teacher runtime capability enabled",/teacher_runtime:\s*true/.test(lib)],
 ["Encrypted show publish/open native commands registered",/native_publish_ecs_show/.test(lib)&&/native_open_ecs_show/.test(lib)&&/KIND_SHOW/.test(lib)],
 ["Show operations require Present capability",(lib.match(/Capability::Present/g)||[]).length>=2],
 ["Runtime-only compiler exists",/compilePublishedShow/.test(publish)&&/ecs-show/.test(publish)],
 ["Teacher runtime is mounted in app",/mountTeacherRuntime/.test(editor)&&/teacher-runtime-host/.test(css)&&/data-teacher-action/.test(runtime)],
 ["Exact legacy playback preserved",/prepareLegacyReferenceHtmlFromAssets/.test(runtime)&&/teacher-runtime-legacy/.test(runtime)],
 ["Native recovery commands registered",/native_recovery_reset_baseline/.test(lib)&&/native_recovery_append_batches/.test(lib)&&/native_recovery_load/.test(lib)&&/native_recovery_clear/.test(lib)],
 ["Recovery is encrypted with distinct container kinds",/KIND_RECOVERY_BASE/.test(read("src-tauri/src/container.rs"))&&/KIND_RECOVERY_LOG/.test(read("src-tauri/src/container.rs"))],
 ["Recovery key is device/session derived",/session_recovery_key/.test(sec)&&/device_fingerprint/.test(sec)&&/ecs-local-recovery-key-v1/.test(sec)],
 ["Recovery journal is append-only and fsyncs",/OpenOptions::new\(\)\.create\(true\)\.append\(true\)/.test(rec)&&/sync_data/.test(rec)],
 ["Clean baseline does not create false recovery prompt",/!journal\.exists\(\)\s*\|\|\s*fs::metadata\(&journal\)[\s\S]*len\(\)\s*==\s*0/.test(rec)],
 ["Recovery replays commands rather than plaintext snapshots per edit",/applyCommand\(recovered,command\)/.test(editor)&&/appendNativeRecoveryCommands/.test(editor)],
 ["Desktop recovery avoids IndexedDB path",/function queueRecoveryCommand\(command:StudioCommand\)\{[\s\S]*if\(!isDesktopRuntime\(\)\)\{queueWebRecoveryCommand\(command\);return;\}[\s\S]*if\(!nativeRecoveryReady\)return;/.test(editor)],
 ["No recovery localStorage",!/localStorage/.test(rec+sec)],
 ["Native full save externalizes media into encrypted ECS Bundle v2 chunks",/container_v2::save_bundle/.test(lib)&&/ECSBND2/.test(bundle)&&/CHUNK_SIZE:usize=4\*1024\*1024/.test(bundle)&&/obj\.remove\("nativeCachePath"\)/.test(bundle)],
 ["Published show strips waveform metadata",/delete next\.waveform/.test(publish)],
 ["Teacher controls include notes/answers/fullscreen",/ملاحظاتي/.test(runtime)&&/الإجابة/.test(runtime)&&/fullscreen/.test(runtime)],
];
let failed=0;for(const [name,ok] of checks){console.log(`${ok?"PASS":"FAIL"}  ${name}`);if(!ok)failed++;}
console.log(`\nTeacher runtime + recovery checks: ${checks.length-failed}/${checks.length} PASS`);if(failed)process.exit(1);
