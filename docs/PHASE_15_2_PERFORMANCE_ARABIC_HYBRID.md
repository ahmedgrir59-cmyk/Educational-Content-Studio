# Phase 15.2 — Performance + Arabic UX + Hybrid DNA Resolver

## Goals
1. Make common editing gestures feel immediate.
2. Simplify the default UI and expose advanced tools only on demand.
3. Use fast known-DNA matching first, extended heuristics second, and deep exact fallback only when needed.

## Implemented
- Transient canvas drag/resize: no project mutation, undo snapshot, autosave, or full editor render per pointer-move. One command batch is committed on pointer-up.
- Autosave is delayed to 3 seconds and scheduled during browser idle time when available.
- Thumbnail rendering window: detailed thumbnails only around the active slide; distant slides use lightweight cards until opened.
- Browser containment/content-visibility hints for thumbnails and canvas.
- Timeline is closed by default.
- Main toolbar is Arabic-first and simplified; advanced tools are behind `المزيد`.
- Technical features such as the Command API moved behind `أدوات المطور`.
- Hybrid DNA resolver tiers: fast / extended / deep.
- Known `.screen` decks and `steps/rawSteps` use the fast path.
- Common `.slide`, `.page`, `data-screen`, and `data-slide` variants use extended matching.
- Unknown structures fall back to deep/exact preservation instead of rejection.

## Deferred intentionally
- Full diff/patch undo storage instead of project snapshots.
- Web Worker ZIP parsing and waveform analysis.
- Native/Tauri filesystem and asset streaming.
These belong to the next consolidation steps and should not block this milestone.
