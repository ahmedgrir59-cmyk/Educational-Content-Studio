import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root=path.resolve(new URL('..',import.meta.url).pathname);
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const exists=(p)=>fs.existsSync(path.join(root,p));
const failures=[];const warnings=[];
const pass=(name)=>console.log(`PASS  ${name}`);
const fail=(name,detail='')=>{failures.push(name);console.log(`FAIL  ${name}${detail?` — ${detail}`:''}`)};
const warn=(name,detail='')=>{warnings.push(name);console.log(`WARN  ${name}${detail?` — ${detail}`:''}`)};

const pkg=JSON.parse(read('package.json'));
const tauri=JSON.parse(read('src-tauri/tauri.conf.json'));
const cargo=read('src-tauri/Cargo.toml');
const coreVersion=read('src/core/version.ts');
const runner=read('RUN_STUDIO.bat');
const cargoVersion=(cargo.match(/^version\s*=\s*"([^"]+)"/m)||[])[1];
const semantic=(String(pkg.version).match(/^(\d+\.\d+\.\d+)/)||[])[1];
const coreSemantic=(coreVersion.match(/ENGINE_VERSION\s*=\s*"(\d+\.\d+\.\d+)/)||[])[1];
if(semantic&&tauri.version===semantic&&cargoVersion===semantic&&coreSemantic===semantic&&runner.includes(`v${semantic}`))pass('Version metadata synchronized');else fail('Version metadata synchronized',JSON.stringify({package:pkg.version,tauri:tauri.version,cargo:cargoVersion,core:coreSemantic}));

const requiredNode=String(pkg?.engines?.node??'');
const requiredNpm=String(pkg?.engines?.npm??'');
const packageManager=String(pkg?.packageManager??'');
if(requiredNode.includes('22.5')&&requiredNpm.includes('10')&&packageManager.startsWith('npm@10.'))pass('Release Node/npm toolchain pinned');else fail('Release Node/npm toolchain pinned',JSON.stringify({node:requiredNode,npm:requiredNpm,packageManager}));
if(exists('package-lock.json'))pass('package-lock.json exists');else fail('package-lock.json exists','Run GENERATE_RELEASE_LOCKS_WINDOWS.bat on the release build machine.');
if(exists('license-service/package-lock.json'))pass('license-service package-lock.json exists');else fail('license-service package-lock.json exists','Generate the service lockfile with the release lock script.');
if(exists('src-tauri/Cargo.lock'))pass('Cargo.lock exists');else fail('Cargo.lock exists','Run GENERATE_RELEASE_LOCKS_WINDOWS.bat with Rust/Cargo installed.');

const sec=read('src-tauri/src/security.rs');
const lib=read('src-tauri/src/lib.rs');
const c2=read('src-tauri/src/container_v2.rs');
const gate=read('src/desktop/securityGate.ts');
const editor=read('src/editor/main.ts');
if(/#\[cfg\(not\(debug_assertions\)\)\]\s*fn debug_bypass_enabled\(\) -> bool \{ false \}/s.test(sec))pass('Release debug security bypass fails closed');else fail('Release debug security bypass fails closed');
if(/await initializeDesktopSecurityGate\(\);[\s\S]{0,200}editorUnlocked=true/.test(editor)&&/if\(!editorUnlocked && isDesktopRuntime\(\)\)return/.test(editor))pass('Editor is gated behind valid desktop session');else fail('Editor is gated behind valid desktop session');
if(/setInterval\([\s\S]*getSecurityStatus/.test(gate)&&/hardLock/.test(gate))pass('Session-expiry watchdog present');else fail('Session-expiry watchdog present');
if(/cleanup_native_import_cache_internal/.test(lib)&&/\.setup\(\|app\|/.test(lib))pass('Stale plaintext native cache cleanup at startup');else fail('Stale plaintext native cache cleanup at startup');
if(/MAX_NATIVE_CACHE_BYTES/.test(lib)&&/ensure_native_cache_budget/.test(lib)&&/native_release_zip\(app: AppHandle/.test(lib))pass('Native plaintext cache bounded + releasable');else fail('Native plaintext cache bounded + releasable');
if(/ECSBND2/.test(c2)&&/CHUNK_SIZE:usize=4\*1024\*1024/.test(c2)&&/verify_bundle/.test(c2))pass('Chunked ECS Bundle v2 + pre-replace verification');else fail('Chunked ECS Bundle v2 + pre-replace verification');
if(/MAX_TOTAL_ASSET_BYTES:u64=12\*1024\*1024\*1024/.test(c2))pass('ECS Bundle runtime cache budget aligned');else fail('ECS Bundle runtime cache budget aligned');
if(/MAX_ZIP_ENTRIES/.test(lib)&&/MAX_ZIP_UNCOMPRESSED_BYTES/.test(lib)&&/MAX_ZIP_COMPRESSION_RATIO/.test(lib))pass('Native ZIP resource budgets');else fail('Native ZIP resource budgets');
if(/MAX_BROWSER_ZIP_BYTES/.test(read('src/import/zipReader.ts'))&&/MAX_BROWSER_ZIP_ENTRIES/.test(read('src/import/zipReader.ts'))&&/MAX_COMPRESSION_RATIO/.test(read('src/import/zipReader.ts')))pass('Web ZIP resource budgets');else fail('Web ZIP resource budgets');
if(/SHOW_LIMITS/.test(read('src/runtime/publishedShow.ts'))&&/assertPublishedShowSafety/.test(read('src/runtime/publishedShow.ts')))pass('Published show structural resource limits');else fail('Published show structural resource limits');
if(/SLIDE_SIDEBAR_WINDOW_SIZE\s*=\s*120/.test(editor)&&/slidesSidebarWindowHtml/.test(editor))pass('Large-project slide sidebar is DOM-bounded');else fail('Large-project slide sidebar is DOM-bounded');
if(/deriveContentEpochKey/.test(read('license-service/src/crypto.mjs'))&&/key_epoch/.test(sec)&&/key_epoch/.test(c2))pass('Versioned content capability epochs');else fail('Versioned content capability epochs');

const scope=tauri?.app?.security?.assetProtocol?.scope??[];
if(scope.length===1&&scope[0]==='$APPLOCALDATA/native-import-cache/**')pass('Tauri asset protocol scope least-privilege');else fail('Tauri asset protocol scope least-privilege',JSON.stringify(scope));
const frontendDist=String(tauri?.build?.frontendDist??'');const bundleResources=JSON.stringify(tauri?.bundle?.resources??[]);
if(frontendDist==='../dist'&&!/license-service|tests|docs|secrets/i.test(bundleResources))pass('Commercial Tauri bundle excludes service/tests/docs resources');else fail('Commercial Tauri bundle excludes service/tests/docs resources',bundleResources);
const csp=String(tauri?.app?.security?.csp??'');
if(!csp.includes('127.0.0.1:4173')&&!csp.includes('localhost:4173'))pass('Production CSP has no dev-server origin');else fail('Production CSP has no dev-server origin');

const sensitivePatterns=[/BEGIN PRIVATE KEY/,/ECS_LICENSE_PRIVATE_KEY_FILE/,/content-root-key\.b64/];
const clientText=[lib,sec,c2,read('src/desktop/bridge.ts'),read('src/editor/main.ts')].join('\n');
if(!sensitivePatterns.some(r=>r.test(clientText)))pass('No server private/root secret marker in client sources');else fail('No server private/root secret marker in client sources');
const secretsDir=path.join(root,'license-service','secrets');
if(!fs.existsSync(secretsDir)||!fs.readdirSync(secretsDir).some(n=>/private|root-key/i.test(n)))pass('No generated server secrets in source package');else fail('No generated server secrets in source package');

const maps=[];function walk(dir){for(const ent of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,ent.name);if(ent.isDirectory()){if(!['node_modules','.git','target'].includes(ent.name))walk(p);}else if(ent.name.endsWith('.map'))maps.push(path.relative(root,p));}}
if(exists('dist'))walk(path.join(root,'dist'));
if(maps.length===0)pass('No source maps in compiled UI');else fail('No source maps in compiled UI',maps.join(','));

// Security integrity manifests must verify current files when present.
for(const manifestName of ['SECURITY_SHA256.txt','SECURITY_V2_SHA256.txt']){
  if(!exists(manifestName)){warn(`${manifestName} missing`);continue;}
  let ok=true;for(const line of read(manifestName).split(/\r?\n/).filter(Boolean)){const m=line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);if(!m)continue;const file=path.join(root,m[2]);if(!fs.existsSync(file)){ok=false;break;}const actual=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');if(actual.toLowerCase()!==m[1].toLowerCase()){ok=false;break;}}
  if(ok)pass(`${manifestName} current`);else fail(`${manifestName} current`);
}

console.log(`\nRelease gate: ${failures.length?`BLOCKED (${failures.length} failure${failures.length===1?'':'s'})`:'PASS'}${warnings.length?`, ${warnings.length} warning(s)`:''}`);
if(failures.length)process.exit(1);
