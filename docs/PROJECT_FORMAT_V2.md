# ECS Project Format v2

Current editable project contract:

```json
{
  "format": "ecs-project",
  "schemaVersion": 2,
  "id": "project-...",
  "title": "...",
  "canvas": {},
  "theme": {},
  "slides": [],
  "sections": [],
  "assets": [],
  "metadata": {}
}
```

## Compatibility policy
1. Never let UI code interpret project JSON directly.
2. Load through `parseProjectText` / `migrateProjectData`.
3. Save through `serializeProject`.
4. A new schema change must add an explicit migration step before increasing `CURRENT_SCHEMA_VERSION`.
5. Unknown future schemas must be rejected instead of guessed.

## v1 → v2
Migration adds:
- `format: "ecs-project"`;
- `schemaVersion: 2`;
- normalized slide duration/transition defaults when absent;
- engine metadata;
- `metadata.migratedFromSchema = 1`.

No slide, element, section, asset, fidelity, animation, media, grouping or content-provenance data is intentionally removed.

## Future container
A desktop release may wrap this manifest and external assets in a single `.ecsproj`/`.eduproject` container. The manifest schema remains independent from the container implementation.
