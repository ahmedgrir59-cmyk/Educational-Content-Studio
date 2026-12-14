# Phase 7 — Import Fidelity / Legacy Reconstruction

## Goal
Make imported legacy work reviewable and honest: preserve a source reference, quantify conversion confidence, surface warnings, and provide side-by-side comparison without locking the new editable objects.

## Fidelity contract
Each imported slide may contain `slide.source.fidelity` with:
- `score` (0–100 import confidence)
- `grade` (`HIGH`, `MEDIUM`, `LOW`)
- `matchedSignals`
- `warnings`
- `reference` (`html` or `dna-reconstruction`)

### Standalone screen decks
A sanitized source screen plus the original CSS is retained for comparison. Scripts/event attributes are removed and the iframe is sandboxed. Multi-megabyte CSS data-URI artwork is stripped from repeated reference CSS to keep saved project size bounded.

### History modules
The historical modules generate state dynamically from `steps/rawSteps`. Phase 7 stores a DNA-reconstructed source reference and explicitly labels it as such instead of claiming it is a browser screenshot.

## Reveal preservation
Known `.reveal` intent is mapped to ECS element animation/reveal order. Structured elements can consolidate several legacy DOM nodes (for example choices + answer inside one Question object); such cases produce a fidelity warning.

## Merge preservation
Portable slide materialization now keeps legacy origin/fidelity lineage while changing the slide source kind to `merged`.
