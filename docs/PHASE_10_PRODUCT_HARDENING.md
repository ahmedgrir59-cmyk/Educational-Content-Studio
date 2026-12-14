# Phase 10 — Product & Architecture Hardening

Phase 10 intentionally slows feature expansion and hardens the product foundation.

## Stable project boundary
- Current format marker: `format: "ecs-project"`.
- Current schema: `schemaVersion: 2`.
- New projects are written as v2.
- ECS v1 projects are migrated in memory when opened, merged, or recovered from autosave.
- Unknown future schema versions fail explicitly instead of being silently misread.
- Serialization/parsing now lives behind `core/projectFormat.ts` rather than editor-specific JSON logic.

## Asset Manager
- Central asset usage graph covering element media, slide backgrounds, and voice-over.
- Detects used, unused, missing-reference and likely duplicate assets.
- Estimates embedded media size.
- Safe cleanup removes only assets with zero references.
- Cleanup is dispatched as one command batch and therefore supports Undo.

## Project Health Check
Read-only validation currently reports:
- missing asset references;
- duplicate object IDs;
- elements outside the canvas;
- hidden elements;
- invalid/empty question choices;
- media or voice-over that exceeds explicit slide duration;
- unused and duplicate assets;
- oversized embedded-media projects;
- very large slide counts.

The health score is a design-time signal, not a claim of scientific/content correctness.

## Performance boundary introduced
The Asset Manager limits the visible list to the first 160 assets while still analyzing the complete project. Health checks expose warnings for large embedded-media payloads and 150+ slide projects.

## Deliberate boundary
Phase 10 establishes the stable project-format API, but does not yet replace JSON-embedded media with a binary `.ecsproj` container. That move belongs with the desktop/file-system layer where assets can be stored externally without browser limitations.
