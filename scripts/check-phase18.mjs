import fs from "node:fs";

const checks = [
  ["src/core/types.ts", "legacyInteraction?: LegacyInteractionSequence"],
  ["src/core/types.ts", "stateId?: Id"],
  ["src/core/legacyInteractions.ts", "materializeLegacyInteractionHtml"],
  ["src/import/packageImporter.ts", "groupHistorySteps"],
  ["src/import/packageImporter.ts", "legacyInteraction"],
  ["src/runtime/teacherRuntime.ts", "legacyInteraction"],
  ["src/editor/main.ts", "legacyActiveStateBySlide"],
  ["src/editor/main.ts", "data-timeline-seek"],
  ["src/editor/main.ts", "splitMediaAtPlayhead"],
  ["src/core/projectOps.ts", "legacyInteraction"],
  ["src/core/assetManager.ts", "legacyInteraction"],
  ["src/core/commands.ts", "legacy.interactionStateUpdate"],
  ["src/runtime/teacherRuntime.ts", "armAutomaticLegacy"],
  ["src/editor/main.ts", "legacy-state-trigger"],
  ["src/core/types.ts", "capturedBodyHtml?: string"],
  ["src/core/legacyCapture.ts", "ECS_LEGACY_CAPTURE_MESSAGE"],
  ["src/import/exactLegacy.ts", "buildLegacyCaptureReference"],
  ["src/core/commands.ts", "legacy.interactionReplace"],
  ["src/editor/main.ts", "legacy-capture-frame"],
  ["web/index.html", "legacy-replace-media-input"],
  ["web/styles.css", "click-lane"],
  ["src/core/legacyInteractions.ts", "buildRevealInteractionFromReference"],
  ["src/import/legacyStandalone.ts", "slide.source!.legacyInteraction=interaction"],
  ["src/core/projectFormat.ts", "buildRevealInteractionFromReference"],
  ["src/core/legacyCapture.ts", "isolateLegacyCaptureScreenReference"],
  ["src/editor/main.ts", "data-legacy-capture-slide"],
];
let failed = 0;
for (const [file, needle] of checks) {
  const text = fs.readFileSync(file, "utf8");
  if (!text.includes(needle)) {
    console.error(`FAIL ${file}: missing ${needle}`);
    failed++;
  } else console.log(`PASS ${file}: ${needle}`);
}
if (failed) process.exit(1);
console.log(`Phase 18 static contract: ${checks.length}/${checks.length} PASS`);
