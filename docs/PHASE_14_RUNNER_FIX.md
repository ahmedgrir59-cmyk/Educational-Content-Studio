# Phase 14 Runner Fix

The original Phase 14 launcher invoked `npm run build` on every start. Fresh ZIP extractions intentionally do not contain `node_modules`, so Windows could report:

`'tsc' is not recognized as an internal or external command`

The corrected package separates normal execution from developer rebuilds:

- `RUN_PHASE14.bat` serves the included prebuilt `dist` and requires only Node.js.
- `REBUILD_PHASE14.bat` is for source-code rebuilds; it installs development dependencies on first use and then builds.

No application source or project schema behavior was changed by this packaging fix.
