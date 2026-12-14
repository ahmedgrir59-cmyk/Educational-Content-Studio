import type { AnimationEntrance, Asset, Id, MasterSlide, ProjectSection, ReusableComponent, Slide, SlideElement, SlideBackground, SlideTransition, SlideVoiceOver, Theme, LegacyPatch, LegacyInteractionTrigger, LegacyInteractionSequence } from "./types.js";

export type StudioAtomicCommand =
  | { type: "project.rename"; title: string }
  | { type: "project.addImportedFrom"; sources: string[] }
  | { type: "project.addSection"; section: ProjectSection }
  | { type: "project.setTheme"; theme: Theme; restyle?: boolean }
  | { type: "master.add"; master: MasterSlide }
  | { type: "master.remove"; masterId: Id }
  | { type: "master.setDefault"; masterId?: Id }
  | { type: "slide.setMaster"; slideId: Id; masterId?: Id; inheritBackground?: boolean }
  | { type: "section.setMaster"; sectionId: Id; masterId?: Id }
  | { type: "component.add"; component: ReusableComponent }
  | { type: "component.remove"; componentId: Id }
  | { type: "component.rename"; componentId: Id; name: string }
  | { type: "asset.add"; asset: Asset }
  | { type: "asset.remove"; assetId: Id }
  | { type: "slide.add"; slide: Slide; index?: number }
  | { type: "slide.delete"; slideId: Id }
  | { type: "slide.replace"; slideId: Id; slide: Slide }
  | { type: "slide.duplicate"; slideId: Id; newSlideId: Id; index?: number }
  | { type: "slide.move"; slideId: Id; toIndex: number }
  | { type: "slide.rename"; slideId: Id; name: string }
  | { type: "slide.setBackground"; slideId: Id; background: SlideBackground }
  | { type: "slide.setDurationMs"; slideId: Id; durationMs: number }
  | { type: "slide.setTransition"; slideId: Id; transition: SlideTransition }
  | { type: "slide.setVoiceOver"; slideId: Id; voiceOver: SlideVoiceOver }
  | { type: "slide.clearVoiceOver"; slideId: Id }
  | { type: "legacy.patchUpsert"; slideId: Id; patch: LegacyPatch }
  | { type: "legacy.patchRemove"; slideId: Id; patchId: Id }
  | { type: "legacy.patchRemoveNode"; slideId: Id; nodeId: string }
  | { type: "legacy.patchClear"; slideId: Id }
  | { type: "legacy.interactionStateUpdate"; slideId: Id; stateId: Id; trigger: LegacyInteractionTrigger; delayMs?: number; atMs?: number | null }
  | { type: "legacy.interactionReplace"; slideId: Id; interaction: LegacyInteractionSequence }
  | { type: "element.add"; slideId: Id; element: SlideElement }
  | { type: "element.delete"; slideId: Id; elementId: Id }
  | { type: "element.duplicate"; slideId: Id; elementId: Id; newElementId: Id }
  | { type: "element.move"; slideId: Id; elementId: Id; x: number; y: number }
  | { type: "element.resize"; slideId: Id; elementId: Id; width: number; height: number }
  | { type: "element.rotate"; slideId: Id; elementId: Id; rotation: number }
  | { type: "element.setZIndex"; slideId: Id; elementId: Id; zIndex: number }
  | { type: "element.setVisible"; slideId: Id; elementId: Id; visible: boolean }
  | { type: "element.setLocked"; slideId: Id; elementId: Id; locked: boolean }
  | { type: "element.setOpacity"; slideId: Id; elementId: Id; opacity: number }
  | { type: "element.setGroupId"; slideId: Id; elementId: Id; groupId?: Id }
  | { type: "element.setAnimation"; slideId: Id; elementId: Id; enabled: boolean; entrance: AnimationEntrance; delayMs: number; durationMs: number; revealOrder: number }
  | { type: "text.setContent"; slideId: Id; elementId: Id; text: string }
  | { type: "text.setFontSize"; slideId: Id; elementId: Id; fontSize: number }
  | { type: "text.setFontFamily"; slideId: Id; elementId: Id; fontFamily: string }
  | { type: "text.setFontWeight"; slideId: Id; elementId: Id; fontWeight: number }
  | { type: "text.setColor"; slideId: Id; elementId: Id; color: string }
  | { type: "text.setAlign"; slideId: Id; elementId: Id; align: "right" | "center" | "left" }
  | { type: "text.setLineHeight"; slideId: Id; elementId: Id; lineHeight: number }
  | { type: "text.setAutoFit"; slideId: Id; elementId: Id; autoFit: boolean }
  | { type: "image.setFit"; slideId: Id; elementId: Id; fit: "contain" | "cover" | "fill" }
  | { type: "image.setBorderRadius"; slideId: Id; elementId: Id; borderRadius: number }
  | { type: "video.setFit"; slideId: Id; elementId: Id; fit: "contain" | "cover" | "fill" }
  | { type: "video.setAutoplay"; slideId: Id; elementId: Id; autoplay: boolean }
  | { type: "video.setTimelineStartMs"; slideId: Id; elementId: Id; timelineStartMs: number }
  | { type: "video.setMuted"; slideId: Id; elementId: Id; muted: boolean }
  | { type: "video.setLoop"; slideId: Id; elementId: Id; loop: boolean }
  | { type: "video.setControls"; slideId: Id; elementId: Id; controls: boolean }
  | { type: "video.setStartAt"; slideId: Id; elementId: Id; startAt: number }
  | { type: "video.setEndAt"; slideId: Id; elementId: Id; endAt?: number }
  | { type: "video.setVolume"; slideId: Id; elementId: Id; volume: number }
  | { type: "video.setFade"; slideId: Id; elementId: Id; fadeInMs: number; fadeOutMs: number }
  | { type: "video.setPlaybackRate"; slideId: Id; elementId: Id; playbackRate: number }
  | { type: "video.setBorderRadius"; slideId: Id; elementId: Id; borderRadius: number }
  | { type: "audio.setAutoplay"; slideId: Id; elementId: Id; autoplay: boolean }
  | { type: "audio.setTimelineStartMs"; slideId: Id; elementId: Id; timelineStartMs: number }
  | { type: "audio.setLoop"; slideId: Id; elementId: Id; loop: boolean }
  | { type: "audio.setControls"; slideId: Id; elementId: Id; controls: boolean }
  | { type: "audio.setStartAt"; slideId: Id; elementId: Id; startAt: number }
  | { type: "audio.setEndAt"; slideId: Id; elementId: Id; endAt?: number }
  | { type: "audio.setVolume"; slideId: Id; elementId: Id; volume: number }
  | { type: "audio.setFade"; slideId: Id; elementId: Id; fadeInMs: number; fadeOutMs: number }
  | { type: "audio.setTrackRole"; slideId: Id; elementId: Id; trackRole: "narration" | "music" | "sfx" | "generic" }
  | { type: "audio.setDuckUnderVoiceOver"; slideId: Id; elementId: Id; duckUnderVoiceOver: boolean }
  | { type: "list.addItem"; slideId: Id; elementId: Id; text?: string }
  | { type: "list.updateItem"; slideId: Id; elementId: Id; index: number; text: string }
  | { type: "list.deleteItem"; slideId: Id; elementId: Id; index: number }
  | { type: "list.setBulletStyle"; slideId: Id; elementId: Id; bulletStyle: "disc" | "number" | "check" }
  | { type: "card.setTitle"; slideId: Id; elementId: Id; title: string }
  | { type: "card.setBody"; slideId: Id; elementId: Id; body: string }
  | { type: "card.setBackground"; slideId: Id; elementId: Id; background: string }
  | { type: "card.setAccentColor"; slideId: Id; elementId: Id; accentColor: string }
  | { type: "card.setBorderRadius"; slideId: Id; elementId: Id; borderRadius: number }
  | { type: "shape.setKind"; slideId: Id; elementId: Id; shape: "rectangle" | "circle" | "line" }
  | { type: "shape.setFill"; slideId: Id; elementId: Id; fill: string }
  | { type: "shape.setBorderColor"; slideId: Id; elementId: Id; borderColor: string }
  | { type: "shape.setBorderWidth"; slideId: Id; elementId: Id; borderWidth: number }
  | { type: "shape.setBorderRadius"; slideId: Id; elementId: Id; borderRadius: number }
  | { type: "question.setQuestion"; slideId: Id; elementId: Id; question: string }
  | { type: "question.addChoice"; slideId: Id; elementId: Id; text?: string }
  | { type: "question.updateChoice"; slideId: Id; elementId: Id; index: number; text: string }
  | { type: "question.deleteChoice"; slideId: Id; elementId: Id; index: number }
  | { type: "question.setCorrectIndex"; slideId: Id; elementId: Id; correctIndex: number }
  | { type: "question.setExplanation"; slideId: Id; elementId: Id; explanation: string }
  | { type: "question.setShowAnswer"; slideId: Id; elementId: Id; showAnswer: boolean }
  | { type: "question.setAccentColor"; slideId: Id; elementId: Id; accentColor: string }
  | { type: "note.setText"; slideId: Id; elementId: Id; text: string }
  | { type: "note.setVariant"; slideId: Id; elementId: Id; variant: "info" | "success" | "warning" | "accent" }
  | { type: "comparison.setTitle"; slideId: Id; elementId: Id; side: "left" | "right"; title: string }
  | { type: "comparison.addItem"; slideId: Id; elementId: Id; side: "left" | "right"; text?: string }
  | { type: "comparison.updateItem"; slideId: Id; elementId: Id; side: "left" | "right"; index: number; text: string }
  | { type: "comparison.deleteItem"; slideId: Id; elementId: Id; side: "left" | "right"; index: number }
  | { type: "comparison.setAccentColor"; slideId: Id; elementId: Id; accentColor: string }
  | { type: "reading.setTitle"; slideId: Id; elementId: Id; title: string }
  | { type: "reading.setPassage"; slideId: Id; elementId: Id; passage: string }
  | { type: "reading.setAccentColor"; slideId: Id; elementId: Id; accentColor: string };

export type StudioCommand = StudioAtomicCommand | { type: "batch"; commands: StudioAtomicCommand[] };
