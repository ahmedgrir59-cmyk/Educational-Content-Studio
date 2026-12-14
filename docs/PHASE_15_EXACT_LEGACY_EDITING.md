# Phase 15 — Exact Legacy Editing + Package Importer V2

## Acceptance intent
When a supported Legacy lesson/package is imported, the first visual shown should be the original presentation state, not a Smart Layout reconstruction.

## Exact reference pipeline

```text
ZIP package
  -> Central Directory preflight
  -> Root shell + Module detection
  -> Original DOM/CSS
  -> Apply the legacy slide state (text, lines, scene/layers, camera, source page)
  -> Strip runtime scripts for a deterministic static edit reference
  -> Resolve visible package media to ecs-asset:// tokens
  -> Store each binary asset once in project.assets
  -> Materialize tokens only when the current exact iframe is rendered
```

For modular lessons that have a root presentation shell, Phase 15 wraps each module state back inside that original shell. The exact view therefore keeps the package-level progress/buttons/frame appearance as well as the module artwork.

## No automatic redesign
`source.preserveOriginalLayout=true` is set for exact Legacy slides. The editor opens those slides in Original 1:1 mode. The user must explicitly switch to `تحرير`; Smart Design remains opt-in.

## Package Importer V2 safeguards
- EOCD and Central Directory bounds checks.
- Friendly ZIP64 detection.
- Encrypted-entry detection.
- Store + Deflate support.
- UTF-8 flagged names.
- UTF-8 Arabic names written without ZIP bit 11.
- Backslash/path normalization and `..` resolution.
- Per-import diagnostics and unresolved-resource reporting.

## Memory strategy
Exact HTML does not duplicate Base64 binaries per slide. It stores stable `ecs-asset://<source path>` placeholders. Media data remains deduplicated at project level and is inserted into the iframe only for the viewed reference.
