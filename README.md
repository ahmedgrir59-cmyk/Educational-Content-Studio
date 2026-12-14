# Educational Content Studio

**Version 1.15.5 | Source release candidate | Active development**

An Arabic-first desktop lesson authoring studio that combines an interactive slide editor, structured lesson planning, multimedia timelines and a teacher presentation runtime. The current intelligent assistant is local and deterministic; external generative AI is not integrated.

## Capabilities

- Interactive slide canvas, reusable components, themes and constraint-based layouts.
- Lesson Director V2: blueprint, coverage ledger, storyboard and reveal planning.
- Local Copilot: reviewable command plans with undo and scoped editing.
- Legacy HTML/ZIP import and click-state editing; TXT/MD/DOCX text import. Complex PDF import is limited.
- Media timeline, project/show formats and teacher playback.
- Native encrypted containers, recovery journal, device-bound licensing and session checks.
- Memory-bounded editing and media handling.

## Architecture

| Layer | Location | Technology |
|---|---|---|
| Editor and intelligent engines | `src/` | TypeScript |
| Preview | `web/` | HTML/CSS |
| Desktop and native I/O | `src-tauri/` | Rust / Tauri 2 |
| Licensing service | `license-service/` | Node.js 22 / SQLite |
| Tests and release checks | `tests/`, `scripts/` | Node test runner |

## Local preview (Windows)

Requires Node.js 22.5+ (major 22), npm 10.x. The supplied compiled preview is included.

```cmd
RUN_WEB_PREVIEW.bat
```

Open http://127.0.0.1:4173/web/ in a browser. This is the development preview, not a commercial desktop release. To rebuild from source, install dependencies with `npm install` then run `npm run build`.

## Verification

The supplied source was independently built and checked in a Linux review environment: `npm test` passed 135 tests and `node --test license-service/test/*.test.mjs` passed 7 tests. The original September 12 validation report documents additional checks; those were not all rerun. The commercial Windows build and Windows E2E verification remain pending. Root npm and Cargo lockfiles were missing in the original candidate; no lockfiles have been fabricated. Follow the original release workflow on Windows to generate them and run the release gate.

See [original release notes](README.original.ar.md), [validation report](VALIDATION_V1_15_5_RELEASE_BLOCKERS.txt), and [architecture documentation](docs/). Original package-level hash manifests describe the upstream source candidate, not this portfolio packaging (the README has changed).

## Security and deployment

Keep generated signing keys, content root secrets, license databases and customer projects outside Git. The included licensing service is development source, not a hosted service. Do not disable the production security gate. See its [documentation](license-service/README.md). No commercial EXE is claimed or distributed here.
