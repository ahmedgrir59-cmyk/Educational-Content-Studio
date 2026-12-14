# ECS Command API v1

Phase 13 introduces a review-first command contract for UI, future AI, APIs, and plugins.

## Protocol

- `protocol`: `ecs-command-plan`
- `protocolVersion`: `1`
- ECS project schema: `4`
- Maximum commands per plan: `500`
- Plans execute only after review.
- A valid plan is applied as one `batch` command and therefore one Undo checkpoint.

## Plan envelope

```json
{
  "protocol": "ecs-command-plan",
  "protocolVersion": 1,
  "id": "plan-...",
  "source": "ai",
  "title": "Rename the active slide",
  "createdAt": "...",
  "base": {
    "projectId": "project-...",
    "schemaVersion": 4,
    "revision": "r1-..."
  },
  "commands": [
    {
      "type": "slide.rename",
      "slideId": "slide-...",
      "name": "New name"
    }
  ]
}
```

The base revision is mandatory. If the project changes between plan generation and application, review returns `STALE_PLAN` and Apply is blocked.

## Safety boundary

External JSON is not trusted as TypeScript. Runtime validation checks:

- protocol/version and plan size;
- command whitelist;
- required primitive fields and enums;
- nested Slide/Element/Asset/Master/Component/Theme payload shape;
- exact target references by sequential dry-run;
- destructive/project-wide risk classification;
- projected Project Health warnings.

Unknown operations such as OS/shell/network commands are not part of this protocol and are rejected.

## AI context

The editor can export/copy a compact AI context snapshot containing:

- current project ID/schema/revision;
- slide IDs and order;
- active slide and element IDs;
- element types, names, geometry, selection and lock state;
- the protocol instruction for returning a reviewable plan.

Phase 13 intentionally does not call an AI model. A later AI provider must produce the same command-plan envelope and cannot bypass Review → Apply.
