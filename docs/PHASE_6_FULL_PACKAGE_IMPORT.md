# Phase 6 — Full Package Importer

Version: `0.8.0-phase6-package-import`

## Goal
Open a complete legacy ZIP package directly and convert its supported DNA into one editable ECS project without manually extracting modules or reconnecting media.

## Implemented
- Browser-side ZIP reader for Stored and Deflate entries.
- UTF-8 / Arabic ZIP paths.
- Ordered module discovery from `modules/*/index.html`.
- Module order preserved as ECS project Sections.
- Module-local and package-shared relative path resolution.
- Linked image/video/audio assets embedded into the editable project.
- Asset deduplication by canonical ZIP path.
- History media reconnection from `scene`, `visible`, `active`, `image`, and source-page metadata where resolvable.
- Standalone screen package media reconnection.
- Persistent import progress overlay for large packages.
- Post-import summary for modules, slides, images, video, audio, and unresolved references.

## Intentional boundary
Phase 6 reconstructs editable semantic content + linked media. Full CSS/DOM pixel-perfect reconstruction of every arbitrary legacy layout remains a later Fidelity phase. No legacy source file is modified during import.
