# Validation — Phase 14 AI Copilot

## Build / regression
- Version: `1.6.0-phase14-ai-copilot`
- Project schema: v4 (unchanged)
- Copilot protocol: `ecs-copilot` v1
- Command API protocol: `ecs-command-plan` v1
- TypeScript/build: PASS
- Full core regression: **65 / 65 PASS**
- Failures: **0**

## Phase 14-specific coverage
- Copilot safety manifest and no-auto-apply contract.
- Compound Arabic request → valid CommandPlan.
- Selection → Comparison conversion with destructive-risk classification.
- Project-wide Footer Master creation.
- Unsupported intent surfaced instead of guessed.
- Generated plans inherit stale-plan protection.
- Selection-scoped text formatting only targets selected text.

## Demo smoke
`examples/copilot-demo-project.ecs.json` parsed successfully as schema v4.

Validated prompts:
1. `كبّر العنوان ورتّب الشريحة` → 7 commands, valid, low risk.
2. `طبّق ثيم تاريخي على المشروع` → 1 command, valid, medium risk.
3. `اعمل فوتر "أ/ اسم المدرس" على كل الشرائح` → 2 commands, valid, medium risk.

## Runtime smoke from built dist
Served with the project HTTP server on an isolated local port.
- `/web/` → 200
- `/src/editor/main.js` → 200
- `/web/styles.css` → 200
- `/src/core/copilot.js` → 200

Verified built markers:
- `AI Copilot`
- `copilot-open`
- `copilot-backdrop`
- `surface-not-guess`

## Important boundary
The included provider is the offline deterministic `Local Copilot`. No remote LLM/network provider is called in Phase 14. External providers are intentionally left behind the `CopilotProvider` interface and must still return plans that pass Command API validation and human review.
