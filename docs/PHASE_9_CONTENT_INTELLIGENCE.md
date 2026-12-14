# Phase 9 — Content Intelligence & Lesson Builder

Phase 9 introduces an offline-first Arabic content intelligence pipeline:

`Raw Content → Analyzer → Lesson Blueprint → Storyboard → Command Batch → Editable Slides`

## Included
- Arabic rules-based structure detection for lesson titles, ordinal section headings, short subheadings, paragraphs, bullets, definitions, notes, questions, choices and explicit answers.
- Semantic hints: intro, causes, results, comparison, sequence, definition, question, summary and reading.
- Three planning densities: compact, balanced and detailed.
- Presentation intents: automatic, history/visual, questions, reading and visual.
- Source policy: exact text, or formatting-only normalization.
- Reviewable Blueprint before any slide is generated.
- Editable Storyboard with reorder, delete and card-type override.
- Must-Keep source flags.
- Source provenance stored on generated elements and slides for future selective regeneration.
- Generated slides are normal editable Studio objects and are inserted by a single batch command (one Undo checkpoint).
- A project section is created for each generated lesson.

## Deliberately not claimed in Phase 9
- No generative AI rewriting, factual verification or semantic summarization is performed yet.
- Visual intent is a planning hint; automatic image search/generation is a later integration.
- Selective regeneration uses the provenance foundation added here but is not yet exposed as a complete workflow.
