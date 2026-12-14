# Phase 15.1 — Exact Import Hotfix

## User-visible defects fixed

1. Direct HTML import previously opened the semantic ECS reconstruction by default, so original colors, layout and styling were not visible.
2. Unknown HTML/ZIP content could fail with: `لم يتم التعرف على DNA مدعوم داخل هذا HTML حتى الآن.`
3. Unknown module HTML inside modular ZIPs did not receive the generic exact asset hydration path.
4. Font files referenced by legacy CSS were not stored as project assets.

## New acceptance behavior

- DNA recognition is optional for opening a legacy document. It only improves editable mapping.
- Direct HTML screen decks set `preserveOriginalLayout=true` and use `exact-html` references by default.
- Unknown standalone HTML opens through Generic Exact Mode rather than failing.
- Unknown root/module HTML inside ZIP packages is hydrated and displayed through Exact Mode.
- Original screen CSS and wrapper geometry are preserved; only the requested screen is retained in each reference to avoid N× duplication of all screens.
- Legacy CSS font assets (woff/woff2/ttf/otf/eot) are retained when importing packages.
- Local iframe HTML inside an imported package can be recursively converted to `srcdoc` for static exact viewing.

## Safety

Legacy scripts and inline event handlers are removed from the exact reference. Exact viewing is sandboxed and does not execute legacy code.

## Validation

- TypeScript: PASS
- Build: PASS
- Full regression: 68/68 PASS
