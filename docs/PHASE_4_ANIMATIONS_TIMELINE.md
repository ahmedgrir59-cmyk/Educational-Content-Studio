# Phase 4 — Animations + Reveal Order + Timeline

This milestone extends the same command-driven project model with presentation timing rather than hard-coding animation into HTML.

Implemented:
- per-element animation enable/disable
- entrance types: none, fade, slide directions, zoom, pop
- per-element delay and duration
- reveal order stored as structured project data
- slide duration and slide transition metadata
- Auto Sequence for one-click progressive reveals
- timeline dock showing timing bars and voice-over track
- horizontal drag of element timing bars to adjust delay
- preview playback honoring element timing and slide transition
- existing media timing remains integrated with the same slide duration model
- old projects without animation fields remain readable through safe defaults

The UI remains a client of the Command System. No direct persistent DOM/HTML mutation is used as project state.
