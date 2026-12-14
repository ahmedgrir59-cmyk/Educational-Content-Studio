# Phase 1C — Quick Edit + Project Power

## Goal

Make the editor useful not only for creating new content, but for rapidly modifying, reusing and assembling existing editable projects while keeping every operation compatible with the future API/AI command architecture.

## Added in this phase

### Portable clipboard

Slides and elements are copied as structured project objects, not HTML. Assets required by an image/media element are bundled into the clipboard payload and receive new IDs on paste.

This allows the workflow:

1. Copy slide/element.
2. Open another ECS project.
3. Paste.
4. Continue editing normally.

### Batch command

`batch` is part of the public command surface. Logical multi-step operations such as adding assets + a slide are one command/history checkpoint.

Future API/AI clients can use the same mechanism.

### Merge Center

Multiple ECS project files can be loaded and ordered. The user can select individual slides from every project and either:

- append them after the current slide, or
- build a fresh merged project.

All slide, element and asset IDs are remapped to avoid collisions.

### DNA HTML Quick Import (Beta)

The supplied standalone verbal-skills HTML established the `verbal-screen-v1` DNA profile. The first Quick Import recognizes `.screen` decks and common DNA blocks such as questions, choices, answer/reason, titles, cards, passages and summary/closing content.

The output is editable structured Canvas content. It intentionally does not claim pixel-perfect reconstruction yet. The advanced Legacy Importer for modular ZIP history packages remains a later layer.

## Architectural rule preserved

```
Editor UI / future API / future AI
             ↓
        Command System
             ↓
        Project Store
             ↓
        Project Model
             ↓
          Renderer
```

No merge/copy/paste operation edits generated HTML as its source of truth.
