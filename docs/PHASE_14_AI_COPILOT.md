# Phase 14 — AI Copilot

## Architecture

```text
Natural-language request
        ↓
CopilotProvider
        ↓
CopilotPlanResult
        ↓
ecs-command-plan v1
        ↓
Runtime Validation + Dry-run
        ↓
Human Review
        ↓
Atomic Batch Apply
        ↓
Single Undo Checkpoint
```

The editor does not allow the Copilot to mutate DOM or project state directly. The included `Local Copilot` is deterministic and offline. Unsupported requests are surfaced rather than guessed. `createExternalCopilotProvider()` is the integration seam for a later remote provider.

## Safety
- Auto Apply: OFF.
- Stale plans are rejected using project revision preconditions.
- Runtime command validation remains mandatory.
- Destructive operations are marked high risk.
- Plans can be inspected as JSON in the Command Review Center.

## Local capabilities
- Project/slide rename.
- Add, duplicate, delete current slide.
- Apply one of the built-in Theme presets.
- Smart Layout for the active slide.
- Slide background color.
- Add a title.
- Text size/color/alignment.
- Selection alignment/distribution, visibility and locking.
- Sequential reveal animation.
- Convert a two-or-more element selection into a Comparison element.
- Create a project-wide Footer Master from explicit text.

## Not included yet
- Remote LLM calls.
- Web/image search.
- Semantic rewriting or content generation beyond deterministic local operations.
- Autonomous execution.
