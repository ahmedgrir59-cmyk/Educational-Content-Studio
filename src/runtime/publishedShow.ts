import { ENGINE_VERSION } from "../core/version.js";
import { resolveMasterForSlide, resolvedSlideBackground } from "../core/themeSystem.js";
import type { Asset, LegacyInteractionSequence, LegacyPatch, LegacyReference, SlideBackground, SlideElement, SlideTransition, SlideVoiceOver, StudioProject, Theme } from "../core/types.js";

export const ECS_SHOW_FORMAT = "ecs-show" as const;
export const ECS_SHOW_RUNTIME_VERSION = 1;

export type PublishedShowSlide = {
  id: string;
  name: string;
  background: SlideBackground;
  elements: SlideElement[];
  masterElements: SlideElement[];
  durationMs: number;
  transition: SlideTransition;
  notes?: string;
  voiceOver?: SlideVoiceOver;
  legacy?: {
    reference: Pick<LegacyReference, "kind" | "label" | "html" | "exact" | "sourcePath">;
    patches: LegacyPatch[];
    interaction?: LegacyInteractionSequence;
  };
};

export type PublishedShow = {
  format: typeof ECS_SHOW_FORMAT;
  runtimeVersion: number;
  sourceProjectId: string;
  title: string;
  canvas: StudioProject["canvas"];
  theme: Theme;
  slides: PublishedShowSlide[];
  sections: { id: string; name: string; slideIds: string[] }[];
  assets: Asset[];
  metadata: {
    engineVersion: string;
    sourceSchemaVersion: number;
    publishedAt: string;
  };
};

export type PublishedShowCompilation = {
  show: PublishedShow;
  warnings: string[];
};

function clone<T>(value: T): T { return structuredClone(value); }

function cleanElement(element: SlideElement): SlideElement {
  const next = clone(element) as SlideElement & { contentSource?: unknown; groupId?: unknown };
  delete next.contentSource;
  delete next.groupId;
  // Locking is an authoring concern. Runtime elements are never editable.
  next.locked = false;
  return next;
}

function cleanAsset(asset: Asset): Asset {
  const next = clone(asset);
  // waveform is editor-only visualization metadata; publish runtime does not need it.
  delete next.waveform;
  // Keep runtimeUrl/nativeCachePath temporarily for in-session teaching and native publish.
  // Rust strips session-specific paths before a portable .ecsshow is encrypted.
  return next;
}

function collectElementAssetIds(elements: SlideElement[], ids: Set<string>) {
  for (const element of elements) {
    if (element.type === "image" || element.type === "video" || element.type === "audio") ids.add(element.assetId);
  }
}

