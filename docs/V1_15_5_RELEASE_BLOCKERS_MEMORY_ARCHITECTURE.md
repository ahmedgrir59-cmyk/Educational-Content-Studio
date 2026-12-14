# v1.15.5 — Release Blockers & Memory Architecture

## الهدف

إغلاق موانع الإصدار التي كشفها Strict Audit لـ v1.15.4 قبل الانتقال إلى Windows EXE. هذه المرحلة لا تدّعي إضافة Remote AI أو إكمال ميزات المحتوى؛ تركيزها صحة الذاكرة، durability، resource budgets، security gate، reproducible release path.

## الإصلاحات

### 1. Command/Undo memory
- `reviewCommandPlan` يعمل على Working Clone واحدة.
- تنفيذ الأوامر داخل الخطة In-place على النسخة العاملة.
- الـUI لا يحتفظ بـ projected full project عند المراجعة.
- History لها سقف bounded، والـcontinuous gestures تعمل checkpoint واحد.

### 2. Media memory
- Web media hard budget = 64 MiB للملف في مسار الويب.
- Waveform analysis تتخطى الملفات الكبيرة بدل فك PCM كامل بلا سقف.
- Runtime exact assets تستخدم transient Blob URLs وتحررها عند عدم الاستخدام/lock.
- Exact package HTML يخزن `ecs-asset://` tokens بدل نسخ Base64 داخل كل reference.
- Web package import يحد إجمالي embedded assets إلى 256 MiB وHTML entry إلى 24 MiB.
- Desktop media import Native-first ولا يحول الملفات الكبيرة إلى Base64 داخل WebView.

### 3. ECS Bundle v2
- Magic: `ECSBND2`.
- Chunks = 4 MiB.
- AES-GCM + random per-file key + encrypted manifest + key epoch.
- verify temp before atomic replace/last-good.
- Aggregate asset budget aligned to 12 GiB runtime cache budget.

### 4. ZIP hardening
- Entry count, aggregate expanded bytes, per-entry size, compression-ratio limits.
- Web Preview budgets أكثر تحفظًا: 192 MiB compressed ZIP، 512 MiB expanded aggregate، و64 MiB per entry.
- Browser compressed input cap.
- Reject traversal, absolute/drive/NUL paths and duplicate normalized aliases.
- Validate central/local bounds and decompressed output length.

### 5. Native plaintext cache
- Aggregate 12 GiB budget.
- Startup/session-invalid cleanup.
- ZIP/package cache released physically when no longer needed.
- Native copies write temp `.ecs-part` then rename.

### 6. Session/security
- Desktop editor waits for a valid Security Gate before useful render.
- Watchdog hard-locks on invalid/expired session.
- Content Root Key remains server-side; clients receive versioned epoch capability envelopes only.
- App version and Bridge protocol are enforced by License Service.
- Tauri asset protocol narrowed to `$APPLOCALDATA/native-import-cache/**`.
- Production CSP excludes local development origin.

### 7. Save/Recovery
- Recovery append correctly accounts every record in a batch.
- Undo/redo recovery checkpoint is debounced.
- Web slide drafts have both write and restore/read paths.

### 8. Structural/resource validation
- Project parser and Published Show parser enforce hard structure limits.
- Large slide lists are DOM-windowed at 120 slides/page.

### 9. Release path
- Version synchronized to 1.15.5 in package/Tauri/Cargo/runtime.
- Unified `release:verify` runs all automated gates including strict stress.
- `BUILD_SECURED_DESKTOP_WINDOWS.bat` refuses build unless release verification succeeds.
- `release-gate.mjs` requires root `package-lock.json` + `license-service/package-lock.json` + `src-tauri/Cargo.lock`.
- Windows commercial build uses `npm ci` and `cargo metadata --locked` before release verification.
- Toolchain contract pins Node 22.5+ within major 22 and npm 10.x.

## Stress evidence
- 300 slides / 220 command review: bounded and valid.
- 1000-step continuous gesture: one Undo checkpoint.
- Heavy Legacy state history respects 50-entry / 48 MiB history caps.

## Environment-gated blockers

The current validation environment cannot produce truthful release lockfiles:
- root `package-lock.json` cannot be generated truthfully because `@tauri-apps/cli` is not in cache and npm registry access timed out.
- `license-service/package-lock.json` **was generated** because the service uses only Node built-ins.
- Rust/Cargo is not installed, therefore `Cargo.lock` cannot be generated or a Tauri EXE compiled.

These are intentionally not fabricated. On the Windows release machine run `GENERATE_RELEASE_LOCKS_WINDOWS.bat`, then `BUILD_SECURED_DESKTOP_WINDOWS.bat`.

## Commercial release status

Source candidate: automated source/static/stress gates PASS.
Commercial Windows binary: **PENDING** lockfile generation + real Rust/Tauri build + Windows/WebView2 E2E security/performance tests.
