import { applyCommandInPlace } from "./reducer.js";
import { runProjectHealthCheck } from "./healthCheck.js";
export const ECS_COMMAND_API_PROTOCOL = "ecs-command-plan";
export const ECS_COMMAND_API_VERSION = 1;
export const MAX_PLAN_COMMANDS = 500;
export const MAX_PLAN_JSON_BYTES = 5 * 1024 * 1024;
export const supportedAtomicCommandTypes = [
    "project.rename",
    "project.addImportedFrom",
    "project.addSection",
    "project.setTheme",
    "master.add",
    "master.remove",
    "master.setDefault",
    "slide.setMaster",
    "section.setMaster",
    "component.add",
    "component.remove",
    "component.rename",
    "asset.add",
    "asset.remove",
    "slide.add",
    "slide.delete",
    "slide.duplicate",
    "slide.move",
    "slide.rename",
    "slide.setBackground",
    "slide.setDurationMs",
    "slide.setTransition",
    "slide.setVoiceOver",
    "slide.clearVoiceOver",
    "legacy.patchUpsert",
    "legacy.patchRemove",
    "legacy.patchRemoveNode",
    "legacy.patchClear",
    "legacy.interactionStateUpdate",
    "legacy.interactionReplace",
    "element.add",
    "element.delete",
    "element.duplicate",
    "element.move",
    "element.resize",
    "element.rotate",
    "element.setZIndex",
    "element.setVisible",
    "element.setLocked",
    "element.setOpacity",
    "element.setGroupId",
    "element.setAnimation",
    "text.setContent",
    "text.setFontSize",
    "text.setFontFamily",
    "text.setFontWeight",
    "text.setColor",
    "text.setAlign",
    "text.setLineHeight",
    "text.setAutoFit",
    "image.setFit",
    "image.setBorderRadius",
    "video.setFit",
    "video.setAutoplay",
    "video.setTimelineStartMs",
    "video.setMuted",
    "video.setLoop",
    "video.setControls",
    "video.setStartAt",
    "video.setEndAt",
    "video.setVolume",
    "video.setFade",
    "video.setPlaybackRate",
    "video.setBorderRadius",
    "audio.setAutoplay",
    "audio.setTimelineStartMs",
    "audio.setLoop",
    "audio.setControls",
    "audio.setStartAt",
    "audio.setEndAt",
    "audio.setVolume",
    "audio.setFade",
    "audio.setTrackRole",
    "audio.setDuckUnderVoiceOver",
    "list.addItem",
    "list.updateItem",
    "list.deleteItem",
    "list.setBulletStyle",
    "card.setTitle",
    "card.setBody",
    "card.setBackground",
    "card.setAccentColor",
    "card.setBorderRadius",
    "shape.setKind",
    "shape.setFill",
    "shape.setBorderColor",
    "shape.setBorderWidth",
    "shape.setBorderRadius",
    "question.setQuestion",
    "question.addChoice",
    "question.updateChoice",
    "question.deleteChoice",
    "question.setCorrectIndex",
    "question.setExplanation",
    "question.setShowAnswer",
    "question.setAccentColor",
    "note.setText",
    "note.setVariant",
    "comparison.setTitle",
    "comparison.addItem",
    "comparison.updateItem",
    "comparison.deleteItem",
    "comparison.setAccentColor",
    "reading.setTitle",
    "reading.setPassage",
    "reading.setAccentColor"
];
const supportedSet = new Set(supportedAtomicCommandTypes);
const commandFieldSpecs = {
    "project.rename": { "title": { "kind": "string" } },
    "project.addImportedFrom": { "sources": { "kind": "array" } },
    "project.addSection": { "section": { "kind": "object" } },
    "project.setTheme": { "theme": { "kind": "object" }, "restyle": { "kind": "boolean", "optional": true } },
    "master.add": { "master": { "kind": "object" } },
    "master.remove": { "masterId": { "kind": "string" } },
    "master.setDefault": { "masterId": { "kind": "string", "optional": true } },
    "slide.setMaster": { "slideId": { "kind": "string" }, "masterId": { "kind": "string", "optional": true }, "inheritBackground": { "kind": "boolean", "optional": true } },
    "section.setMaster": { "sectionId": { "kind": "string" }, "masterId": { "kind": "string", "optional": true } },
    "component.add": { "component": { "kind": "object" } },
    "component.remove": { "componentId": { "kind": "string" } },
    "component.rename": { "componentId": { "kind": "string" }, "name": { "kind": "string" } },
    "asset.add": { "asset": { "kind": "object" } },
    "asset.remove": { "assetId": { "kind": "string" } },
    "slide.add": { "slide": { "kind": "object" }, "index": { "kind": "number", "optional": true } },
    "slide.delete": { "slideId": { "kind": "string" } },
    "slide.duplicate": { "slideId": { "kind": "string" }, "newSlideId": { "kind": "string" }, "index": { "kind": "number", "optional": true } },
    "slide.move": { "slideId": { "kind": "string" }, "toIndex": { "kind": "number" } },
    "slide.rename": { "slideId": { "kind": "string" }, "name": { "kind": "string" } },
    "slide.setBackground": { "slideId": { "kind": "string" }, "background": { "kind": "object" } },
    "slide.setDurationMs": { "slideId": { "kind": "string" }, "durationMs": { "kind": "number" } },
    "slide.setTransition": { "slideId": { "kind": "string" }, "transition": { "kind": "object" } },
    "slide.setVoiceOver": { "slideId": { "kind": "string" }, "voiceOver": { "kind": "object" } },
    "slide.clearVoiceOver": { "slideId": { "kind": "string" } },
    "legacy.patchUpsert": { "slideId": { "kind": "string" }, "patch": { "kind": "object" } },
    "legacy.patchRemove": { "slideId": { "kind": "string" }, "patchId": { "kind": "string" } },
    "legacy.patchRemoveNode": { "slideId": { "kind": "string" }, "nodeId": { "kind": "string" } },
    "legacy.patchClear": { "slideId": { "kind": "string" } },
    "legacy.interactionStateUpdate": { "slideId": { "kind": "string" }, "stateId": { "kind": "string" }, "trigger": { "kind": "enum", "allowed": ["initial", "click", "with-previous", "after-previous", "auto"] }, "delayMs": { "kind": "number", "optional": true }, "atMs": { "kind": "number", "optional": true } },
    "legacy.interactionReplace": { "slideId": { "kind": "string" }, "interaction": { "kind": "object" } },
    "element.add": { "slideId": { "kind": "string" }, "element": { "kind": "object" } },
    "element.delete": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" } },
    "element.duplicate": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "newElementId": { "kind": "string" } },
    "element.move": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "x": { "kind": "number" }, "y": { "kind": "number" } },
    "element.resize": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "width": { "kind": "number" }, "height": { "kind": "number" } },
    "element.rotate": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "rotation": { "kind": "number" } },
    "element.setZIndex": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "zIndex": { "kind": "number" } },
    "element.setVisible": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "visible": { "kind": "boolean" } },
    "element.setLocked": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "locked": { "kind": "boolean" } },
    "element.setOpacity": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "opacity": { "kind": "number" } },
    "element.setGroupId": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "groupId": { "kind": "string", "optional": true } },
    "element.setAnimation": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "enabled": { "kind": "boolean" }, "entrance": { "kind": "string" }, "delayMs": { "kind": "number" }, "durationMs": { "kind": "number" }, "revealOrder": { "kind": "number" } },
    "text.setContent": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "text": { "kind": "string" } },
    "text.setFontSize": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fontSize": { "kind": "number" } },
    "text.setFontFamily": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fontFamily": { "kind": "string" } },
    "text.setFontWeight": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fontWeight": { "kind": "number" } },
    "text.setColor": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "color": { "kind": "string" } },
    "text.setAlign": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "align": { "kind": "enum", "allowed": ["right", "center", "left"] } },
    "text.setLineHeight": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "lineHeight": { "kind": "number" } },
    "text.setAutoFit": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "autoFit": { "kind": "boolean" } },
    "image.setFit": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fit": { "kind": "enum", "allowed": ["contain", "cover", "fill"] } },
    "image.setBorderRadius": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "borderRadius": { "kind": "number" } },
    "video.setFit": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fit": { "kind": "enum", "allowed": ["contain", "cover", "fill"] } },
    "video.setAutoplay": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "autoplay": { "kind": "boolean" } },
    "video.setTimelineStartMs": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "timelineStartMs": { "kind": "number" } },
    "video.setMuted": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "muted": { "kind": "boolean" } },
    "video.setLoop": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "loop": { "kind": "boolean" } },
    "video.setControls": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "controls": { "kind": "boolean" } },
    "video.setStartAt": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "startAt": { "kind": "number" } },
    "video.setEndAt": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "endAt": { "kind": "number", "optional": true } },
    "video.setVolume": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "volume": { "kind": "number" } },
    "video.setFade": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fadeInMs": { "kind": "number" }, "fadeOutMs": { "kind": "number" } },
    "video.setPlaybackRate": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "playbackRate": { "kind": "number" } },
    "video.setBorderRadius": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "borderRadius": { "kind": "number" } },
    "audio.setAutoplay": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "autoplay": { "kind": "boolean" } },
    "audio.setTimelineStartMs": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "timelineStartMs": { "kind": "number" } },
    "audio.setLoop": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "loop": { "kind": "boolean" } },
    "audio.setControls": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "controls": { "kind": "boolean" } },
    "audio.setStartAt": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "startAt": { "kind": "number" } },
    "audio.setEndAt": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "endAt": { "kind": "number", "optional": true } },
    "audio.setVolume": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "volume": { "kind": "number" } },
    "audio.setFade": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fadeInMs": { "kind": "number" }, "fadeOutMs": { "kind": "number" } },
    "audio.setTrackRole": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "trackRole": { "kind": "enum", "allowed": ["narration", "music", "sfx", "generic"] } },
    "audio.setDuckUnderVoiceOver": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "duckUnderVoiceOver": { "kind": "boolean" } },
    "list.addItem": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "text": { "kind": "string", "optional": true } },
    "list.updateItem": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "index": { "kind": "number" }, "text": { "kind": "string" } },
    "list.deleteItem": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "index": { "kind": "number" } },
    "list.setBulletStyle": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "bulletStyle": { "kind": "enum", "allowed": ["disc", "number", "check"] } },
    "card.setTitle": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "title": { "kind": "string" } },
    "card.setBody": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "body": { "kind": "string" } },
    "card.setBackground": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "background": { "kind": "string" } },
    "card.setAccentColor": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "accentColor": { "kind": "string" } },
    "card.setBorderRadius": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "borderRadius": { "kind": "number" } },
    "shape.setKind": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "shape": { "kind": "enum", "allowed": ["rectangle", "circle", "line"] } },
    "shape.setFill": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "fill": { "kind": "string" } },
    "shape.setBorderColor": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "borderColor": { "kind": "string" } },
    "shape.setBorderWidth": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "borderWidth": { "kind": "number" } },
    "shape.setBorderRadius": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "borderRadius": { "kind": "number" } },
    "question.setQuestion": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "question": { "kind": "string" } },
    "question.addChoice": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "text": { "kind": "string", "optional": true } },
    "question.updateChoice": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "index": { "kind": "number" }, "text": { "kind": "string" } },
    "question.deleteChoice": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "index": { "kind": "number" } },
    "question.setCorrectIndex": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "correctIndex": { "kind": "number" } },
    "question.setExplanation": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "explanation": { "kind": "string" } },
    "question.setShowAnswer": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "showAnswer": { "kind": "boolean" } },
    "question.setAccentColor": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "accentColor": { "kind": "string" } },
    "note.setText": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "text": { "kind": "string" } },
    "note.setVariant": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "variant": { "kind": "enum", "allowed": ["info", "success", "warning", "accent"] } },
    "comparison.setTitle": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "side": { "kind": "enum", "allowed": ["left", "right"] }, "title": { "kind": "string" } },
    "comparison.addItem": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "side": { "kind": "enum", "allowed": ["left", "right"] }, "text": { "kind": "string", "optional": true } },
    "comparison.updateItem": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "side": { "kind": "enum", "allowed": ["left", "right"] }, "index": { "kind": "number" }, "text": { "kind": "string" } },
    "comparison.deleteItem": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "side": { "kind": "enum", "allowed": ["left", "right"] }, "index": { "kind": "number" } },
    "comparison.setAccentColor": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "accentColor": { "kind": "string" } },
    "reading.setTitle": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "title": { "kind": "string" } },
    "reading.setPassage": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "passage": { "kind": "string" } },
    "reading.setAccentColor": { "slideId": { "kind": "string" }, "elementId": { "kind": "string" }, "accentColor": { "kind": "string" } }
};
function clone(value) { return structuredClone(value); }
function object(value) { return !!value && typeof value === "object" && !Array.isArray(value); }
function fnv1a(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
}
/** Lightweight deterministic revision used to reject stale AI/API plans. Large media bytes are intentionally summarized. */
export function projectRevision(project) {
    const text = JSON.stringify(project, (key, value) => {
        if (key === "updatedAt" || key === "lastHealthCheckAt")
            return undefined;
        if (key === "dataUrl" && typeof value === "string")
            return `@embedded:${value.length}:${value.slice(0, 40)}`;
        if (key === "waveform" && Array.isArray(value))
            return `@waveform:${value.length}:${value.slice(0, 8).join(",")}`;
        return value;
    });
    return `r1-${fnv1a(text)}`;
}
function randomPlanId() {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `plan-${id}`;
}
export function createCommandPlan(project, title, commands, source = "manual", description) {
    return {
        protocol: ECS_COMMAND_API_PROTOCOL,
        protocolVersion: ECS_COMMAND_API_VERSION,
        id: randomPlanId(), source, title: title.trim() || "Untitled command plan", description,
        createdAt: new Date().toISOString(),
        base: { projectId: project.id, schemaVersion: project.schemaVersion, revision: projectRevision(project) },
        commands: clone(commands),
    };
}
export function parseCommandPlanText(text) {
    if (new TextEncoder().encode(text).byteLength > MAX_PLAN_JSON_BYTES)
        throw new Error("Command plan أكبر من الحد المسموح (5 MB).");
    let value;
    try {
        value = JSON.parse(text);
    }
    catch {
        throw new Error("Command plan ليس JSON صالحًا.");
    }
    if (!object(value))
        throw new Error("Command plan يجب أن يكون Object.");
    if (value.protocol !== ECS_COMMAND_API_PROTOCOL)
        throw new Error(`Protocol غير مدعوم: ${String(value.protocol ?? "غير موجود")}`);
    if (value.protocolVersion !== ECS_COMMAND_API_VERSION)
        throw new Error(`Command API version غير مدعوم: ${String(value.protocolVersion ?? "غير موجود")}`);
    if (!object(value.base) || typeof value.base.projectId !== "string" || typeof value.base.schemaVersion !== "number" || typeof value.base.revision !== "string")
        throw new Error("Base project precondition غير مكتملة.");
    if (typeof value.id !== "string" || typeof value.title !== "string" || typeof value.createdAt !== "string" || !Array.isArray(value.commands))
        throw new Error("Command plan metadata غير مكتملة.");
    if (!["manual", "ai", "api", "plugin"].includes(String(value.source)))
        throw new Error("Command plan source غير مدعوم.");
    if (value.commands.length > MAX_PLAN_COMMANDS)
        throw new Error(`الخطة تتجاوز ${MAX_PLAN_COMMANDS} أمر.`);
    return value;
}
const validElementTypes = new Set(["text", "image", "video", "audio", "bulletList", "card", "shape", "question", "note", "comparison", "reading"]);
const validAssetKinds = new Set(["image", "video", "audio", "other"]);
function validRect(value) { return object(value) && ["x", "y", "width", "height", "rotation"].every(key => typeof value[key] === "number" && Number.isFinite(value[key])); }
function validAssetPayload(value) { return object(value) && typeof value.id === "string" && validAssetKinds.has(String(value.kind)) && typeof value.fileName === "string"; }
function validElementPayload(value) { return object(value) && typeof value.id === "string" && validElementTypes.has(String(value.type)) && typeof value.name === "string" && validRect(value.rect); }
function validBackground(value) { if (!object(value))
    return false; const type = String(value.type); if (type === "color" || type === "gradient")
    return typeof value.value === "string"; if (type === "image" || type === "video")
    return typeof value.assetId === "string"; return false; }
