import fs from "node:fs";

const checks = [
    ["src/editor/main.ts", 'saveCurrentSlideCheckpoint'],
  ["src/editor/main.ts", 'data-action="save-slide"'],
  ["src/editor/main.ts", 'slideCheckpointRevisions'],
  ["src/editor/main.ts", 'suppressNextStoreRender'],
  ["src/editor/main.ts", 'renderLegacyInspectorOnly'],
  ["src/editor/main.ts", 'refreshNativeSelectionUi'],
  ["src/editor/main.ts", 'refreshViewportUi'],
  ["src/editor/main.ts", 'legacy-native-overlays'],
  ["src/editor/main.ts", 'legacy-patch-border-width'],
  ["src/editor/main.ts", 'legacy-patch-radius'],
  ["src/editor/main.ts", 'legacy-shadow-toggle'],
  ["src/editor/main.ts", 'legacy-layer-front'],
  ["src/editor/main.ts", 'legacy-delete-visual'],
  ["src/editor/main.ts", 'legacy-background-image-input'],
  ["src/editor/main.ts", 'legacy-media-inventory'],
  ["src/editor/main.ts", '＋ ضغطة جديدة في النهاية'],
  ["src/editor/main.ts", 'data-timeline-seek'],
  ["src/editor/main.ts", 'timeline-playhead-label'],
  ["src/core/legacyPatches.ts", 'boxShadow:style.boxShadow'],
  ["src/core/legacyPatches.ts", 'zIndex:style.zIndex'],
  ["web/index.html", 'legacy-background-image-input'],
  ["web/styles.css", '.slide-save-btn'],
  ["web/styles.css", '.legacy-native-overlays'],
  ["web/styles.css", '.legacy-style-card'],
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
console.log(`v1.15.2 editor UX static contract: ${checks.length}/${checks.length} PASS`);
