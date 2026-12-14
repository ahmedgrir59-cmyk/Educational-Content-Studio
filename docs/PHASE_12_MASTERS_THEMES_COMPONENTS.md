# Phase 12 — Masters, Themes & Reusable Components

## Theme system
- Central theme tokens for six colors and heading/body typography.
- Four built-in theme presets.
- Command-driven `project.setTheme` with optional project restyling.
- Newly inserted native elements/templates inherit the current project theme.

## Master slides
- Create a master from selected elements plus the current background, or background only.
- Assign master directly to a slide or set it as project default.
- Sections can carry their own master through the core schema.
- Inheritance precedence: slide → section → default.
- Master elements render as locked, non-interactive content behind slide-local elements.
- Portable slide copy/merge carries the resolved master and its assets with ID remapping.

## Reusable components
- Save any current selection as a normalized reusable component.
- Relative positions and group relationships are preserved.
- Media assets are snapshotted with the component for portability.
- Insert uses existing identical assets when available, otherwise adds remapped assets safely.
- Export/import supported through `.ecscomp.json`.

## Integrity
- Asset Manager counts master media usage.
- Project Health checks broken master references and missing component media.
