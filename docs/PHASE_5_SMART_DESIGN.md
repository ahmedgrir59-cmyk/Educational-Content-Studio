# Phase 5 — Smart Design + Advanced DNA Import

Phase 5 adds a high-level design layer without removing Free Canvas control.

## Smart Layouts
All layouts are generated as normal command batches and are fully undoable:
- Balanced
- Title + Content
- Split Columns
- Media Focus
- Vertical Stack

No layout deletes content or locks elements.

## Editable Templates
- Premium Cover
- Explanation + Points
- Media Story
- Question Focus
- Comparison Focus
- Reading Focus

Templates create ordinary native ECS slides. Every element remains movable, resizable, editable, copyable and timeline-compatible.

## Advanced DNA Import
The existing HTML importer now recognizes more of the supplied project DNA:
- verbal screen decks
- structured MCQ question screens
- reading/reference screens
- comparison screens
- focus grids
- embedded data-image assets
- history module HTML containing `steps` or `rawSteps`

History steps are converted into editable slide objects with title, structured bullet content, explanation cards, question callouts and teacher notes.

Package-wide ZIP/folder asset relinking remains deferred; this phase imports extracted module HTML directly.
