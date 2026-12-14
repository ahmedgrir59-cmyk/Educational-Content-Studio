# Desktop Native Filesystem + ZIP Import

Version: `1.9.0-desktop-native-io`
Desktop Bridge: `v2`
Project Schema: `v5` (unchanged)

## Goal
Move large-file access out of the WebView. In Tauri mode, ZIP/HTML import starts from a native file dialog. JavaScript receives a short-lived grant id instead of an arbitrary filesystem path.

## Native ZIP flow

1. Rust native dialog selects the package.
2. Rust stores the approved path behind a `grantId`.
3. `native_open_zip(grantId)` indexes the central directory from disk and returns metadata only.
4. HTML/CSS entries are read individually on demand.
5. Binary media is extracted by Rust to the app local-data import cache.
6. The WebView receives an `asset:` runtime URL. Large image/video/audio bytes do not cross IPC as Base64.
7. Package handle is released after import. Materialized cache files remain available to the current interim project model.

## Security boundary
The UI has no generic `read(path)` command. Native reads require a file selected by the user and represented by a grant. ZIP extraction rejects absolute / parent-traversal paths before writing.

Security-sensitive capabilities remain OFF in this milestone:
- encrypted ECS containers
- licensing
- session entitlements
- teacher runtime

Those move into the dedicated Security Core phase.

## Current interim limitation
The app still uses schema-v5 JSON projects during development. Native cache paths are therefore an interim bridge, not the final portable `.ecsproj` design. The future encrypted project container will internalize assets and remove this dependency.

## Validation note
TypeScript build, static native contract checks, Web/Core regression, and real-package ZIP baselines were run in the current environment. Rust/Cargo is not installed here, so a Windows Tauri executable was not compiled in this environment. `SETUP_DESKTOP_DEV.bat` prepares the intended Windows build environment.
