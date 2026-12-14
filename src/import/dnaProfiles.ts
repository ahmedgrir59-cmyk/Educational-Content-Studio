export type LegacyDnaProfile = {
  id: string;
  name: string;
  detection: {
    requiredSelectors?: string[];
    requiredFunctions?: string[];
    requiredText?: string[];
  };
  capabilities: string[];
};

// Extracted from the supplied history lesson packages.
export const historyModuleShellProfile: LegacyDnaProfile = {
  id: "history-module-shell-v1",
  name: "History modular lesson shell",
  detection: {
    requiredSelectors: ["#frame", "#progress", "#drawer", "#chapters"],
    requiredFunctions: ["loadModule", "advance", "updateProgress"],
  },
  capabilities: [
    "module-navigation",
    "cumulative-progress",
    "iframe-module-boundary",
    "master-next-prev",
    "module-state-postmessage",
  ],
};

// Extracted from the supplied verbal-skills standalone HTML.
export const verbalScreenProfile: LegacyDnaProfile = {
  id: "verbal-screen-v1",
  name: "Verbal skills standalone screen deck",
  detection: {
    requiredSelectors: [".screen", ".reveal"],
    requiredFunctions: ["next", "prev", "render"],
  },
  capabilities: [
    "screen-deck",
    "reveal-steps",
    "question-choice-answer-reason",
    "reading-reference",
    "multi-theme",
    "fullscreen",
  ],
};
