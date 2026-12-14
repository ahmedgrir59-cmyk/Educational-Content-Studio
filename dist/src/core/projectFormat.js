import { ENGINE_VERSION, PROJECT_SCHEMA_VERSION } from "./version.js";
import { buildRevealInteractionFromReference } from "./legacyInteractions.js";
export const ECS_PROJECT_FORMAT = "ecs-project";
export const CURRENT_SCHEMA_VERSION = PROJECT_SCHEMA_VERSION;
function clone(value) { return structuredClone(value); }
function isObject(value) { return !!value && typeof value === "object" && !Array.isArray(value); }
function validateCurrentShape(value) {
    if (!isObject(value))
        return false;
    return value.format === ECS_PROJECT_FORMAT
        && value.schemaVersion === CURRENT_SCHEMA_VERSION
        && typeof value.id === "string"
        && typeof value.title === "string"
        && isObject(value.canvas)
        && Array.isArray(value.slides)
        && Array.isArray(value.sections)
        && Array.isArray(value.assets)
        && Array.isArray(value.masters)
        && Array.isArray(value.components)
        && isObject(value.theme)
        && isObject(value.metadata);
}
const PROJECT_LIMITS = { slides: 5000, elementsPerSlide: 5000, assets: 20000, interactionStates: 2000, dataUrlChars: 96 * 1024 * 1024 };
function finiteRect(value) { return value && [value.x, value.y, value.width, value.height, value.rotation].every((n) => typeof n === "number" && Number.isFinite(n)) && value.width >= 0 && value.height >= 0; }
function assertProjectSafety(project) {
    if (!Number.isFinite(project.canvas?.width) || !Number.isFinite(project.canvas?.height) || project.canvas.width < 100 || project.canvas.height < 100 || project.canvas.width > 20000 || project.canvas.height > 20000)
        throw new Error("أبعاد Canvas غير صالحة أو خارج الحدود الآمنة");
    if (project.slides.length > PROJECT_LIMITS.slides)
        throw new Error(`عدد الشرائح يتجاوز الحد الآمن ${PROJECT_LIMITS.slides}`);
    if (project.assets.length > PROJECT_LIMITS.assets)
        throw new Error(`عدد الـAssets يتجاوز الحد الآمن ${PROJECT_LIMITS.assets}`);
    const slideIds = new Set(), elementIds = new Set(), assetIds = new Set();
    for (const asset of project.assets) {
        if (!asset?.id || assetIds.has(asset.id))
            throw new Error(`Asset ID مفقود أو مكرر: ${asset?.id ?? "?"}`);
        assetIds.add(asset.id);
        if (asset.dataUrl && asset.dataUrl.length > PROJECT_LIMITS.dataUrlChars)
            throw new Error(`Asset مدمج أكبر من الحد الآمن داخل JSON: ${asset.fileName}`);
    }
    for (const slide of project.slides) {
        if (!slide?.id || slideIds.has(slide.id))
            throw new Error(`Slide ID مفقود أو مكرر: ${slide?.id ?? "?"}`);
        slideIds.add(slide.id);
        if (!Array.isArray(slide.elements) || slide.elements.length > PROJECT_LIMITS.elementsPerSlide)
            throw new Error(`عدد عناصر الشريحة ${slide.name || slide.id} خارج الحد الآمن`);
        for (const element of slide.elements) {
            if (!element?.id || elementIds.has(element.id))
                throw new Error(`Element ID مفقود أو مكرر: ${element?.id ?? "?"}`);
            elementIds.add(element.id);
            if (!finiteRect(element.rect))
                throw new Error(`هندسة عنصر غير صالحة: ${element.id}`);
        }
        const states = slide.source?.legacyInteraction?.states;
        if (states && states.length > PROJECT_LIMITS.interactionStates)
            throw new Error(`عدد حالات التفاعل في الشريحة يتجاوز الحد الآمن: ${slide.name}`);
    }
    for (const section of project.sections) {
        if (!section?.id || !Array.isArray(section.slideIds) || section.slideIds.some(id => !slideIds.has(id)))
            throw new Error(`Section غير صالح أو يشير إلى شريحة غير موجودة: ${section?.id ?? "?"}`);
    }
}
function normalizeProject(project) {
    const next = clone(project);
    next.format = ECS_PROJECT_FORMAT;
    next.schemaVersion = CURRENT_SCHEMA_VERSION;
    next.sections ??= [];
    next.assets ??= [];
    next.masters ??= [];
    next.components ??= [];
    for (const master of next.masters) {
        master.elements ??= [];
        master.createdAt ??= new Date().toISOString();
        master.updatedAt ??= master.createdAt;
        for (const element of master.elements)
            element.locked = true;
    }
    for (const component of next.components) {
        component.elements ??= [];
        component.assets ??= [];
        component.bounds ??= { width: 0, height: 0 };
        component.createdAt ??= new Date().toISOString();
        component.updatedAt ??= component.createdAt;
    }
    if (next.defaultMasterId && !next.masters.some(master => master.id === next.defaultMasterId))
        delete next.defaultMasterId;
    next.metadata ??= { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    next.metadata.engineVersion = ENGINE_VERSION;
    for (const slide of next.slides) {
        slide.elements ??= [];
        if (slide.source) {
            slide.source.legacyPatches ??= [];
            if (!slide.source.legacyInteraction && slide.source.preserveOriginalLayout && slide.source.fidelity?.reference) {
                const recovered = buildRevealInteractionFromReference(slide.source.fidelity.reference, slide.id);
                if (recovered)
                    slide.source.legacyInteraction = recovered;
            }
            if (slide.source.legacyInteraction) {
                slide.source.legacyInteraction.states ??= [];
                slide.source.legacyInteraction.states.sort((a, b) => a.order - b.order);
                if (!slide.source.legacyInteraction.states.some(state => state.id === slide.source.legacyInteraction.initialStateId)) {
                    slide.source.legacyInteraction.initialStateId = slide.source.legacyInteraction.states[0]?.id ?? "";
                }
            }
        }
        slide.background ??= { type: "color", value: "#F7F8FC" };
        slide.durationMs ??= 10000;
        slide.transition ??= { type: "fade", durationMs: 350 };
        if (slide.voiceOver) {
            slide.voiceOver.fadeInMs ??= 0;
            slide.voiceOver.fadeOutMs ??= 0;
        }
        for (const element of slide.elements) {
            if (element.type === "video") {
                element.fadeInMs ??= 0;
                element.fadeOutMs ??= 0;
                element.playbackRate ??= 1;
            }
            else if (element.type === "audio") {
                element.fadeInMs ??= 0;
                element.fadeOutMs ??= 0;
                element.trackRole ??= "generic";
                element.duckUnderVoiceOver ??= false;
            }
        }
    }
    for (const asset of next.assets) {
        if (asset.runtimeUrl?.startsWith("blob:"))
            delete asset.runtimeUrl;
        if (asset.waveform)
            asset.waveform = asset.waveform.slice(0, 160).map(value => Math.max(0, Math.min(1, Number(value) || 0)));
        if (asset.durationMs != null)
            asset.durationMs = Math.max(0, Number(asset.durationMs) || 0);
    }
    assertProjectSafety(next);
    return next;
}
export function migrateProjectData(value) {
    if (!isObject(value))
        throw new Error("ملف المشروع غير صالح");
    const version = typeof value.schemaVersion === "number" ? value.schemaVersion : 0;
    if (version === CURRENT_SCHEMA_VERSION) {
        if (!validateCurrentShape(value))
            throw new Error("صيغة ECS الحالية غير مكتملة أو تالفة");
        return { project: normalizeProject(value), migrated: false, fromVersion: version, warnings: [] };
    }
    if (version === 1 || version === 2 || version === 3 || version === 4) {
        const legacy = clone(value);
        if (!Array.isArray(legacy.slides) || !Array.isArray(legacy.assets) || !legacy.canvas || !legacy.theme) {
            throw new Error(`مشروع ECS v${version} تالف أو غير مكتمل`);
        }
        const now = new Date().toISOString();
        legacy.format = ECS_PROJECT_FORMAT;
        legacy.schemaVersion = CURRENT_SCHEMA_VERSION;
        legacy.sections ??= [];
        legacy.masters ??= [];
        legacy.components ??= [];
        legacy.metadata ??= { createdAt: now, updatedAt: now };
        legacy.metadata.createdAt ??= now;
        legacy.metadata.updatedAt ??= now;
        legacy.metadata.engineVersion = ENGINE_VERSION;
        legacy.metadata.migratedFromSchema = version;
        const project = normalizeProject(legacy);
        return {
            project,
            migrated: true,
            fromVersion: version,
            warnings: [`تمت ترقية المشروع تلقائيًا من ECS schema v${version} إلى v${CURRENT_SCHEMA_VERSION}. احفظه لتثبيت الصيغة الجديدة.`],
        };
    }
    throw new Error(`إصدار مشروع غير مدعوم: schemaVersion ${version || "غير معروف"}`);
}
export function serializeProject(project) {
    const normalized = normalizeProject(project);
    return JSON.stringify(normalized, null, 2);
}
export function parseProjectText(text) {
    let value;
    try {
        value = JSON.parse(text);
    }
    catch {
        throw new Error("الملف ليس JSON صالحًا");
    }
    return migrateProjectData(value);
}
export function isSupportedProject(value) {
    try {
        migrateProjectData(value);
        return true;
    }
    catch {
        return false;
    }
}
