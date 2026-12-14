# Phase 19 — AI Scene Assistant

## Status
Implementation and automated validation target for version `1.14.0-ai-scene-assistant`.

Phase 19 turns the existing Phase 14 Local Copilot foundation into a scene-aware assistant that operates on the same command system as manual editing. It is deliberately **review-first** and does not mutate the project directly.

## Core flow

`Arabic scene request → current scene/state/selection context → deterministic intent parsing → Command Plan → dry-run/review → one Batch apply → one Undo`

The assistant keeps the existing `ecs-copilot` protocol v1 so older integrations remain compatible. The local provider implementation is `local-scene-v2`. A future remote/generative provider must return the same reviewed-command-compatible result rather than bypassing the command layer.

## Context and scope

Supported scopes:

- selected element / selected Exact-Legacy node
- current interaction state
- current slide
- current section
- whole project

For Exact-Legacy editing the assistant receives the selected legacy DOM node ID and the active internal interaction state. Changes are expressed as non-destructive legacy patches; it does not rebuild the imported slide unless a future explicit transformation feature says otherwise.

## Locks

The user can independently lock:

- content
- design
- media
- interactions/clicks
- timing

Locks are enforced while planning and again at the final command gate. Legacy text/style/visibility patches are included in this classification so a patch cannot bypass a lock.

## Implemented scene instructions

The deterministic local assistant currently understands common explicit instructions such as:

- title/text content
- font size and text color
- center/right/left placement
- slide background color
- title background represented as a normal editable Shape behind the native title
- image move and relative resize
- reveal from the beginning or at Click N
- basic with-previous / after-previous behavior for native reveal ordering
- current Legacy interaction-state trigger: click / with previous / after previous / automatic after an explicit delay
- selected Exact-Legacy node text, font size, foreground/background color, center alignment and reveal assignment
- read-only “explain the current slide” summary

A multi-line request is compiled into one reviewable plan and one undo checkpoint.

## Intentional limits

This phase is not a remote generative AI release. The local parser does not guess missing semantic or timing values. Examples:

- splitting voice-over “at Click 2” requires an actual time marker; the assistant will not invent one
- independent styling/reveal of one item inside the existing monolithic BulletList element still needs item-level rich-list modeling or an explicit structural conversion
- arbitrary creative redesign belongs to the future Lesson Director / remote provider, still through Review/Command/Undo

## Security

In Desktop runtime, planning and applying the assistant both require the native `ai` capability. UI visibility is not authority. No project content is sent to the License Service.

The commercial security decisions remain unchanged: no external HTML/ZIP/PDF/MP4 export, no server secrets in the client release, ECS files remain portable between licensed devices, and sensitive decisions remain in the Rust native core.

## Next acceptance boundary

Phase 19 automated validation proves the command-planning and UI contract. A later real Windows Tauri executable must still validate native capability enforcement end-to-end. A real user lesson should also be used for manual UX acceptance before commercial release.
