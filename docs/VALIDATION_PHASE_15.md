# Phase 15 Validation

## Automated regression
- TypeScript: PASS
- Build: PASS
- Full core regression: 68/68 PASS
- Phase 15 additions: UTF-8-unflagged ZIP names, exact asset-token materialization, preserve-original-layout portability.

## Real package preflight
Two supplied production packages were indexed read-only with the Phase 15 ZIP reader.

### Lesson 1 package
- ZIP size: 68.26 MB
- Entries/files: 59 / 59
- HTML files: 9
- Modules: 8
- Compression: Store (0)
- Encrypted entries: 0
- Unsupported compression: none
- Root `index.html`: detected

### Lesson 2 package
- ZIP size: 139.10 MB
- Entries: 185
- Files: 172
- HTML files: 8
- Modules: 7
- Compression: Deflate (8)
- Encrypted entries: 0
- Unsupported compression: none
- Root `index.html`: detected
- UTF-8 Arabic names without bit 11 recovered: 7

All seven module names were recovered as readable Arabic rather than mojibake.

## Runtime package
The final package includes a prebuilt `dist`; `RUN_PHASE15.bat` does not invoke TypeScript or npm build during normal use.