function legacyTokenPaths(html: string) {
  const paths = new Set<string>();
  const ids = new Set<string>();
  html.replace(/ecs-asset:\/\/([^"'()\s<>]+)/g, (_full, encoded) => {
    try { paths.add(decodeURIComponent(String(encoded)).replace(/\\/g, "/")); } catch {}
    return _full;
  });
  html.replace(/ecs-project-asset:\/\/([^"'()\s<>]+)/g, (_full, encoded) => {
    try { ids.add(decodeURIComponent(String(encoded))); } catch {}
    return _full;
  });
  return { paths, ids };
}

function hasPortablePayload(asset: Asset) {
  return !!asset.dataUrl || !!asset.nativeCachePath;
}

export function compilePublishedShow(project: StudioProject, now = new Date()): PublishedShowCompilation {
  const warnings: string[] = [];
  const assetIds = new Set<string>();
  const assetsBySourcePath = new Map(project.assets.filter(a => a.sourcePath).map(a => [a.sourcePath!.replace(/\\/g, "/"), a] as const));
  const assetsById = new Map(project.assets.map(a => [a.id, a] as const));

  const slides: PublishedShowSlide[] = project.slides.map(slide => {
    const master = resolveMasterForSlide(project, slide);
    const masterElements = (master?.elements ?? []).map(cleanElement);
    const elements = slide.elements.map(cleanElement);
    const background = clone(resolvedSlideBackground(project, slide));

    if (background.type === "image" || background.type === "video") assetIds.add(background.assetId);
    collectElementAssetIds(masterElements, assetIds);
    collectElementAssetIds(elements, assetIds);
    if (slide.voiceOver) assetIds.add(slide.voiceOver.assetId);

    let legacy: PublishedShowSlide["legacy"];
    const reference = slide.source?.fidelity?.reference;
    if (slide.source?.preserveOriginalLayout && reference && (reference.kind === "exact-html" || reference.exact)) {
      legacy = {
        reference: {
          kind: reference.kind,
          label: reference.label,
          html: reference.html,
          exact: reference.exact,
          sourcePath: reference.sourcePath,
        },
        patches: clone(slide.source.legacyPatches ?? []),
        interaction: slide.source.legacyInteraction ? clone(slide.source.legacyInteraction) : undefined,
      };
      for (const patch of legacy.patches) if (patch.assetId) assetIds.add(patch.assetId);
      const tokenSources=[reference.html,legacy.interaction?.template.html??""];
      for(const html of tokenSources){
        const tokens = legacyTokenPaths(html);
        for (const id of tokens.ids) assetIds.add(id);
        for (const sourcePath of tokens.paths) {
          const asset = assetsBySourcePath.get(sourcePath);
          if (asset) assetIds.add(asset.id);
          else warnings.push(`الشريحة «${slide.name}» تشير إلى Asset قديم غير موجود: ${sourcePath}`);
        }
      }
      for(const state of legacy.interaction?.states??[]){
        const token=state.snapshot.sourceAssetToken;
        if(token?.startsWith("ecs-asset://")){
          try{const sourcePath=decodeURIComponent(token.slice("ecs-asset://".length)).replace(/\\/g,"/");const asset=assetsBySourcePath.get(sourcePath);if(asset)assetIds.add(asset.id);}catch{}
        }
        for(const capturedHtml of [state.snapshot.capturedTargetHtml,state.snapshot.capturedBodyHtml])if(capturedHtml){
          const captured=legacyTokenPaths(capturedHtml);
          for(const id of captured.ids) assetIds.add(id);
          for(const sourcePath of captured.paths){
            const asset=assetsBySourcePath.get(sourcePath);
            if(asset) assetIds.add(asset.id);
            else warnings.push(`الشريحة «${slide.name}» تشير إلى Asset ملتقط غير موجود: ${sourcePath}`);
          }
        }
      }
    }

    return {
      id: slide.id,
      name: slide.name,
      background,
      elements,
      masterElements,
      durationMs: Math.max(1000, slide.durationMs ?? 10000),
      transition: clone(slide.transition ?? { type: "fade", durationMs: 350 }),
      notes: slide.notes,
      voiceOver: slide.voiceOver ? clone(slide.voiceOver) : undefined,
      legacy,
    };
  });

  const assets: Asset[] = [];
  for (const id of assetIds) {
    const asset = assetsById.get(id);
    if (!asset) {
      warnings.push(`Asset مستخدم في العرض لكنه غير موجود: ${id}`);
      continue;
    }
    if (!hasPortablePayload(asset)) warnings.push(`الوسيط «${asset.fileName}» لا يملك بيانات قابلة للتضمين حاليًا.`);
    assets.push(cleanAsset(asset));
  }

  const slideIds = new Set(slides.map(s => s.id));
  const sections = project.sections
    .map(section => ({ id: section.id, name: section.name, slideIds: section.slideIds.filter(id => slideIds.has(id)) }))
    .filter(section => section.slideIds.length > 0);

  return {
    show: {
      format: ECS_SHOW_FORMAT,
      runtimeVersion: ECS_SHOW_RUNTIME_VERSION,
      sourceProjectId: project.id,
      title: project.title,
      canvas: clone(project.canvas),
      theme: clone(project.theme),
      slides,
      sections,
      assets,
      metadata: {
        engineVersion: ENGINE_VERSION,
        sourceSchemaVersion: project.schemaVersion,
        publishedAt: now.toISOString(),
      },
    },
    warnings,
  };
}

export function serializePublishedShow(show: PublishedShow) {
  return JSON.stringify(show);
}

const SHOW_LIMITS = {
  slides: 5000,
  elementsPerSlide: 5000,
  assets: 20000,
  interactionStates: 2000,
  dataUrlChars: 96 * 1024 * 1024,
};

function finiteShowRect(value: any) {
  return value && [value.x, value.y, value.width, value.height, value.rotation].every((n: unknown) => typeof n === "number" && Number.isFinite(n)) && value.width >= 0 && value.height >= 0;
}

function assertPublishedShowSafety(show: PublishedShow) {
  if (!Number.isFinite(show.canvas?.width) || !Number.isFinite(show.canvas?.height) || show.canvas.width < 100 || show.canvas.height < 100 || show.canvas.width > 20000 || show.canvas.height > 20000) throw new Error("أبعاد عرض ECS غير صالحة أو خارج الحدود الآمنة");
  if (show.slides.length > SHOW_LIMITS.slides) throw new Error(`عدد شرائح العرض يتجاوز الحد الآمن ${SHOW_LIMITS.slides}`);
  if (show.assets.length > SHOW_LIMITS.assets) throw new Error(`عدد Assets في العرض يتجاوز الحد الآمن ${SHOW_LIMITS.assets}`);
  const slideIds = new Set<string>();
  const elementIds = new Set<string>();
  const assetIds = new Set<string>();
  for (const asset of show.assets) {
    if (!asset?.id || assetIds.has(asset.id)) throw new Error(`Asset ID مفقود أو مكرر داخل العرض: ${asset?.id ?? "?"}`);
    assetIds.add(asset.id);
    if (asset.dataUrl && asset.dataUrl.length > SHOW_LIMITS.dataUrlChars) throw new Error(`Asset مدمج أكبر من الحد الآمن داخل العرض: ${asset.fileName}`);
  }
  for (const slide of show.slides) {
    if (!slide?.id || slideIds.has(slide.id)) throw new Error(`Slide ID مفقود أو مكرر داخل العرض: ${slide?.id ?? "?"}`);
    slideIds.add(slide.id);
    if (!Array.isArray(slide.elements) || !Array.isArray(slide.masterElements) || slide.elements.length + slide.masterElements.length > SHOW_LIMITS.elementsPerSlide) throw new Error(`عدد عناصر الشريحة خارج الحد الآمن: ${slide.name ?? slide.id}`);
    for (const element of [...slide.masterElements, ...slide.elements]) {
      if (!element?.id || elementIds.has(element.id)) throw new Error(`Element ID مفقود أو مكرر داخل العرض: ${element?.id ?? "?"}`);
      elementIds.add(element.id);
      if (!finiteShowRect(element.rect)) throw new Error(`هندسة عنصر غير صالحة داخل العرض: ${element.id}`);
    }
    const states = slide.legacy?.interaction?.states;
    if (states && states.length > SHOW_LIMITS.interactionStates) throw new Error(`عدد حالات التفاعل في الشريحة يتجاوز الحد الآمن: ${slide.name}`);
  }
  for (const section of show.sections ?? []) {
    if (!section?.id || !Array.isArray(section.slideIds) || section.slideIds.some((id) => !slideIds.has(id))) throw new Error(`Section غير صالح داخل العرض: ${section?.id ?? "?"}`);
  }
}

export function parsePublishedShowText(text: string): PublishedShow {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error("ملف العرض لا يحتوي بيانات Runtime صالحة"); }
  if (!value || typeof value !== "object") throw new Error("صيغة العرض غير صالحة");
  const show = value as Partial<PublishedShow>;
  if (show.format !== ECS_SHOW_FORMAT) throw new Error("الملف ليس عرض ECS");
  if (show.runtimeVersion !== ECS_SHOW_RUNTIME_VERSION) throw new Error(`إصدار Runtime غير مدعوم: ${String(show.runtimeVersion ?? "?")}`);
  if (typeof show.title !== "string" || !show.canvas || !Array.isArray(show.slides) || !Array.isArray(show.assets) || !Array.isArray(show.sections) || !show.theme || !show.metadata) throw new Error("بيانات العرض ناقصة");
  assertPublishedShowSafety(show as PublishedShow);
  return show as PublishedShow;
}
