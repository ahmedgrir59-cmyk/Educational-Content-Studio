# Phase 0 — DNA Map

## Supplied source families

### History lesson family
The two history packages share a master shell pattern:
- main `index.html`
- independent `modules/*/index.html`
- cumulative progress
- master next/previous
- module menu/drawer
- `postMessage` contract between master and modules

Lesson 1 supplied 8 modules. Lesson 2 supplied 7 modules.

The lesson-2 modules also show a richer cinematic progression model with repeated functions for progressive rendering, automatic beats and scene timing.

### Verbal-skills family
The standalone verbal file supplies the strongest slide-level DNA:
- 31 screens
- 230 reveal elements
- 18 questions
- 72 choices
- 8 visual themes
- question / choice / answer / reason structure
- reading/reference screens
- fullscreen and focused presentation behavior

## Architectural extraction

The new Studio must preserve the useful DNA without copying the old static structure as its internal model.

Old:
`HTML + CSS + JS + content are coupled.`

New:
`Editor UI -> Commands -> Project Model -> Renderer`

Legacy HTML becomes an import source, not the canonical project format.

## Canonical primitives for V1

1. Project
2. Section
3. Slide
4. Element
5. Asset
6. Theme
7. Command

Initial editable elements:
- Text
- Image

Reserved in schema from Phase 0:
- Video
- Audio

## Required future compatibility

The model must allow, without redesigning the core:
- add/delete/reorder/duplicate slides
- merge projects and selected slides
- free move/resize/rotate/layering
- typography and background editing
- video/audio/voice-over
- timeline/reveal/animations
- legacy HTML import
- smart layouts/templates
- AI/API command execution
- desktop packaging and licensing

## Phase 3 structured educational DNA
The reusable DNA now includes first-class structured elements for points, questions, cards, notes, comparisons and reading passages. They are not flattened HTML; their internal educational content remains structured for future API/AI commands.

## Phase 6 — Full Package DNA
- Package root `index.html` is used for title/orientation when present.
- Ordered `modules/<NN_name>/index.html` files become editable project Sections in numeric order.
- Module-local media paths such as `assets/...` are resolved relative to each module.
- Shared paths such as `../../assets/...`, `../../assets/videos/...`, and `../../source/page-N.png` are resolved against ZIP paths.
- History `scene`, `visible`, `image`, `active`, and `source` references are used to reconnect editable media elements when the referenced package asset exists.
- Standalone `.screen` decks inside ZIP packages retain the structured HTML importer and additionally reconnect external screen media.
