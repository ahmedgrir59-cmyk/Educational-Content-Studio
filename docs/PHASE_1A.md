# Phase 1A — Basic Free Canvas

## Acceptance target

A user can create slides, add text/images, freely position and resize them, change core typography/background properties, save the project, reopen it, and continue from the same editable object model.

## DNA carried forward

- 16:9 presentation stage from the supplied lesson systems.
- RTL-first educational content behavior.
- Blue/light visual identity as the initial default theme.
- Slide/screen ordering as a first-class concept.
- Independent element objects instead of fixed legacy HTML markup.

## Non-negotiable architecture invariant

Every persistent edit must have a StudioCommand representation. The canvas is a renderer/client of the project state, not the authoritative document itself.