function validateNestedPayload(name, value) {
    if (!object(value))
        return `${name} يجب أن يكون Object.`;
    const v = value;
    if (name === "asset" && !validAssetPayload(v))
        return "asset payload يفتقد id/kind/fileName أو يحمل kind غير مدعوم.";
    if (name === "patch" && (!(typeof v.id === "string") || typeof v.nodeId !== "string" || !["text", "style", "attribute", "visibility"].includes(String(v.kind)) || (v.property != null && typeof v.property !== "string") || (v.value != null && typeof v.value !== "string") || (v.assetId != null && typeof v.assetId !== "string")))
        return "legacy patch payload غير صالح.";
    if (name === "section" && (!(typeof v.id === "string") || typeof v.name !== "string" || !Array.isArray(v.slideIds) || !v.slideIds.every(id => typeof id === "string")))
        return "section payload يفتقد id/name/slideIds صالحة.";
    if (name === "slide") {
        if (!(typeof v.id === "string") || typeof v.name !== "string" || !Array.isArray(v.elements) || !validBackground(v.background))
            return "slide payload يفتقد id/name/elements/background صالحة.";
        if (!v.elements.every(validElementPayload))
            return "slide.elements تحتوي عنصرًا غير صالح أو نوعًا غير مدعوم.";
    }
    if (name === "element" && !validElementPayload(v))
        return "element payload يفتقد id/type/name/rect صالح أو يحمل نوعًا غير مدعوم.";
    if (name === "master") {
        if (!(typeof v.id === "string") || typeof v.name !== "string" || !Array.isArray(v.elements) || !v.elements.every(validElementPayload))
            return "master payload يفتقد id/name/elements صالحة.";
        if (v.background != null && !validBackground(v.background))
            return "master.background غير صالح.";
    }
    if (name === "component") {
        if (!(typeof v.id === "string") || typeof v.name !== "string" || !Array.isArray(v.elements) || !v.elements.every(validElementPayload) || !Array.isArray(v.assets) || !v.assets.every(validAssetPayload))
            return "component payload غير مكتمل أو يحتوي Elements/Assets غير صالحة.";
    }
    if (name === "theme") {
        if (!(typeof v.id === "string") || typeof v.name !== "string" || !object(v.colors) || !object(v.typography))
            return "theme payload غير مكتمل.";
        const colors = v.colors, typography = v.typography;
        if (!["background", "text", "primary", "secondary", "accent", "card"].every(key => typeof colors[key] === "string"))
            return "theme.colors غير مكتملة.";
        if (typeof typography.headingFont !== "string" || typeof typography.bodyFont !== "string" || !["rtl", "ltr"].includes(String(typography.direction)))
            return "theme.typography غير صالحة.";
    }
    if (name === "background" && !validBackground(v))
        return "background payload غير صالح.";
    if (name === "transition" && (!["none", "fade", "slide", "zoom"].includes(String(v.type)) || typeof v.durationMs !== "number" || !Number.isFinite(v.durationMs)))
        return "transition payload غير صالح.";
    if (name === "voiceOver" && (typeof v.assetId !== "string" || typeof v.autoplay !== "boolean" || typeof v.loop !== "boolean" || typeof v.startAt !== "number" || typeof v.volume !== "number"))
        return "voiceOver payload غير مكتمل.";
    return undefined;
}
function validateCommandShape(raw) {
    const type = String(raw.type ?? "");
    const spec = commandFieldSpecs[type];
    if (!spec)
        return [];
    const errors = [];
    for (const [name, rule] of Object.entries(spec)) {
        const value = raw[name];
        if (value == null) {
            if (!rule.optional)
                errors.push(`${name} مطلوب.`);
            continue;
        }
        if (rule.kind === "string" && typeof value !== "string")
            errors.push(`${name} يجب أن يكون نصًا.`);
        else if (rule.kind === "number" && (typeof value !== "number" || !Number.isFinite(value)))
            errors.push(`${name} يجب أن يكون رقمًا صالحًا.`);
        else if (rule.kind === "boolean" && typeof value !== "boolean")
            errors.push(`${name} يجب أن يكون true/false.`);
        else if (rule.kind === "array" && !Array.isArray(value))
            errors.push(`${name} يجب أن يكون Array.`);
        else if (rule.kind === "enum" && (typeof value !== "string" || !rule.allowed?.includes(value)))
            errors.push(`${name} يحمل قيمة غير مدعومة.`);
        else if (rule.kind === "object") {
            const nested = validateNestedPayload(name, value);
            if (nested)
                errors.push(nested);
        }
    }
    if (type === "project.addImportedFrom" && Array.isArray(raw.sources) && !raw.sources.every(item => typeof item === "string"))
        errors.push("sources يجب أن تحتوي نصوصًا فقط.");
    if (type === "element.setAnimation" && !["none", "fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "zoomIn", "pop"].includes(String(raw.entrance)))
        errors.push("entrance يحمل نوع حركة غير مدعوم.");
    return errors;
}
const destructiveTypes = new Set(["slide.delete", "element.delete", "asset.remove", "master.remove", "component.remove", "list.deleteItem", "question.deleteChoice", "comparison.deleteItem", "slide.clearVoiceOver", "legacy.patchRemove", "legacy.patchRemoveNode", "legacy.patchClear"]);
const projectWideTypes = new Set(["project.setTheme", "master.setDefault", "project.rename"]);
const mediumTypes = new Set(["slide.add", "slide.duplicate", "asset.add", "master.add", "component.add", "project.addSection", "slide.setMaster", "section.setMaster"]);
function riskForType(type) {
    if (destructiveTypes.has(type))
        return "high";
    if (projectWideTypes.has(type) || mediumTypes.has(type))
        return "medium";
    return "low";
}
function maxRisk(a, b) { const n = { low: 0, medium: 1, high: 2 }; return n[b] > n[a] ? b : a; }
function counts(project) {
    return { slides: project.slides.length, elements: project.slides.reduce((n, s) => n + s.elements.length, 0), assets: project.assets.length, masters: project.masters.length, components: project.components.length };
}
function commandTargets(command, slides, elements) {
    if (typeof command.slideId === "string")
        slides.add(command.slideId);
    if (typeof command.elementId === "string")
        elements.add(command.elementId);
    const slide = command.slide;
    if (object(slide) && typeof slide.id === "string")
        slides.add(slide.id);
    const element = command.element;
    if (object(element) && typeof element.id === "string")
        elements.add(element.id);
}
export function reviewCommandPlan(project, plan, options = {}) {
    const issues = [];
    const affectedSlides = new Set(), affectedElements = new Set();
    let destructive = 0, projectWide = 0, assetsAdded = 0, assetsRemoved = 0, risk = "low";
    let working = clone(project);
    let stale = false;
    if (plan.protocol !== ECS_COMMAND_API_PROTOCOL || plan.protocolVersion !== ECS_COMMAND_API_VERSION)
        issues.push({ severity: "error", code: "PROTOCOL_MISMATCH", message: "نسخة Command API غير متوافقة." });
    if (plan.base.projectId !== project.id) {
        stale = true;
        issues.push({ severity: "error", code: "PROJECT_MISMATCH", message: "الخطة موجهة لمشروع مختلف." });
    }
    if (plan.base.schemaVersion !== project.schemaVersion) {
        stale = true;
        issues.push({ severity: "error", code: "SCHEMA_MISMATCH", message: `الخطة مبنية على Schema v${plan.base.schemaVersion} بينما المشروع الحالي v${project.schemaVersion}.` });
    }
    if (plan.base.revision !== projectRevision(project)) {
        stale = true;
        issues.push({ severity: "error", code: "STALE_PLAN", message: "المشروع تغيّر بعد تجهيز الخطة. راجع/أعد إنشاء الخطة قبل التطبيق." });
    }
    if (!Array.isArray(plan.commands) || plan.commands.length === 0)
        issues.push({ severity: "error", code: "EMPTY_PLAN", message: "الخطة لا تحتوي أوامر." });
    if (plan.commands.length > MAX_PLAN_COMMANDS)
        issues.push({ severity: "error", code: "PLAN_TOO_LARGE", message: `الخطة تتجاوز ${MAX_PLAN_COMMANDS} أمر.` });
    for (let i = 0; i < Math.min(plan.commands.length, MAX_PLAN_COMMANDS); i++) {
        const raw = plan.commands[i];
        if (!object(raw) || typeof raw.type !== "string") {
            issues.push({ severity: "error", code: "INVALID_COMMAND", message: "الأمر ليس Object صالحًا أو يفتقد type.", commandIndex: i });
            continue;
        }
        const type = raw.type;
        commandTargets(raw, affectedSlides, affectedElements);
        if (!supportedSet.has(type)) {
            issues.push({ severity: "error", code: "UNSUPPORTED_COMMAND", message: `أمر غير مسموح: ${type}`, commandIndex: i, commandType: type });
            continue;
        }
        const shapeErrors = validateCommandShape(raw);
        if (shapeErrors.length) {
            for (const message of shapeErrors)
                issues.push({ severity: "error", code: "INVALID_COMMAND_SHAPE", message, commandIndex: i, commandType: type });
            continue;
        }
        const r = riskForType(type);
        risk = maxRisk(risk, r);
        if (destructiveTypes.has(type))
            destructive++;
        if (projectWideTypes.has(type))
            projectWide++;
        if (type === "asset.add")
            assetsAdded++;
        if (type === "asset.remove")
            assetsRemoved++;
        try {
            applyCommandInPlace(working, raw);
        }
        catch (error) {
            issues.push({ severity: "error", code: "COMMAND_REJECTED", message: error instanceof Error ? error.message : String(error), commandIndex: i, commandType: type });
        }
    }
    if (destructive > 0)
        issues.push({ severity: "warning", code: "DESTRUCTIVE_CHANGES", message: `الخطة تحتوي ${destructive} عملية حذف/إزالة. راجعها قبل التطبيق.` });
    if (projectWide > 0)
        issues.push({ severity: "info", code: "PROJECT_WIDE", message: `الخطة تحتوي ${projectWide} تغييرًا على مستوى المشروع.` });
    if (plan.commands.length >= 100)
        issues.push({ severity: "warning", code: "BROAD_PLAN", message: `الخطة كبيرة (${plan.commands.length} أمر). يُفضّل مراجعة نطاقها بعناية.` });
    const hasCommandErrors = issues.some(issue => issue.severity === "error");
    if (!hasCommandErrors) {
        const health = runProjectHealthCheck(working);
        if (health.errors > 0)
            issues.push({ severity: "warning", code: "PROJECTED_HEALTH_ERRORS", message: `بعد التطبيق سيحتوي المشروع على ${health.errors} مشكلة Health من مستوى Error.` });
        if (health.warnings > 0)
            issues.push({ severity: "info", code: "PROJECTED_HEALTH_WARNINGS", message: `Health Check المتوقع يحتوي ${health.warnings} تحذير.` });
    }
    const valid = !issues.some(issue => issue.severity === "error");
    return { valid, stale, risk, issues, summary: { commands: plan.commands.length, affectedSlides: affectedSlides.size, affectedElements: affectedElements.size, destructive, projectWide, assetsAdded, assetsRemoved, before: counts(project), after: valid ? counts(working) : undefined }, projectedProject: valid && options.includeProjectedProject !== false ? working : undefined };
}
export function commandApiManifest() {
    const groups = Object.create(null);
    for (const type of supportedAtomicCommandTypes) {
        const group = type.split(".")[0];
        (groups[group] ??= []).push(type);
    }
    return {
        protocol: ECS_COMMAND_API_PROTOCOL,
        protocolVersion: ECS_COMMAND_API_VERSION,
        maxCommandsPerPlan: MAX_PLAN_COMMANDS,
        projectSchema: 5,
        execution: { mode: "review-then-apply", atomicBatch: true, undoCheckpoint: "single", stalePlanProtection: true },
        groups,
        supportedCommands: [...supportedAtomicCommandTypes],
    };
}
export function serializeCommandPlan(plan) { return JSON.stringify(plan, null, 2); }
export function serializeCommandApiManifest() { return JSON.stringify(commandApiManifest(), null, 2); }
export function buildAiContextSnapshot(project, activeSlideId, selectedElementIds = []) {
    const active = project.slides.find(slide => slide.id === activeSlideId) ?? project.slides[0];
    const selected = new Set(selectedElementIds);
    return {
        contract: { protocol: ECS_COMMAND_API_PROTOCOL, protocolVersion: ECS_COMMAND_API_VERSION, projectRevision: projectRevision(project) },
        project: { id: project.id, title: project.title, schemaVersion: project.schemaVersion, canvas: project.canvas, theme: { id: project.theme.id, name: project.theme.name }, slideCount: project.slides.length, masterCount: project.masters.length, componentCount: project.components.length },
        slides: project.slides.map((slide, index) => ({ id: slide.id, index, name: slide.name, elementCount: slide.elements.length, masterId: slide.masterId })),
        activeSlide: active ? { id: active.id, name: active.name, durationMs: active.durationMs, background: active.background, elements: active.elements.map(element => ({ id: element.id, type: element.type, name: element.name, rect: element.rect, locked: element.locked, visible: element.visible, selected: selected.has(element.id) })) } : null,
        instruction: "Return an ecs-command-plan v1 JSON plan only. Use exact IDs from this context. Never emit unsupported command types. The user must review before apply.",
    };
}
