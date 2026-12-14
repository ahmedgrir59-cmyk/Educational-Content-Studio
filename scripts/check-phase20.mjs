import fs from "node:fs";

const checks = [
  ["src/core/lessonDirector.ts", "export type VisualRecipeId"],
  ["src/core/lessonDirector.ts", "export type CoverageLedger"],
  ["src/core/lessonDirector.ts", "directLessonStoryboard"],
  ["src/core/lessonDirector.ts", "resolveLessonDirectorBrief"],
  ["src/core/lessonDirector.ts", '"branch-map"'],
  ["src/core/lessonDirector.ts", '"cause-flow"'],
  ["src/core/lessonDirector.ts", "briefUnderstood"],
  ["src/core/constraintLayout.ts", "gridRects"],
  ["src/core/constraintLayout.ts", "splitMediaLayout"],
  ["src/core/constraintLayout.ts", "branchLayout"],
  ["src/import/documentText.ts", "extractDocxText"],
  ["src/import/documentText.ts", "extractSourceDocument"],
  ["src/editor/main.ts", "lesson-director-brief"],
  ["src/editor/main.ts", "coverage-ledger"],
  ["src/editor/main.ts", "data-story-recipe"],
  ["src/editor/main.ts", 'requireSecurityCapability("content_builder")'],
  ["web/index.html", "lesson-source-input"],
  ["web/styles.css", ".coverage-gauge"],
  ["web/styles.css", ".director-understood"],
  ["tests/core.test.mjs", "Phase 20 Lesson Director keeps complete source coverage"],
  ["tests/core.test.mjs", "Phase 20 recognizes division content as branch-map recipe"],
  ["tests/core.test.mjs", "Phase 20 Constraint Layout keeps generated recipe rectangles"],
  ["tests/core.test.mjs", "Phase 20 DOCX ingestion extracts paragraphs and list items locally"],
  ["tests/core.test.mjs", "Phase 20 Arabic director brief overrides deterministic planning controls"],
  ["tests/core.test.mjs", "Phase 20 guided reveal groups compile into shared reveal orders"],
];
let failed=0;
for(const [file,needle] of checks){
  const text=fs.readFileSync(file,"utf8");
  if(!text.includes(needle)){console.error(`FAIL ${file}: missing ${needle}`);failed++;}
  else console.log(`PASS ${file}: ${needle}`);
}
if(failed)process.exit(1);
console.log(`Phase 20 static contract: ${checks.length}/${checks.length} PASS`);
