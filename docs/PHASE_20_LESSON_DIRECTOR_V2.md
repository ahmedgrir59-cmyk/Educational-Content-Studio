# Phase 20 — Lesson Director / Smart Scenario Builder V2

Implementation target: `1.15.0-lesson-director-v2`.

## Product goal

Phase 20 upgrades the Phase 9 rules-based Content Intelligence pipeline from per-slide planning to **lesson-level direction**:

`Source → Semantic Blueprint → Coverage Ledger → Lesson Director → Visual Recipes → Reveal Director + Media Intent → Constraint Layout → Review → Command Batch → Editable Lesson`

The phase deliberately keeps source understanding separate from visual execution. The Director expresses intent; the deterministic Constraint Layout Engine owns coordinates.

## Included

- Arabic lesson structure analysis with source provenance retained from Phase 9.
- Lesson-level Visual Recipe selection that penalizes repetitive adjacent layouts according to a visual-diversity setting.
- Visual recipes for cover, explanation, stacked points, points + media, cards, branching/division, cause flow, comparison, sequence, reading, questions and summaries.
- Detection of `ينقسم إلى` / branching-style content and mapping to `branch-map` where appropriate.
- Coverage Ledger mapping every retained source block to storyboard cards.
- Coverage status: covered / uncovered / duplicate, plus a hard guard for uncovered `Must Keep` blocks.
- Storyboard Mini Plans exposing recipe, primary focus, reveal strategy and media intent before build.
- User-overridable Visual Recipe per storyboard card without rewriting scientific content.
- Reveal Director strategies: mostly static, guided click groups, or one-by-one progressive reveal.
- Generated point/card scenes use independent editable Studio elements, so reveal order is not trapped inside one monolithic list.
- Media Intent identifies whether the scene benefits from image, map, portrait, diagram or video. No fake external search is performed.
- Constraint Layout Engine calculates safe deterministic rectangles for grid, stack, split-media and branch compositions.
- Arabic free-form Director Brief parses supported deterministic instructions such as visual diversity, click density, media priority, lesson density and presentation style.
- Direct local source ingestion for TXT, MD and DOCX.
- PDF entry point with conservative local best-effort text extraction and explicit refusal when extraction is not reliable enough.
- Desktop analysis/planning/build path gated by native `content_builder` capability.
- Build still flows through one existing command Batch, preserving Undo and project provenance.

## Review-first behavior

The Builder does not create slides immediately. The user first reviews the Blueprint and then the Director Storyboard. The Storyboard shows Coverage percentage and a detailed source ledger. `Must Keep` content that becomes uncovered blocks Build until the storyboard is corrected.

## Important limits

- This phase does **not** claim Remote Generative AI. The Director is deterministic/offline.
- Complex PDFs with embedded/subset fonts are not claimed as fully supported by the current lightweight PDF path. A Native PDF text engine remains required for robust arbitrary PDF ingestion.
- Media Intent is planning metadata plus an editable placeholder when the selected recipe reserves media space. Image/video search or generation is a later provider integration.
- “Save as my style” / learned authoring-style profiles are not yet exposed as a complete workflow.
- Selective section regeneration with independent content/design/media/click/timing locks is not yet a complete Builder workflow; Phase 19 Scene Assistant locks remain available for post-build editing.
- A real Windows Tauri executable and manual acceptance with the user's real lesson files remain release gates.
