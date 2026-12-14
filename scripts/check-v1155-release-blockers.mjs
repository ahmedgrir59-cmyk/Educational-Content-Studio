import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {makeProject,makeSlide} from '../dist/src/core/factory.js';
import {createCommandPlan,reviewCommandPlan} from '../dist/src/core/commandApi.js';

const text=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const checks=[];const check=(name,ok,detail='')=>{checks.push({name,ok});console.log(`${ok?'PASS':'FAIL'}  ${name}${detail?` — ${detail}`:''}`)};
const pkg=JSON.parse(text('package.json')),tauri=JSON.parse(text('src-tauri/tauri.conf.json'));
const publishedShow=text('src/runtime/publishedShow.ts'),runtimeAssetUrls=text('src/core/runtimeAssetUrls.ts');
const cargo=text('src-tauri/Cargo.toml'),version=text('src/core/version.ts'),lib=text('src-tauri/src/lib.rs'),sec=text('src-tauri/src/security.rs'),c2=text('src-tauri/src/container_v2.rs'),rec=text('src-tauri/src/recovery.rs'),editor=text('src/editor/main.ts'),api=text('src/core/commandApi.ts'),service=text('license-service/src/app.mjs'),crypto=text('license-service/src/crypto.mjs'),projectFormat=text('src/core/projectFormat.ts'),health=text('src/core/healthCheck.ts'),zip=text('src/import/zipReader.ts'),packageImporter=text('src/import/packageImporter.ts'),gate=text('src/desktop/securityGate.ts'),buildBat=text('BUILD_SECURED_DESKTOP_WINDOWS.bat');
check('v1.15.5 version synchronized',pkg.version.startsWith('1.15.5')&&tauri.version==='1.15.5'&&/version\s*=\s*"1\.15\.5"/.test(cargo)&&/1\.15\.5-release-blockers-memory-architecture/.test(version)&&/v1\.15\.5/.test(text('RUN_STUDIO.bat')));
check('Command review uses one working clone + in-place commands',/let working=clone\(project\)/.test(api)&&/applyCommandInPlace\(working/.test(api)&&!/applyCommand\(working/.test(api));
check('Editor command reviews do not retain projected full project',/includeProjectedProject:false/.test(editor));
check('Web media has hard budget + large-waveform skip',/WEB_MEDIA_MAX_BYTES=64\*1024\*1024/.test(editor)&&/file\.size>24\*1024\*1024/.test(editor));
check('Web media metadata and Base64 run sequentially',/const meta=await mediaAssetMetadata\(file,kind\);\s*const dataUrl=await fileToDataUrl\(file\)/.test(editor)&&/const meta=await mediaAssetMetadata\(file,"audio"\);\s*const dataUrl=await fileToDataUrl\(file\)/.test(editor));
check('Web exact media prefers transient Blob URLs and revokes them',/createTransientAssetUrlFromDataUrl/.test(editor)&&/pruneTransientAssetUrls/.test(editor)&&/URL\.revokeObjectURL/.test(runtimeAssetUrls)&&/runtimeUrl\?\.startsWith\("blob:"\)/.test(projectFormat));
check('Desktop media picker avoids JS Base64',/native_pick_media_asset/.test(lib)&&/pickNativeMediaAsset/.test(editor)&&/nativeCachePath/.test(editor));
check('Native ZIP has count/aggregate/ratio budgets',/MAX_ZIP_ENTRIES/.test(lib)&&/MAX_ZIP_UNCOMPRESSED_BYTES/.test(lib)&&/MAX_ZIP_COMPRESSION_RATIO/.test(lib));
check('Web ZIP has conservative browser budgets',/file\.size>192\*1024\*1024/.test(packageImporter)&&/MAX_BROWSER_ZIP_BYTES=192\*1024\*1024/.test(zip)&&/MAX_BROWSER_UNCOMPRESSED_BYTES=512\*1024\*1024/.test(zip)&&/MAX_BROWSER_ENTRY_BYTES=64\*1024\*1024/.test(zip)&&/MAX_COMPRESSION_RATIO/.test(zip));
check('Web ZIP rejects traversal/alias entries and verifies output length',/unsafeArchivePath/.test(zip)&&/normalizedNames/.test(zip)&&/output\.byteLength!==entry\.uncompressedSize/.test(zip));
check('Web package import caps embedded asset memory',/WEB_PACKAGE_ASSET_MAX_BYTES=64\*1024\*1024/.test(packageImporter)&&/WEB_PACKAGE_EMBEDDED_TOTAL_BYTES=256\*1024\*1024/.test(packageImporter)&&/WEB_PACKAGE_HTML_MAX_BYTES=24\*1024\*1024/.test(packageImporter));
check('Exact package references store asset tokens instead of repeated Base64',/reference media tokenized/.test(packageImporter)&&/ecs-asset:\/\//.test(packageImporter)&&!/reference media hydrated/.test(packageImporter));
check('Recovery append accounts every record in same batch',/current_size\s*=\s*current_size\.saturating_add\(record_size\)/.test(rec));
check('Undo/redo recovery baseline is debounced',/recoveryCheckpointTimer/.test(editor)&&/window\.setTimeout\(run,650\)/.test(editor));
check('Save-slide Web drafts have read/restore path',/readWebSlideDrafts/.test(editor)&&/restoreWebSlideDrafts/.test(editor)&&/slideDrafts/.test(editor));
check('Editor bootstrap waits for security session',/await initializeDesktopSecurityGate\(\);[\s\S]{0,150}editorUnlocked=true/.test(editor));
check('Session watchdog hard-locks editor',/setInterval\([\s\S]*getSecurityStatus/.test(gate)&&/hardLock/.test(gate)&&/ecs:security-lock/.test(gate));
check('Invalid session/startup clears native plaintext cache',/cleanup_native_import_cache_internal/.test(lib)&&/if !status\.session_valid/.test(lib)&&/\.setup\(\|app\|/.test(lib));
check('Native plaintext cache has aggregate budget + ZIP release cleanup',/MAX_NATIVE_CACHE_BYTES/.test(lib)&&/ensure_native_cache_budget/.test(lib)&&/native_release_zip\(app: AppHandle/.test(lib)&&/remove_dir_all\(&root\)/.test(lib));
check('Large slide projects bound sidebar DOM',/SLIDE_SIDEBAR_WINDOW_SIZE\s*=\s*120/.test(editor)&&/slidesSidebarWindowHtml/.test(editor)&&/slides-page-next/.test(editor));
check('Content root stays server-side; session receives epoch keyring',/deriveContentEpochKey/.test(crypto)&&/contentKeyEnvelopes/.test(service)&&/content_capabilities: Vec<ContentCapability>/.test(sec)&&/session_content_key_for_epoch/.test(sec));
check('License service enforces app/bridge compatibility',/SUPPORTED_BRIDGE_PROTOCOL\s*=\s*5/.test(service)&&/minAppVersion/.test(service)&&/compareVersions/.test(service));
check('License limiter separates proxy/IP and device',/trustProxy/.test(service)&&/ip:\$\{ip\}/.test(service)&&/device:\$\{body\.deviceFingerprint\}/.test(service));
check('ECS Bundle v2 streams media in bounded chunks',/ECSBND2/.test(c2)&&/CHUNK_SIZE:usize=4\*1024\*1024/.test(c2)&&/read_source_chunk/.test(c2)&&/verify_bundle/.test(c2));
check('ECS Bundle total assets align with 12GB runtime cache budget',/MAX_TOTAL_ASSET_BYTES:u64=12\*1024\*1024\*1024/.test(c2));
check('Bundle v2 authenticates temp before replacing last-good',/verify_bundle\(&temp/.test(c2)&&/ecs-last-good/.test(c2));
check('Bundle v2 prevents asset-id path traversal',/format!\("\{:\\?06\}"/.test(c2)||/format!\("\{:06\}"/.test(c2));
check('Project parser enforces structural resource limits',/PROJECT_LIMITS/.test(projectFormat)&&/slides:5000/.test(projectFormat)&&/elementsPerSlide:5000/.test(projectFormat)&&/assets:20000/.test(projectFormat));
check('Published show parser enforces structural resource limits',/SHOW_LIMITS/.test(publishedShow)&&/assertPublishedShowSafety/.test(publishedShow)&&/interactionStates: 2000/.test(publishedShow));
check('Reusable component IDs are checked only within component scope',/const local=new Set<string>/.test(health)&&/template-local by design/.test(health));
check('Tauri asset scope narrowed to native import cache only',(tauri.app?.security?.assetProtocol?.scope??[]).length===1&&(tauri.app.security.assetProtocol.scope[0]==='$APPLOCALDATA/native-import-cache/**'));
check('Production CSP excludes local dev origin',!String(tauri.app?.security?.csp??'').includes('127.0.0.1:4173'));
check('Secured Windows build invokes unified release verification',/npm run release:verify/.test(buildBat)&&/release-verify\.mjs/.test(text('package.json')));
check('Unified release verification includes strict v1.15.5 stress',/v1155:stress/.test(text('scripts/release-verify.mjs'))&&/check-v1155-strict-stress\.mjs/.test(text('package.json')));
check('Release gate requires app/service npm locks and Cargo lock',/package-lock\.json/.test(text('scripts/release-gate.mjs'))&&/license-service\/package-lock\.json/.test(text('scripts/release-gate.mjs'))&&/Cargo\.lock/.test(text('scripts/release-gate.mjs')));
check('Windows build is reproducible-lockfile-first',/npm ci/.test(buildBat)&&/cargo metadata --locked/.test(buildBat)&&/GENERATE_RELEASE_LOCKS_WINDOWS/.test(buildBat));
check('Old Base64 native full-save helper removed',!/portable_json_with_embedded_native_assets/.test(lib));

// Regression micro-benchmark: many reviewed commands on a non-trivial project must use one projected clone.
const p=makeProject('plan stress');for(let i=1;i<90;i++)p.slides.push(makeSlide(`S${i+1}`));for(const slide of p.slides){for(let i=0;i<16;i++)slide.elements.push({id:`e-${slide.id}-${i}`,type:'Text',name:'x',rect:{x:0,y:0,width:300,height:80},rotation:0,opacity:1,zIndex:i,locked:false,visible:true,text:'x'.repeat(3000),fontFamily:'Cairo',fontSize:30,fontWeight:400,color:'#fff',align:'right',lineHeight:1.2,autoFit:false});}
const cmds=p.slides.slice(0,80).map((slide,i)=>({type:'slide.rename',slideId:slide.id,name:`R${i}`}));const plan=createCommandPlan(p,'stress',cmds);const before=process.memoryUsage().heapUsed,t0=performance.now();const review=reviewCommandPlan(p,plan,{includeProjectedProject:false});const elapsed=performance.now()-t0,delta=process.memoryUsage().heapUsed-before;
check('80-command review stays bounded and valid',review.valid&&review.projectedProject===undefined&&elapsed<5000,`${elapsed.toFixed(1)}ms / ${(delta/1024/1024).toFixed(1)} MB heap delta`);

const passed=checks.filter(c=>c.ok).length;console.log(`\nv1.15.5 release blockers: ${passed}/${checks.length} PASS`);if(passed!==checks.length)process.exit(1);
