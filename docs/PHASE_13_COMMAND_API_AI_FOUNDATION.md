# Phase 13 — Command API + AI Foundation

## Implemented

- Stable `ecs-command-plan` protocol v1.
- Whitelist covering all current 99 atomic ECS commands.
- Runtime command-shape validation for external JSON.
- Sequential dry-run against a cloned project.
- Stale-plan protection via deterministic project revision.
- Risk classification: low / medium / high.
- Destructive and project-wide change summaries.
- Projected Health Check after a valid dry-run.
- Compact AI context snapshot using exact current IDs.
- Exportable API manifest.
- Editor Command Review Center (`⌁ API`).
- Apply as one batch / one Undo checkpoint.
- No AI/network dependency in this phase.

## Architectural boundary

```text
UI / Future AI / API / Plugin
              ↓
       ecs-command-plan v1
              ↓
     Runtime Validation
              ↓
        Dry-run Review
              ↓
         User Apply
              ↓
      Command System Batch
              ↓
         Project Model
```

The AI layer is therefore a planner, not a privileged editor. It never receives a bypass path around the existing reducer/command architecture.
