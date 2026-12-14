# ECS Project Format v4

Schema v4 adds centralized design-system data while keeping the project command-driven and backward compatible.

## New project-level collections
- `masters[]`: reusable master-slide definitions.
- `defaultMasterId`: optional default master inherited by slides.
- `components[]`: reusable component definitions with normalized geometry and portable asset snapshots.

## New inheritance fields
- `Slide.masterId`
- `Slide.inheritMasterBackground`
- `ProjectSection.masterId`

Master resolution order is: direct slide master, section master, project default master.

## Compatibility
`core/projectFormat.ts` migrates ECS schema v1, v2, and v3 into v4 automatically. Missing collections are initialized safely. Invalid default master pointers are cleared during normalization.
