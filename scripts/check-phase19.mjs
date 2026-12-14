import fs from "node:fs";

const checks = [
  ["src/core/copilot.ts", 'export type CopilotScope = "selection" | "state" | "slide" | "section" | "project"'],
  ["src/core/copilot.ts", "export type CopilotLocks"],
  ["src/core/copilot.ts", "activeStateId?: string"],
  ["src/core/copilot.ts", "legacyNodeId?: string"],
  ["src/core/copilot.ts", "appendSceneScenarioCommands"],
  ["src/core/copilot.ts", "explainScene"],
  ["src/core/copilot.ts", 'providerId: "local-scene-v2"'],
  ["src/core/copilot.ts", 'name: "Scene Assistant"'],
  ["src/core/copilot.ts", "commandAllowedByLocks"],
  ["src/core/copilot.ts", 'shape.name="خلفية العنوان"'],
  ["src/editor/main.ts", "data-copilot-lock"],
  ["src/editor/main.ts", 'requireSecurityCapability("ai")'],
  ["src/editor/main.ts", "activeStateId:activeLegacyStateId"],
  ["src/editor/main.ts", "legacyNodeId:legacyNodeSelection?.nodeId"],
  ["web/styles.css", ".copilot-locks"],
  ["src/desktop/security.ts", '| "ai"'],
  ["tests/core.test.mjs", "Phase 19 scene assistant parses a multi-line native scene scenario"],
  ["tests/core.test.mjs", "Phase 19 exact legacy selected-node scenario emits state-aware patches"],
  ["tests/core.test.mjs", "Phase 19 native title scenario can create a reviewable background shape"],
  ["tests/core.test.mjs", "Phase 19 locks also block exact legacy text/style patches"],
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
console.log(`Phase 19 static contract: ${checks.length}/${checks.length} PASS`);
