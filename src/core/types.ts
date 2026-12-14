export type Id = string;

export type CanvasSize = {
  width: number;
  height: number;
  aspectRatio: "16:9" | string;
};

export type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

export type AnimationEntrance = "none" | "fadeIn" | "slideUp" | "slideDown" | "slideLeft" | "slideRight" | "zoomIn" | "pop";

export type ElementAnimation = {
  enabled: boolean;
  entrance: AnimationEntrance;
  delayMs: number;
  durationMs: number;
  revealOrder: number;
};

export type SlideTransition = {
  type: "none" | "fade" | "slide" | "zoom";
  durationMs: number;
};

export type ContentProvenance = {
  blueprintId: Id;
  storyboardCardId: Id;
  sourceBlockIds: Id[];
  policy: "exact" | "normalize";
  generatedBy: string;
  mustKeep?: boolean;
};

export type SlideContentLink = {
  blueprintId: Id;
  storyboardCardId: Id;
  sourceBlockIds: Id[];
  generatedBy: string;
  contentLocked?: boolean;
  designLocked?: boolean;
};

export type ElementBase = {
  id: Id;
  name: string;
  rect: Rect;
  opacity: number;
  visible: boolean;
  locked: boolean;
  zIndex: number;
  /** Optional persistent group identity used by the editor for grouped selection/movement. */
  groupId?: Id;
  /** Native element intentionally layered above an Exact Legacy slide. Imported heuristic mappings leave this unset. */
  legacyOverlay?: boolean;
  animation?: ElementAnimation;
  /** Link back to the source content used by Content Intelligence. */
  contentSource?: ContentProvenance;
};

export type TextStyle = {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  align: "right" | "center" | "left";
  lineHeight: number;
  letterSpacing: number;
  direction: "rtl" | "ltr";
};

export type TextElement = ElementBase & {
  type: "text";
  text: string;
  style: TextStyle;
  /** When enabled the editor/runtime may reduce rendered font size to avoid overflow without changing the authored font token. */
  autoFit?: boolean;
};

export type ImageElement = ElementBase & {
  type: "image";
  assetId: Id;
  fit: "contain" | "cover" | "fill";
  keepAspectRatio: boolean;
  borderRadius: number;
};

export type MediaFade = {
  fadeInMs: number;
  fadeOutMs: number;
};

export type VideoElement = ElementBase & {
  type: "video";
  assetId: Id;
  fit: "contain" | "cover" | "fill";
  autoplay: boolean;
  timelineStartMs?: number;
  muted: boolean;
  loop: boolean;
  controls: boolean;
  startAt: number;
  endAt?: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
  playbackRate: number;
  borderRadius: number;
};

export type AudioTrackRole = "narration" | "music" | "sfx" | "generic";

export type AudioElement = ElementBase & {
  type: "audio";
  assetId: Id;
  autoplay: boolean;
  timelineStartMs?: number;
  loop: boolean;
  controls: boolean;
  startAt: number;
  endAt?: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
  trackRole: AudioTrackRole;
  duckUnderVoiceOver: boolean;
};

export type BulletListElement = ElementBase & {
  type: "bulletList";
  items: string[];
  bulletStyle: "disc" | "number" | "check";
  gap: number;
  style: TextStyle;
};

export type CardElement = ElementBase & {
  type: "card";
  title: string;
  body: string;
  background: string;
  borderColor: string;
  accentColor: string;
  borderRadius: number;
  titleColor: string;
  bodyColor: string;
};

export type ShapeElement = ElementBase & {
  type: "shape";
  shape: "rectangle" | "circle" | "line";
  fill: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
};

export type QuestionElement = ElementBase & {
  type: "question";
  question: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
  showAnswer: boolean;
  accentColor: string;
};

export type NoteElement = ElementBase & {
  type: "note";
  text: string;
  variant: "info" | "success" | "warning" | "accent";
};

export type ComparisonElement = ElementBase & {
  type: "comparison";
  leftTitle: string;
  rightTitle: string;
  leftItems: string[];
  rightItems: string[];
  accentColor: string;
};

export type ReadingElement = ElementBase & {
  type: "reading";
  title: string;
  passage: string;
  accentColor: string;
};

export type SlideVoiceOver = {
  assetId: Id;
  autoplay: boolean;
  timelineStartMs?: number;
  loop: boolean;
  startAt: number;
  endAt?: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
};

export type SlideElement =
  | TextElement
  | ImageElement
  | VideoElement
  | AudioElement
  | BulletListElement
  | CardElement
  | ShapeElement
  | QuestionElement
  | NoteElement
  | ComparisonElement
  | ReadingElement;

export type SlideBackground =
  | { type: "color"; value: string }
  | { type: "gradient"; value: string }
  | { type: "image"; assetId: Id }
  | { type: "video"; assetId: Id };


export type LegacyReference = {
  kind: "html" | "dna-reconstruction" | "exact-html";
  label: string;
  html: string;
  /** True when the reference is built from the original DOM/CSS and its resolved package assets. */
  exact?: boolean;
  /** Original file path inside an imported package when available. */
  sourcePath?: string;
};


export type LegacyPatch = {
  id: Id;
  nodeId: string;
  kind: "text" | "style" | "attribute" | "visibility";
  property?: string;
  value?: string;
  assetId?: Id;
  /** Optional interaction-state scope. Omitted means the patch applies to every state. */
  stateId?: Id;
};

export type LegacyInteractionTrigger = "initial" | "click" | "with-previous" | "after-previous" | "auto";

export type LegacyInteractionSnapshot = {
  title?: string;
  section?: string;
  mainLines?: string[];
  bullets?: string[];
  lead?: string;
  explain?: string;
  question?: string;
  note?: string;
  teacher?: string;
  focus?: string;
  scene?: string;
  visible?: string[];
  active?: string | string[] | null;
  source?: number | string | null;
  sourceAssetToken?: string;
  image?: string;
  video?: string | null;
  camera?: { scale?: number; x?: number; y?: number };
  /** Safe, script-free fallback snapshot captured from an isolated legacy runtime. */
  capturedBodyHtml?: string;
  /** Compact screen-only snapshot for multi-screen legacy lessons. */
  capturedTargetHtml?: string;
};

export type LegacyInteractionState = {
  id: Id;
  label: string;
  order: number;
  trigger: LegacyInteractionTrigger;
  delayMs?: number;
  /** Optional real timeline marker for this teaching step. */
  atMs?: number;
  snapshot: LegacyInteractionSnapshot;
};

export type LegacyInteractionSequence = {
  version: 1;
  template: LegacyReference;
  initialStateId: Id;
  states: LegacyInteractionState[];
};

export type LegacyFidelity = {
  score: number;
  grade: "HIGH" | "MEDIUM" | "LOW";
  matchedSignals: string[];
  warnings: string[];
  reference?: LegacyReference;
};

export type Slide = {
  id: Id;
  name: string;
  background: SlideBackground;
  elements: SlideElement[];
  durationMs?: number;
  transition?: SlideTransition;
  notes?: string;
  voiceOver?: SlideVoiceOver;
  /** Optional master assignment. If absent, section/default master resolution is used. */
  masterId?: Id;
  /** When true, the resolved master background is used behind this slide. */
  inheritMasterBackground?: boolean;
  /** Stable lineage for selective regeneration in future phases. */
  contentLink?: SlideContentLink;
  source?: {
    kind: "native" | "legacy-html" | "merged";
    origin?: string;
    legacyScreenId?: string;
    fidelity?: LegacyFidelity;
    /** Imported legacy slides default to the exact source view until the user explicitly switches to editable mode. */
    preserveOriginalLayout?: boolean;
    /** Non-destructive edits applied on top of the exact legacy source. */
    legacyPatches?: LegacyPatch[];
    /** Compact base-template + click-state sequence for exact interactive legacy slides. */
    legacyInteraction?: LegacyInteractionSequence;
    /** Authoring-only legacy runtime source. May contain scripts and is executed only in a no-network sandbox for interaction capture. */
    legacyCaptureSource?: LegacyReference;
    /** Target screen inside a shared legacy runtime source. Keeps one runtime source reusable across many imported slides. */
    legacyCaptureScreenIndex?: number;
  };
};

export type Asset = {
  id: Id;
  kind: "image" | "video" | "audio" | "other";
  fileName: string;
  mimeType?: string;
  sourcePath?: string;
  embedded?: boolean;
  dataUrl?: string;
  /** Runtime-only URL backed by native cache or a browser Blob URL. Not portable and must not be treated as project payload. */
  runtimeUrl?: string;
  /** Native cache path used only by the current desktop session. */
  nativeCachePath?: string;
  width?: number;
  height?: number;
  /** Optional duration extracted from the original media without modifying it. */
  durationMs?: number;
  /** Normalized peak amplitudes (0..1) used only for waveform visualization. */
  waveform?: number[];
};

export type Theme = {
  id: Id;
  name: string;
  colors: {
    background: string;
    text: string;
    primary: string;
    secondary: string;
    accent: string;
    card: string;
  };
  typography: {
    headingFont: string;
    bodyFont: string;
    direction: "rtl" | "ltr";
  };
};

export type ProjectSection = {
  id: Id;
  name: string;
  slideIds: Id[];
  /** Optional master inherited by slides in this section. */
  masterId?: Id;
};

export type MasterSlide = {
  id: Id;
  name: string;
  background?: SlideBackground;
  elements: SlideElement[];
  createdAt: string;
  updatedAt: string;
};

export type ComponentCategory = "branding" | "content" | "question" | "media" | "decorative" | "custom";

export type ReusableComponent = {
  id: Id;
  name: string;
  category: ComponentCategory;
  /** Elements are stored normalized to the component's local origin. */
  elements: SlideElement[];
  /** Asset snapshots make the component portable across projects. */
  assets: Asset[];
  bounds: { width: number; height: number };
  createdAt: string;
  updatedAt: string;
};

export type StudioProject = {
  format: "ecs-project";
  schemaVersion: 5;
  id: Id;
  title: string;
  canvas: CanvasSize;
  theme: Theme;
  slides: Slide[];
  sections: ProjectSection[];
  assets: Asset[];
  masters: MasterSlide[];
  defaultMasterId?: Id;
  components: ReusableComponent[];
  metadata: {
    createdAt: string;
    updatedAt: string;
    importedFrom?: string[];
    engineVersion?: string;
    migratedFromSchema?: number;
    lastHealthCheckAt?: string;
  };
};
