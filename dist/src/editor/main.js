import { makeAudioElement, makeBulletListElement, makeCardElement, makeComparisonElement, makeId, makeImageElement, makeNoteElement, makeProject, makeQuestionElement, makeReadingElement, makeShapeElement, makeSlide, makeTextElement, makeVideoElement } from "../core/factory.js";
import { snapMovingRect } from "../core/geometry.js";
import { ProjectStore } from "../core/store.js";
import { clearTransientAssetUrls, createTransientAssetUrl, createTransientAssetUrlFromDataUrl, ownedTransientAssetUrl, pruneTransientAssetUrls } from "../core/runtimeAssetUrls.js";
import { applyCommand, applyCommandInPlace } from "../core/reducer.js";
import { materializePortableElement, materializePortableSlide, portableElement, portableSlide, mergeProjectsAsNew } from "../core/projectOps.js";
import { importLegacyStandaloneHtml } from "../import/legacyStandalone.js";
import { importPackageArchive, importPackageZip } from "../import/packageImporter.js";
import { NativeZipArchive } from "../import/nativeZipArchive.js";
import { materializeExactReferenceHtml } from "../import/exactLegacy.js";
import { describeLegacyNode, legacyPatchId } from "../core/legacyPatches.js";
import { interactionStateLabel, materializeLegacyInteractionHtml, selectedInteractionState, statePatches } from "../core/legacyInteractions.js";
import { buildLegacyCaptureSandboxHtml, ECS_LEGACY_CAPTURE_MESSAGE, sanitizeCapturedBodyHtml } from "../core/legacyCapture.js";
import { buildSmartLayoutCommands, smartLayoutPresets } from "../core/layouts.js";
import { createSlideFromTemplate, slideTemplates } from "../core/templates.js";
import { alignCommands, distributeCommands, groupCommands, ungroupCommands } from "../core/editorOps.js";
import { analyzeLessonContent, buildLessonCommands } from "../core/contentIntelligence.js";
import { directLessonStoryboard, recomputeCoverage, recipeLabel } from "../core/lessonDirector.js";
import { extractSourceDocument } from "../import/documentText.js";
import { analyzeAssets, assetKindLabel, removeUnusedAssetCommands } from "../core/assetManager.js";
import { runProjectHealthCheck } from "../core/healthCheck.js";
import { clipDurationMs, normalizedEnvelopeGain, waveformBars, voiceOverAsTimedMedia } from "../core/mediaTimeline.js";
import { migrateProjectData, parseProjectText, serializeProject } from "../core/projectFormat.js";
import { applyThemeToElement, cloneTheme, resolveMasterForSlide, resolvedSlideBackground, themePresets } from "../core/themeSystem.js";
import { createMasterFromSelection, masterUsage } from "../core/masters.js";
import { buildAiContextSnapshot, commandApiManifest, createCommandPlan, parseCommandPlanText, projectRevision, reviewCommandPlan, serializeCommandApiManifest, serializeCommandPlan } from "../core/commandApi.js";
import { copilotManifest, localCopilotProvider } from "../core/copilot.js";
import { componentPortableJson, createReusableComponent, instantiateComponentCommands, parsePortableComponent } from "../core/components.js";
import { appendNativeRecoveryCommands, clearNativeRecovery, isDesktopRuntime, loadNativeRecovery, nativeFileUrl, openNativeEcsProject, openNativeEcsShow, pickNativeImportFile, pickNativeMediaAsset, probeDesktopRuntime, publishNativeEcsShow, readNativeGrantedText, resetNativeRecoveryBaseline, saveNativeEcsProject } from "../desktop/bridge.js";
import { initializeDesktopSecurityGate } from "../desktop/securityGate.js";
import { requireSecurityCapability } from "../desktop/security.js";
import { compilePublishedShow, parsePublishedShowText, serializePublishedShow } from "../runtime/publishedShow.js";
import { mountTeacherRuntime } from "../runtime/teacherRuntime.js";
const root = document.querySelector("#app");
const openInput = document.querySelector("#open-project-input");
const imageInput = document.querySelector("#image-input");
const videoInput = document.querySelector("#video-input");
const audioInput = document.querySelector("#audio-input");
const bgImageInput = document.querySelector("#bg-image-input");
const bgVideoInput = document.querySelector("#bg-video-input");
const voiceoverInput = document.querySelector("#voiceover-input");
const mergeInput = document.querySelector("#merge-project-input");
const legacyInput = document.querySelector("#legacy-html-input");
const packageInput = document.querySelector("#package-zip-input");
const componentImportInput = document.querySelector("#component-import-input");
const legacyReplaceImageInput = document.querySelector("#legacy-replace-image-input");
const legacyReplaceMediaInput = document.querySelector("#legacy-replace-media-input");
const legacyBackgroundImageInput = document.querySelector("#legacy-background-image-input");
const lessonSourceInput = document.querySelector("#lesson-source-input");
let store = new ProjectStore(makeProject("مشروع تعليمي جديد"));
let editorUnlocked = !isDesktopRuntime();
let nativeProjectGrantId = null;
const RECENT_WORKSPACE_KEY = "ecs-recent-workspace-v1";
function loadRecentWorkspace() {
    try {
        const raw = localStorage.getItem(RECENT_WORKSPACE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && (item.kind === "project" || item.kind === "show") && typeof item.name === "string" && typeof item.lastUsed === "number").sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 12) : [];
    }
    catch {
        return [];
    }
}
function persistRecentWorkspace(items) { try {
    localStorage.setItem(RECENT_WORKSPACE_KEY, JSON.stringify(items.slice(0, 12)));
}
catch { } }
function rememberRecentWorkspace(kind, name, pathHint) {
    const normalized = name.trim() || (kind === "project" ? "مشروع" : "عرض");
    const key = `${kind}:${(pathHint || normalized).toLowerCase()}`;
    const items = loadRecentWorkspace().filter(item => item.id !== key && !(item.kind === kind && item.name === normalized));
    items.unshift({ id: key, kind, name: normalized, pathHint: pathHint || undefined, lastUsed: Date.now() });
    persistRecentWorkspace(items);
}
function removeRecentWorkspace(id) { persistRecentWorkspace(loadRecentWorkspace().filter(item => item.id !== id)); }
function recentTimeLabel(value) { const diff = Math.max(0, Date.now() - value); if (diff < 60_000)
    return "الآن"; if (diff < 3_600_000)
    return `منذ ${Math.max(1, Math.round(diff / 60_000))} د`; if (diff < 86_400_000)
    return `منذ ${Math.max(1, Math.round(diff / 3_600_000))} س`; return new Date(value).toLocaleDateString("ar-EG"); }
let activeSlideId = store.get().slides[0].id;
const SLIDE_SIDEBAR_WINDOW_SIZE = 120;
let selectedElementId = null;
let selectedElementIds = new Set();
let snapGuides = [];
let paletteOpen = false;
let projectHubOpen = true;
let timelineOpen = false;
let timelinePlayheadMs = 0;
let activeNativeClickOrder = null;
let advancedUiOpen = false;
let smartDesignOpen = false;
let fidelityOpen = false;
const legacyEditableOverrides = new Set();
const legacyExpandedStates = new Set();
const legacyActiveStateBySlide = new Map();
let legacyPatchScope = "state";
let legacyNodeSelection = null;
let legacyCaptureOpen = false;
let legacyCaptureSlideId = "";
let legacyCaptureChannel = "";
let legacyCaptureBodies = [];
let legacyCaptureKinds = [];
let legacyCaptureMedia = [];
let legacyCaptureAtMs = [];
let legacyCaptureKeys = [];
let legacyCaptureLastAcceptedAt = 0;
window.addEventListener("message", event => {
    if (!legacyCaptureOpen || !legacyCaptureChannel)
        return;
    const message = event.data;
    const captureFrame = document.querySelector("#legacy-capture-frame");
    if (!captureFrame?.contentWindow || event.source !== captureFrame.contentWindow)
        return;
    if (!message || message.type !== ECS_LEGACY_CAPTURE_MESSAGE || message.channel !== legacyCaptureChannel)
        return;
    const rawHtml = typeof message.targetHtml === "string" && message.targetHtml.trim() ? message.targetHtml : (typeof message.bodyHtml === "string" ? message.bodyHtml : "");
    if (!rawHtml.trim())
        return;
    const captureKind = typeof message.targetHtml === "string" && message.targetHtml.trim() ? "target" : "body";
    const slide = currentProject().slides.find(item => item.id === legacyCaptureSlideId);
    if (!slide)
        return;
    const safe = sanitizeCapturedBodyHtml(rawHtml, currentProject().assets);
    if (!safe.trim())
        return;
    const media = Array.isArray(message.media) ? message.media.map(item => ({ ...item })) : [];
    const elapsed = Math.max(0, Number(message.elapsedMs) || 0);
    const mediaKey = media.map(item => [item.kind, item.src, item.paused, Math.round((item.currentTime || 0) * 10), Math.round((item.volume || 0) * 100), item.loop, item.autoplay].join(":")).join("|");
    const key = `${safe}\n${mediaKey}`;
    if (legacyCaptureKeys[legacyCaptureKeys.length - 1] === key)
        return;
    // Metadata/ready events right after load enrich the Base state; they are not a
    // teaching click. A real play/pause change can still become its own state.
    if (legacyCaptureBodies.length === 1 && legacyCaptureBodies[0] === safe && message.reason === "media" && elapsed < 1200 && media.every(item => item.paused && !item.autoplay)) {
        legacyCaptureKinds[0] = captureKind;
        legacyCaptureMedia[0] = media;
        legacyCaptureKeys[0] = key;
        return;
    }
    // One teaching click may emit click + mutation + settled/media messages. Keep the
    // newest settled snapshot inside the same short burst instead of inventing 2–3 clicks.
    const canCoalesce = legacyCaptureBodies.length > 1 && elapsed >= legacyCaptureLastAcceptedAt && elapsed - legacyCaptureLastAcceptedAt < 240;
    if (canCoalesce) {
        const i = legacyCaptureBodies.length - 1;
        legacyCaptureBodies[i] = safe;
        legacyCaptureKinds[i] = captureKind;
        legacyCaptureMedia[i] = media;
        legacyCaptureAtMs[i] = elapsed;
        legacyCaptureKeys[i] = key;
    }
    else {
        if (legacyCaptureBodies.length >= 80)
            return;
        legacyCaptureBodies.push(safe);
        legacyCaptureKinds.push(captureKind);
        legacyCaptureMedia.push(media);
        legacyCaptureAtMs.push(elapsed);
        legacyCaptureKeys.push(key);
    }
    legacyCaptureLastAcceptedAt = elapsed;
    const counter = document.querySelector("#legacy-capture-count");
    if (counter)
        counter.textContent = String(legacyCaptureBodies.length);
    const save = document.querySelector('[data-action="legacy-capture-save"]');
    if (save)
        save.disabled = legacyCaptureBodies.length < 1;
    const hint = document.querySelector("#legacy-capture-status");
    if (hint)
        hint.textContent = legacyCaptureBodies.length === 1 ? "تم التقاط الحالة الأساسية — ابدأ الضغط داخل العرض بالترتيب." : `تم التقاط ${legacyCaptureBodies.length - 1} تغيّر بعد الحالة الأساسية.`;
});
let lessonBuilderOpen = false;
let healthOpen = false;
let assetManagerOpen = false;
let identityCenterOpen = false;
let commandApiOpen = false;
let commandPlanText = "";
let reviewedCommandPlan = null;
let commandPlanReview = null;
let copilotOpen = false;
let copilotText = "";
let copilotScope = "slide";
let copilotLocks = { content: false, design: false, media: false, interactions: false, timing: false };
let copilotBusy = false;
let copilotResult = null;
let copilotReview = null;
let copilotHistory = [];
let identityTab = "theme";
let lessonBuilderStage = "input";
let lessonBuilderText = "";
let lessonBuilderOptions = { density: "balanced", style: "auto", sourcePolicy: "exact", visualDiversity: "balanced", interactionPreference: "guided-clicks", mediaPreference: "balanced" };
let lessonBlueprint = null;
let lessonStoryboard = null;
let lessonSourceName = "نص ملصق";
let lessonSourceWarnings = [];
let lessonDirectorBrief = "";
let packageImportBusy = false;
let zoomLevel = 1;
let panX = 0;
let panY = 0;
let spacePressed = false;
let layerSearch = "";
let contextMenu = null;
let recoveryProject = null;
let recoveryChecked = false;
// Per-slide manual saves are tracked by lightweight revision counters. In Desktop
// they are flushed as an encrypted slide.replace recovery record; the global
// project save remains the operation that writes the .ecsproj file itself.
const slideCheckpointRevisions = new Map();
let suppressNextStoreRender = false;
let legacyFrameEpoch = 0;
let scheduledRenderFrame = 0;
const boundExactDocuments = new WeakSet();
let teacherRuntimeController = null;
let nativeRecoveryReady = false;
let nativeRecoveryInitializing = false;
let recoveryCommandBuffer = [];
let recoveryFlushTimer;
let webRecoveryCommandBuffer = [];
let webRecoveryFlushTimer;
let webRecoveryBaselineReady = false;
let webRecoveryJournalCount = 0;
let studioClipboard = null;
let mergeEntries = [];
let statusTimer;
let previewEndTimer;
let dragState = null;
function currentProject() { return store.get(); }
function currentSlide() {
    return currentProject().slides.find((s) => s.id === activeSlideId) ?? currentProject().slides[0];
}
function resetSlideCheckpoints(project = currentProject()) {
    slideCheckpointRevisions.clear();
    for (const slide of project.slides)
        slideCheckpointRevisions.set(slide.id, store.getSlideRevision(slide.id));
}
function isSlideDirty(slide = currentSlide()) {
    if (!slide)
        return false;
    const saved = slideCheckpointRevisions.get(slide.id);
    return saved === undefined || saved !== store.getSlideRevision(slide.id);
}
function checkpointAllSlides() {
    resetSlideCheckpoints(currentProject());
    refreshSlideSaveUi();
}
async function saveCurrentSlideCheckpoint() {
    const slide = currentSlide();
    if (!slide)
        return;
    try {
        if (isDesktopRuntime()) {
            // Persist exactly the current slide as a durable encrypted draft record.
            // This does not rewrite the .ecsproj; Save Project remains the file save.
            await flushNativeRecovery();
            if (!nativeRecoveryReady)
                throw new Error("الحفظ الآمن للشريحة غير جاهز بعد");
            recoveryCommandBuffer.push({ type: "slide.replace", slideId: slide.id, slide: structuredClone(slide) });
            await flushNativeRecovery();
        }
        else {
            await writeWebSlideDraft(currentProject().id, slide);
        }
        slideCheckpointRevisions.set(slide.id, store.getSlideRevision(slide.id));
        refreshSlideSaveUi();
        status(`تم حفظ مسودة الشريحة: ${slide.name} — حفظ المشروع يكتب ملف ECS`);
    }
    catch (error) {
        console.warn("Slide draft save failed", error);
        status("تعذر حفظ مسودة الشريحة");
    }
}
function refreshSlideSaveUi() {
    const slide = currentSlide(), dirty = isSlideDirty(slide);
    document.querySelectorAll('[data-action="save-slide"]').forEach(button => { button.disabled = !dirty; button.classList.toggle("dirty", dirty); button.title = dirty ? "احفظ مسودة الشريحة الحالية محليًا؛ حفظ المشروع يكتب ملف ECS" : "مسودة الشريحة محفوظة"; });
    const badge = document.querySelector("#slide-save-state");
    if (badge) {
        badge.textContent = dirty ? "● تعديلات غير محفوظة" : "✓ مسودة الشريحة محفوظة";
        badge.classList.toggle("dirty", dirty);
    }
}
function selectedElement() {
    if (!selectedElementId)
        return null;
    return currentSlide()?.elements.find((e) => e.id === selectedElementId) ?? null;
}
function selectedElements() {
    const slide = currentSlide();
    if (!slide)
        return [];
    return slide.elements.filter(e => selectedElementIds.has(e.id));
}
function isExactLegacyCapable(slide) {
    const ref = slide?.source?.fidelity?.reference;
    return !!slide?.source?.preserveOriginalLayout && !!ref && (ref.kind === "exact-html" || ref.exact === true);
}
function isExactLegacyView(slide) {
    return isExactLegacyCapable(slide) && !legacyEditableOverrides.has(slide.id);
}
function isLegacyPatchEditMode(slide) {
    return isExactLegacyCapable(slide) && legacyEditableOverrides.has(slide.id);
}
function legacyStates(slide) { return slide?.source?.legacyInteraction?.states ?? []; }
function activeLegacyState(slide) {
    const sequence = slide?.source?.legacyInteraction;
    if (!sequence)
        return undefined;
    const stored = slide ? legacyActiveStateBySlide.get(slide.id) : undefined;
    return selectedInteractionState(sequence, stored);
}
function activeLegacyStateId(slide) { return activeLegacyState(slide)?.id; }
function activeLegacyStateIndex(slide) { const state = activeLegacyState(slide); return state ? legacyStates(slide).findIndex(item => item.id === state.id) : 0; }
function invalidateLegacyFrame() { legacyFrameEpoch += 1; }
function legacyFrameKey(slide) { return slide && isExactLegacyCapable(slide) ? `${slide.id}|${activeLegacyStateId(slide) ?? "base"}|${isLegacyPatchEditMode(slide) ? "edit" : "original"}|${legacyFrameEpoch}` : ""; }
function legacyPatchesForCurrentState(slide) { return statePatches(slide.source?.legacyPatches, activeLegacyStateId(slide)); }
function exactRuntimeAssets() {
    if (isDesktopRuntime())
        return currentProject().assets;
    return currentProject().assets.map(asset => {
        if (asset.runtimeUrl || !asset.dataUrl || asset.dataUrl.length < 256 * 1024)
            return asset;
        const runtimeUrl = ownedTransientAssetUrl(asset.id) ?? createTransientAssetUrlFromDataUrl(asset.id, asset.dataUrl);
        return runtimeUrl ? { ...asset, runtimeUrl } : asset;
    });
}
function materializeExactSlideHtml(slide, applyPatches) {
    const assets = exactRuntimeAssets(), interaction = slide.source?.legacyInteraction;
    if (interaction)
        return materializeLegacyInteractionHtml(interaction, activeLegacyStateId(slide), assets, slide.source?.legacyPatches ?? [], applyPatches);
    const runtimeProject = assets === currentProject().assets ? currentProject() : { ...currentProject(), assets };
    return materializeExactReferenceHtml(slide.source?.fidelity?.reference, runtimeProject, slide.source?.legacyPatches ?? [], applyPatches);
}
function legacyStateHtml(slide, stateId, applyPatches = true) {
    const interaction = slide.source?.legacyInteraction;
    if (!interaction)
        return "";
    return materializeLegacyInteractionHtml(interaction, stateId, exactRuntimeAssets(), slide.source?.legacyPatches ?? [], applyPatches);
}
const legacyAffectedCache = new Map();
function legacySnapshotSignature(state) {
    if (!state)
        return "";
    const snap = state.snapshot;
    const body = snap.capturedTargetHtml ?? snap.capturedBodyHtml ?? "";
    return `${state.id}:${body.length}:${body.slice(0, 64)}:${body.slice(-64)}:${snap.visible?.join(",") ?? ""}:${String(snap.active ?? "")}:${String(snap.source ?? "")}:${snap.image ?? ""}:${snap.video ?? ""}`;
}
function legacyAffectedNodeIds(slide, stateId) {
    const states = legacyStates(slide), index = states.findIndex(state => state.id === stateId);
    if (index <= 0 || typeof DOMParser === "undefined")
        return new Set();
    const beforeState = states[index - 1], afterState = states[index];
    const cacheKey = `${slide.id}|${legacySnapshotSignature(beforeState)}|${legacySnapshotSignature(afterState)}`;
    const cached = legacyAffectedCache.get(cacheKey);
    if (cached)
        return cached;
    try {
        // Affected elements are an interaction delta, not an edit-patch delta. Avoid
        // rebuilding/parsing the same patched legacy HTML on every inspector render.
        const interaction = slide.source?.legacyInteraction;
        if (!interaction)
            return new Set();
        const parse = (id) => new DOMParser().parseFromString(materializeLegacyInteractionHtml(interaction, id, currentProject().assets, [], false), "text/html");
        const before = parse(beforeState.id), after = parse(afterState.id);
        const map = (doc) => new Map(Array.from(doc.querySelectorAll("[data-ecs-node-id]")).map(node => [node.getAttribute("data-ecs-node-id") ?? "", node.outerHTML]));
        const a = map(before), b = map(after), changed = new Set();
        for (const id of new Set([...a.keys(), ...b.keys()]))
            if (id && (a.get(id) ?? "") !== (b.get(id) ?? ""))
                changed.add(id);
        legacyAffectedCache.set(cacheKey, changed);
        if (legacyAffectedCache.size > 120)
            legacyAffectedCache.delete(legacyAffectedCache.keys().next().value);
        return changed;
    }
    catch {
        return new Set();
    }
}
function patchCountForNode(slide, nodeId) { return legacyPatchesForCurrentState(slide).filter(p => p.nodeId === nodeId).length; }
function cssColorHex(value, fallback = "#ffffff") {
    const raw = value.trim();
    if (/^#[0-9a-f]{6}$/i.test(raw))
        return raw;
    if (/^#[0-9a-f]{3}$/i.test(raw))
        return "#" + raw.slice(1).split("").map(ch => ch + ch).join("");
    const m = /rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)/i.exec(raw);
    if (!m)
        return fallback;
    return "#" + [m[1], m[2], m[3]].map(v => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, "0")).join("");
}
function legacyTriggerIcon(trigger) { return trigger === "initial" ? "👁" : trigger === "click" ? "🖱" : trigger === "with-previous" ? "⧉" : trigger === "after-previous" ? "↳" : "⏱"; }
function legacyTriggerShortLabel(state, index) {
    if (state.trigger === "initial")
        return "قبل أي ضغطة";
    if (state.trigger === "with-previous")
        return "مع السابق";
    if (state.trigger === "after-previous")
        return "بعد السابق";
    if (state.trigger === "auto")
        return state.delayMs ? `تلقائي · ${(state.delayMs / 1000).toFixed(1)}ث` : "تلقائي";
    return `Click ${Math.max(1, index)}`;
}
function legacyStateBarHtml(slide) {
    const states = legacyStates(slide);
    if (states.length <= 1)
        return "";
    const active = activeLegacyState(slide), index = activeLegacyStateIndex(slide);
    if (!active)
        return "";
    const affected = index > 0 ? legacyAffectedNodeIds(slide, active.id).size : 0;
    const timeLabel = active.atMs != null ? `${(active.atMs / 1000).toFixed(1)}ث` : (index === 0 ? "0.0ث" : "غير مضبوط");
    const triggerEditor = index > 0 ? `<div class="legacy-trigger-editor"><span>تشغيل هذه الخطوة</span><select id="legacy-state-trigger"><option value="click" ${active.trigger === "click" ? "selected" : ""}>عند الضغط</option><option value="with-previous" ${active.trigger === "with-previous" ? "selected" : ""}>مع السابق</option><option value="after-previous" ${active.trigger === "after-previous" ? "selected" : ""}>بعد السابق</option><option value="auto" ${active.trigger === "auto" ? "selected" : ""}>تلقائي بعد مدة</option></select>${active.trigger === "auto" ? `<label><span>بعد</span><input id="legacy-state-delay" type="number" min="0" step="0.1" value="${((active.delayMs ?? 0) / 1000).toFixed(1)}"><em>ثانية</em></label>` : ""}<div class="legacy-state-time-row"><label><span>علامة الزمن</span><input id="legacy-state-at" type="number" min="0" step="0.1" value="${active.atMs != null ? (active.atMs / 1000).toFixed(1) : ""}" placeholder="غير مضبوط"><em>ثانية</em></label><button class="mini-btn" data-action="legacy-state-set-playhead">ضعها عند المؤشر ${(timelinePlayheadMs / 1000).toFixed(1)}ث</button></div><small>علامة الزمن تربط الضغطة بالفويس/الفيديو. لو تركتها فارغة تظل الضغطة يدوية بلا توقيت مفترض.</small></div>` : "";
    return `<div class="legacy-state-inspector"><div><span>حالة الشريحة</span><b>${legacyTriggerIcon(active.trigger)} ${esc(active.label ?? interactionStateLabel(active, index))}</b><small>${esc(legacyTriggerShortLabel(active, index))} · ${timeLabel}${index > 0 ? ` · ${affected} عنصر متأثر` : ""}</small></div><div class="legacy-state-nav"><button data-action="legacy-state-prev" ${index <= 0 ? "disabled" : ""}>‹</button><strong>${index + 1} / ${states.length}</strong><button data-action="legacy-state-next" ${index >= states.length - 1 ? "disabled" : ""}>›</button></div></div>${triggerEditor}`;
}
function legacyScopeHtml(slide) {
    if (legacyStates(slide).length <= 1)
        return "";
    return `<div class="legacy-scope"><span>تطبيق التعديل على</span><div><button data-legacy-scope="state" class="${legacyPatchScope === "state" ? "active" : ""}">هذه الحالة</button><button data-legacy-scope="forward" class="${legacyPatchScope === "forward" ? "active" : ""}">من هنا وما بعدها</button><button data-legacy-scope="all" class="${legacyPatchScope === "all" ? "active" : ""}">كل الحالات</button></div></div>`;
}
function collectLegacyMediaNodes(doc) {
    const out = Array.from(doc.querySelectorAll('audio[data-ecs-node-id],video[data-ecs-node-id]'));
    for (const frame of Array.from(doc.querySelectorAll('iframe'))) {
        try {
            if (frame.contentDocument)
                out.push(...collectLegacyMediaNodes(frame.contentDocument));
        }
        catch { }
    }
    return out;
}
function legacyMediaInventoryHtml() {
    const frame = document.querySelector('#exact-legacy-frame');
    if (!frame?.contentDocument)
        return "";
    let items = [];
    try {
        items = collectLegacyMediaNodes(frame.contentDocument);
    }
    catch {
        return "";
    }
    if (!items.length)
        return "";
    return `<div class="legacy-media-inventory"><div class="legacy-inventory-head"><span>وسائط الشريحة الأصلية</span><b>${items.length}</b></div>${items.slice(0, 12).map((node, index) => { const id = node.getAttribute('data-ecs-node-id') ?? ''; const tag = node.tagName.toLowerCase(); const src = node.getAttribute('src') || node.querySelector('source')?.getAttribute('src') || ''; let name = ''; try {
        name = decodeURIComponent(src.split('/').pop()?.split('?')[0] || '');
    }
    catch {
        name = src.split('/').pop()?.split('?')[0] || '';
    } return `<button class="legacy-media-item" data-legacy-media-select="${esc(id)}"><span>${tag === 'audio' ? '🎙' : '▶'}</span><div><b>${tag === 'audio' ? 'صوت / فويس' : 'فيديو'} ${index + 1}</b><small>${esc(name || 'وسيط من الملف الأصلي')}</small></div><em>تحديد</em></button>`; }).join('')}</div>`;
}
function exactLegacyInspectorHtml(slide) {
    const ref = slide.source?.fidelity?.reference;
    const patches = slide.source?.legacyPatches ?? [];
    const states = legacyStates(slide), stateBar = legacyStateBarHtml(slide);
    const captureButton = slide.source?.legacyCaptureSource ? `<button class="tool-btn capture-legacy-btn" data-action="legacy-capture-open">◉ التقاط الكليكات القديمة</button>` : "";
    const slideActions = `<div class="legacy-scene-actions"><button class="tool-btn" data-action="legacy-select-background">▣ خلفية الشريحة</button><button class="tool-btn" data-action="copilot-open">✦ تعديل بالمساعد</button><button class="tool-btn slide-save-inline ${isSlideDirty(slide) ? "dirty" : ""}" data-action="save-slide" ${isSlideDirty(slide) ? "" : "disabled"}>✓ حفظ الشريحة</button></div>`;
    if (!isLegacyPatchEditMode(slide))
        return `<div class="exact-inspector"><span class="eyebrow">مطابقة الأصل</span><h3>العرض الأصلي 1:1</h3>${stateBar}<p>${states.length > 1 ? `الشريحة تحتوي ${states.length} حالات داخلية. افتح «تحرير» ثم اختر الحالة أو العنصر المطلوب.` : "هذه هي النسخة الأصلية كما تم استيرادها."}</p><div class="exact-inspector-status"><b>${ref?.exact ? "✓ الأصل محفوظ" : "⚠ بعض موارد الأصل تحتاج مراجعة"}</b><small>${esc(ref?.sourcePath ?? slide.source?.origin ?? "")}</small></div>${patches.length ? `<div class="legacy-patch-summary"><b>${patches.length}</b><span>تعديل محفوظ فوق الأصل</span></div>` : ""}<button class="tool-btn primary" data-action="legacy-edit-view">ابدأ التعديل</button><button class="tool-btn" data-action="fidelity-open">مقارنة بالأصل</button>${captureButton}</div>`;
    if (!legacyNodeSelection)
        return `<div class="exact-inspector patch-mode"><span class="eyebrow">تحرير الشريحة</span><h3>اختر أي عنصر من الشريحة</h3>${stateBar}<p>ضغطة واحدة تحدد العنصر بدون إعادة تحميل الشريحة. اسحب لتحريك العنصر، واسحب المقبض الأزرق لتغيير حجمه.</p>${legacyScopeHtml(slide)}${slideActions}${legacyMediaInventoryHtml()}<div class="exact-inspector-status"><b>✓ الأصل + الحالات + التعديلات</b><small>${patches.length} تعديل محفوظ فوق الأصل</small></div>${patches.length ? `<button class="tool-btn danger-soft" data-action="legacy-patch-clear">استعادة الشريحة الأصلية</button>` : ""}<button class="tool-btn" data-action="legacy-exact-view">عرض الأصل بدون التعديلات</button>${captureButton}</div>`;
    const node = legacyNodeSelection;
    const nodePatches = patchCountForNode(slide, node.nodeId);
    const isMedia = ['img', 'video', 'audio', 'source'].includes(node.tag);
    const isIcon = ['svg', 'path'].includes(node.tag) || /icon|badge|avatar|illustration/i.test(node.className || "");
    const isSceneContainer = /screen|slide|scene|page|stage|canvas/i.test(node.className || "");
    const canText = !isMedia && !isIcon && !isSceneContainer && node.childElementCount === 0 && !!node.text;
    const font = Math.max(1, Math.round(parseFloat(node.fontSize) || 16));
    const weight = Number.parseInt(node.fontWeight) || 400;
    const align = node.textAlign === "center" ? "center" : node.textAlign === "left" ? "left" : "right";
    const stateOptions = states.length ? `<div class="legacy-appearance"><span>الظهور</span><select id="legacy-appearance-step"><option value="0">ظاهر من البداية</option>${states.slice(1).map((_state, index) => `<option value="${index + 1}">يظهر عند الضغطة ${index + 1}</option>`).join("")}<option value="-1">＋ ضغطة جديدة في النهاية</option></select><small>اختر متى يبدأ العنصر. ويمكن تحويل الخطوة نفسها إلى «مع السابق / بعد السابق / تلقائي» من إعداد الحالة بالأعلى.</small></div>` : "";
    const textTools = canText ? `<label class="legacy-patch-field friendly"><span>النص</span><textarea id="legacy-patch-text">${esc(node.text)}</textarea></label><label class="legacy-patch-field friendly"><span>الخط</span><input id="legacy-patch-font-family" value="${esc(node.fontFamily || "Arial")}" placeholder="Cairo"></label><div class="legacy-friendly-row"><span>حجم الخط</span><div class="legacy-stepper"><button data-legacy-font-step="-2">−</button><input id="legacy-patch-font-number" type="number" min="6" max="240" value="${font}"><button data-legacy-font-step="2">＋</button></div></div><div class="legacy-friendly-row"><span>شكل الخط</span><div class="legacy-segment"><button data-legacy-weight="700" class="${weight >= 600 ? "active" : ""}" title="عريض"><b>B</b></button><button data-legacy-font-style="italic" class="${node.fontStyle === "italic" ? "active" : ""}" title="مائل"><i>I</i></button><button data-legacy-decoration="underline" class="${node.textDecoration?.includes("underline") ? "active" : ""}" title="تحته خط"><u>U</u></button><button data-legacy-weight="400" title="إلغاء العريض">عادي</button></div></div><div class="legacy-friendly-row"><span>المحاذاة</span><div class="legacy-segment icon-align"><button data-legacy-align="right" class="${align === "right" ? "active" : ""}" title="يمين">☷</button><button data-legacy-align="center" class="${align === "center" ? "active" : ""}" title="وسط">☰</button><button data-legacy-align="left" class="${align === "left" ? "active" : ""}" title="يسار">☵</button></div></div><div class="legacy-color-row"><label><span>لون النص</span><input id="legacy-patch-color" type="color" value="${cssColorHex(node.color, "#111827")}"></label><label><span>خلفية العنصر</span><input id="legacy-patch-bg" type="color" value="${cssColorHex(node.backgroundColor, "#ffffff")}"></label></div>` : "";
    const imageTools = node.tag === 'img' ? `<div class="legacy-media-actions"><button class="tool-btn primary" data-action="legacy-replace-image">استبدال الصورة</button><div class="legacy-segment"><button data-legacy-fit="contain" class="${node.objectFit === "contain" ? "active" : ""}">احتواء</button><button data-legacy-fit="cover" class="${node.objectFit === "cover" ? "active" : ""}">قص داخل الإطار</button><button data-legacy-fit="fill" class="${node.objectFit === "fill" ? "active" : ""}">تمديد</button></div><div class="legacy-crop-position"><span>موضع الصورة داخل القص</span><div class="legacy-segment"><button data-legacy-position="left center" title="يسار">⇤</button><button data-legacy-position="center top" title="أعلى">↥</button><button data-legacy-position="center center" class="${node.objectPosition?.includes("center") ? "active" : ""}" title="المنتصف">⊙</button><button data-legacy-position="center bottom" title="أسفل">↧</button><button data-legacy-position="right center" title="يمين">⇥</button></div></div></div>` : "";
    const mediaTools = node.tag === 'audio' || node.tag === 'video' ? `<div class="legacy-media-actions"><button class="tool-btn primary" data-action="legacy-media-play">${node.tag === 'audio' ? "▶ استماع" : "▶ تشغيل"}</button><button class="tool-btn" data-action="legacy-replace-media">استبدال</button><button class="tool-btn" data-action="legacy-media-to-track">فتح في المونتاج</button></div>` : "";
    const visualTools = !canText && !['audio', 'video'].includes(node.tag) ? (isIcon ? `<div class="legacy-color-row"><label><span>لون الأيقونة</span><input id="legacy-patch-fill" type="color" value="${cssColorHex(node.fill || node.color, "#2563eb")}"></label><label><span>لون الحد</span><input id="legacy-patch-stroke" type="color" value="${cssColorHex(node.stroke || node.borderColor, "#2563eb")}"></label></div>` : `<div class="legacy-color-row"><label><span>لون العنصر</span><input id="legacy-patch-bg" type="color" value="${cssColorHex(node.backgroundColor, "#ffffff")}"></label><label><span>لون الحد</span><input id="legacy-patch-border" type="color" value="${cssColorHex(node.borderColor, "#d0d5dd")}"></label></div>`) : "";
    const sceneTools = isSceneContainer ? `<div class="legacy-background-actions"><span>خلفية الشريحة</span><div class="row-buttons"><button class="tool-btn primary" data-action="legacy-background-image">▧ اختيار صورة خلفية</button><button class="tool-btn" data-action="legacy-background-clear">إزالة صورة الخلفية</button></div><small>لون الخلفية من مربع اللون بالأعلى، والصورة تُحفظ كتعديل فوق الأصل بدون تغيير الملف الأصلي.</small></div>` : "";
    const transformTools = `<div class="legacy-friendly-row"><span>التدوير</span><div class="legacy-segment"><button data-legacy-rotate="-15">↶ 15°</button><button data-legacy-rotate="15">15° ↷</button></div></div><div class="legacy-friendly-row"><span>الشفافية</span><div class="legacy-opacity"><input id="legacy-patch-opacity" type="range" min="0" max="100" value="${Math.round((Number.parseFloat(node.opacity) || 1) * 100)}"><b id="legacy-opacity-value">${Math.round((Number.parseFloat(node.opacity) || 1) * 100)}%</b></div></div>`;
    const borderTools = !['audio', 'video'].includes(node.tag) ? `<div class="legacy-style-card"><span>الشكل</span><div class="legacy-style-grid"><label><span>سمك الحد</span><input id="legacy-patch-border-width" type="number" min="0" max="40" step="1" value="${Math.max(0, Math.round(parseFloat(node.borderWidth) || 0))}"></label><label><span>استدارة الحواف</span><input id="legacy-patch-radius" type="number" min="0" max="300" step="1" value="${Math.max(0, Math.round(parseFloat(node.borderRadius) || 0))}"></label></div><button class="wide-mini-btn ${node.boxShadow && node.boxShadow !== "none" ? "active" : ""}" data-action="legacy-shadow-toggle">${node.boxShadow && node.boxShadow !== "none" ? "✓ ظل ظاهر" : "＋ إضافة ظل"}</button></div>` : "";
    const layerTools = !isSceneContainer ? `<div class="legacy-layer-card"><span>الترتيب والعنصر</span><div class="legacy-segment"><button data-action="legacy-layer-front" title="إحضار للأمام">⇧ للأمام</button><button data-action="legacy-layer-back" title="إرسال للخلف">⇩ للخلف</button></div><div class="legacy-layer-actions"><button class="tool-btn" data-action="legacy-hide-current">◉ إخفاء هنا</button><button class="tool-btn danger-soft" data-action="legacy-delete-visual">حذف من العرض</button></div><small>«حذف من العرض» غير تدميري: الأصل يظل محفوظًا ويمكن استعادته.</small></div>` : "";
    const advancedSize = advancedUiOpen ? `<div class="legacy-size-card"><span>الحجم الدقيق · متقدم</span><div><label>العرض<input id="legacy-patch-width" type="number" min="8" value="${Math.round(node.width)}"></label><label>الارتفاع<input id="legacy-patch-height" type="number" min="8" value="${Math.round(node.height)}"></label></div></div>` : `<div class="friendly-hint">غيّر الحجم من المقابض على العنصر. الأرقام الدقيقة موجودة في «المزيد» فقط.</div>`;
    const kindLabel = canText ? "نص" : node.tag === "img" ? "صورة" : node.tag === "video" ? "فيديو" : node.tag === "audio" ? "صوت" : isIcon ? "أيقونة" : isSceneContainer ? "خلفية / مساحة" : "عنصر بصري";
    return `<div class="exact-inspector patch-mode legacy-friendly-inspector"><span class="eyebrow">العنصر المحدد</span><div class="legacy-node-head"><h3>${kindLabel}</h3><small>${esc(node.nodeId)}</small></div>${stateBar}${legacyScopeHtml(slide)}${textTools}${imageTools}${mediaTools}${visualTools}${sceneTools}${transformTools}${borderTools}${layerTools}${advancedSize}${stateOptions}<label class="legacy-visible-row"><input id="legacy-patch-visible" type="checkbox" ${node.visible ? 'checked' : ''}/><span>ظاهر في الحالة الحالية</span></label><div class="legacy-patch-summary"><b>${nodePatches}</b><span>تعديل على هذا العنصر في الحالة</span></div><div class="legacy-scene-actions"><button class="tool-btn" data-action="copilot-open">✦ تعديل بالمساعد</button><button class="tool-btn slide-save-inline ${isSlideDirty(slide) ? "dirty" : ""}" data-action="save-slide" ${isSlideDirty(slide) ? "" : "disabled"}>✓ حفظ الشريحة</button></div>${nodePatches ? `<button class="tool-btn danger-soft" data-action="legacy-patch-revert-node">استعادة هذا العنصر</button>` : ""}<button class="tool-btn" data-action="legacy-select-clear">إلغاء التحديد</button>${captureButton}</div>`;
}
function ensureLegacySelectionStyle(doc) {
    if (doc.querySelector('style[data-ecs-editor-selection="1"]'))
        return;
    const style = doc.createElement("style");
    style.dataset.ecsEditorSelection = "1";
    style.textContent = `.ecs-legacy-selected{outline:3px solid #2563eb!important;outline-offset:2px!important}.ecs-legacy-selected::after{pointer-events:none}.ecs-click-affected{outline:3px solid #f59e0b!important;outline-offset:3px!important;box-shadow:0 0 0 5px rgba(245,158,11,.16)!important}`;
    (doc.head ?? doc.documentElement).appendChild(style);
}
function preferredLegacySelectionTarget(target) {
    if (["path", "use", "g", "circle", "rect", "line", "polygon", "polyline", "ellipse"].includes(target.tagName.toLowerCase())) {
        const svg = target.closest('svg[data-ecs-node-id]');
        if (svg)
            return svg;
    }
    const className = typeof target.className === "string" ? target.className : "";
    if (target.tagName.toLowerCase() === "li")
        return target;
    if (/icon|badge|avatar|illustration/i.test(className))
        return target;
    const visualGroup = target.closest('[data-ecs-node-id][class*="icon"],[data-ecs-node-id][class*="badge"],[data-ecs-node-id][class*="illustration"],[data-ecs-node-id][class*="card"],[data-ecs-node-id][class*="item"],[data-ecs-node-id][class*="point"],[data-ecs-node-id][class*="feature"],[data-ecs-node-id][class*="branch"],[data-ecs-node-id][class*="box"]');
    return visualGroup ?? target;
}
function paintLegacySelection(doc) {
    ensureLegacySelectionStyle(doc);
    doc.querySelectorAll(".ecs-legacy-selected").forEach(node => node.classList.remove("ecs-legacy-selected"));
    doc.querySelectorAll(".ecs-click-affected").forEach(node => node.classList.remove("ecs-click-affected"));
    doc.querySelectorAll(".ecs-legacy-resize-handle").forEach(node => node.remove());
    const slide = currentSlide(), state = activeLegacyState(slide);
    if (slide && state && state.trigger !== "initial") {
        const affected = legacyAffectedNodeIds(slide, state.id);
        for (const affectedId of affected) {
            const node = findLegacyNodeInDocument(doc, affectedId);
            if (node)
                node.classList.add("ecs-click-affected");
        }
    }
    const id = legacyNodeSelection?.nodeId;
    if (!id)
        return;
    const selected = findLegacyNodeInDocument(doc, id);
    if (!selected)
        return;
    selected.classList.add("ecs-legacy-selected");
    installLegacyResizeHandle(selected.ownerDocument, selected);
}
function renderLegacyInspectorOnly() {
    const slide = currentSlide();
    if (!slide || !isExactLegacyCapable(slide)) {
        render();
        return;
    }
    const panel = document.querySelector(".props-panel");
    if (!panel) {
        render();
        return;
    }
    panel.innerHTML = `<div class="panel-head properties-head"><div><span class="eyebrow">تعديل</span><strong>${legacyNodeSelection ? "العنصر المحدد" : "الخصائص"}</strong></div>${legacyNodeSelection ? `<span class="type-badge">${legacyNodeSelection.tag === "img" ? "صورة" : legacyNodeSelection.tag === "video" ? "فيديو" : legacyNodeSelection.tag === "audio" ? "صوت" : legacyNodeSelection.tag === "svg" ? "أيقونة" : "عنصر"}</span>` : ""}</div>${exactLegacyInspectorHtml(slide)}`;
    const contextZone = document.querySelector(".context-zone");
    if (contextZone) {
        contextZone.innerHTML = contextualToolbarHtml();
        bindActionButtons(contextZone);
        bindLegacyInspectorControls(contextZone);
    }
    bindActionButtons(panel);
    bindLegacyInspectorControls(panel);
    refreshSlideSaveUi();
    const frame = document.querySelector("#exact-legacy-frame");
    try {
        if (frame?.contentDocument)
            paintLegacySelection(frame.contentDocument);
    }
    catch { }
}
function setSelection(elementId, additive = false) {
    const slide = currentSlide();
    if (!slide || !elementId) {
        selectedElementId = null;
        selectedElementIds.clear();
        return;
    }
    const element = slide.elements.find(e => e.id === elementId);
    if (!element)
        return;
    const ids = element.groupId && !additive ? slide.elements.filter(e => e.groupId === element.groupId).map(e => e.id) : [elementId];
    if (!additive) {
        selectedElementIds = new Set(ids);
        selectedElementId = elementId;
        return;
    }
    for (const id of ids) {
        if (selectedElementIds.has(id))
            selectedElementIds.delete(id);
        else
            selectedElementIds.add(id);
    }
    selectedElementId = selectedElementIds.has(elementId) ? elementId : (selectedElementIds.values().next().value ?? null);
}
function clearSelection() { selectedElementId = null; selectedElementIds.clear(); }
function esc(value) {
    return value.replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
}
function status(message) {
    const el = document.querySelector("#statusbar");
    if (!el)
        return;
    el.textContent = message;
    el.classList.add("show");
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => el.classList.remove("show"), 1500);
}
function backgroundCss(slide) {
    const background = resolvedSlideBackground(currentProject(), slide);
    if (background.type === "color" || background.type === "gradient")
        return background.value;
    if (background.type === "image") {
        const url = assetUrl(background.assetId);
        return url ? `url("${url}") center / cover no-repeat` : currentProject().theme.colors.background;
    }
    return "#111827";
}
function masterLayerHtml(slide) {
    const master = resolveMasterForSlide(currentProject(), slide);
    if (!master?.elements.length)
        return "";
    return `<div class="master-layer" aria-label="Master: ${esc(master.name)}">${master.elements.map(element => elementHtml(element, false, false)).join("")}<span class="master-watermark">MASTER · ${esc(master.name)}</span></div>`;
}
function backgroundMediaHtml(slide, preview = false) {
    const background = resolvedSlideBackground(currentProject(), slide);
    if (background.type !== "video")
        return "";
    const src = assetUrl(background.assetId);
    if (!src)
        return "";
    return `<video class="slide-bg-video" src="${src}" ${preview ? "autoplay" : ""} muted loop playsinline></video>`;
}
function voiceOverHtml(slide, preview = false) {
    if (!preview || !slide.voiceOver)
        return "";
    const src = assetUrl(slide.voiceOver.assetId);
    if (!src)
        return "";
    return `<audio class="slide-voiceover ${slide.voiceOver.autoplay ? "" : "manual"}" src="${src}" ${slide.voiceOver.autoplay ? "" : "controls"} ${slide.voiceOver.loop ? "loop" : ""} data-start="${slide.voiceOver.startAt}" data-end="${slide.voiceOver.endAt ?? ""}" data-volume="${slide.voiceOver.volume}" data-timeline-start="${slide.voiceOver.timelineStartMs ?? 0}" data-autoplay="${slide.voiceOver.autoplay}" data-fade-in="${slide.voiceOver.fadeInMs}" data-fade-out="${slide.voiceOver.fadeOutMs}" data-role="voiceover"></audio>`;
}
function assetUrl(assetId) {
    const asset = currentProject().assets.find((a) => a.id === assetId);
    if (!asset)
        return "";
    if (asset.runtimeUrl)
        return asset.runtimeUrl;
    if (asset.nativeCachePath) {
        const url = nativeFileUrl(asset.nativeCachePath);
        if (url) {
            asset.runtimeUrl = url;
            return url;
        }
    }
    return asset.dataUrl ?? "";
}
function assetById(assetId) {
    return currentProject().assets.find((a) => a.id === assetId);
}
function waveformHtml(assetId, className = "") {
    const asset = assetById(assetId);
    const bars = asset ? waveformBars(asset, 48) : [];
    if (!bars.length)
        return `<div class="waveform-empty ${className}"><span>waveform</span></div>`;
    return `<div class="waveform ${className}" aria-hidden="true">${bars.map((peak) => `<i style="--peak:${Math.max(.08, peak).toFixed(3)}"></i>`).join("")}</div>`;
}
function mediaRoleLabel(role) {
    return { narration: "تعليق", music: "موسيقى", sfx: "مؤثر", generic: "صوت" }[role];
}
function elementTypeLabel(element) {
    const labels = {
        text: "نص", image: "صورة", video: "فيديو", audio: "صوت", bulletList: "نقاط", card: "كارت",
        shape: "شكل", question: "سؤال", note: "ملاحظة", comparison: "مقارنة", reading: "قطعة قراءة",
    };
    return labels[element.type];
}
function richText(value) { return esc(value).replace(/\n/g, "<br>"); }
function listMarker(style, index) {
    if (style === "number")
        return `${index + 1}`;
    if (style === "check")
        return "✓";
    return "•";
}
function notePalette(variant) {
    return { info: ["#EAF3FF", "#1D4ED8", "ℹ"], success: ["#ECFDF3", "#15803D", "✓"], warning: ["#FFF8E8", "#B76E00", "!"], accent: ["#F5EEFF", "#6D28D9", "✦"] }[variant];
}
function animationOf(element) {
    return element.animation ?? { enabled: false, entrance: "fadeIn", delayMs: 0, durationMs: 600, revealOrder: 0 };
}
function animationLabel(entrance) {
    return { none: "بدون حركة", fadeIn: "Fade In", slideUp: "Slide Up", slideDown: "Slide Down", slideLeft: "Slide Left", slideRight: "Slide Right", zoomIn: "Zoom In", pop: "Pop" }[entrance];
}
function previewAnimationStyle(element) {
    const anim = animationOf(element);
    if (!anim.enabled)
        return "";
    const name = anim.entrance === "none" ? "ecs-appear" : `ecs-${anim.entrance}`;
    const duration = anim.entrance === "none" ? 1 : anim.durationMs;
    return `animation:${name} ${duration}ms cubic-bezier(.2,.78,.2,1) ${anim.delayMs}ms both;`;
}
function slideDuration(slide) {
    const elementEnd = Math.max(0, ...slide.elements.map((element) => { const anim = animationOf(element); return anim.enabled ? anim.delayMs + anim.durationMs : 0; }));
    const mediaEnd = Math.max(0, ...slide.elements.map((element) => { if (element.type !== "video" && element.type !== "audio")
        return 0; return (element.timelineStartMs ?? 0) + clipDurationMs(element, assetById(element.assetId)); }));
    const voiceEnd = slide.voiceOver ? ((slide.voiceOver.timelineStartMs ?? 0) + clipDurationMs(voiceOverAsTimedMedia(slide.voiceOver), assetById(slide.voiceOver.assetId))) : 0;
    return Math.max(1000, slide.durationMs ?? 10000, elementEnd + 800, mediaEnd, voiceEnd);
}
function elementHtml(element, interactive = true, preview = false) {
    const rect = element.rect;
    const common = `left:${rect.x / 16}%;top:${rect.y / 9}%;width:${rect.width / 16}%;height:${rect.height / 9}%;opacity:${element.opacity};z-index:${element.zIndex};transform:rotate(${rect.rotation}deg);display:${element.visible ? "block" : "none"};`;
    const selected = interactive && selectedElementIds.has(element.id);
    const affected = interactive && activeNativeClickOrder != null && animationOf(element).enabled && animationOf(element).revealOrder === activeNativeClickOrder;
    const classes = `element element-${element.type} ${selected ? "selected" : ""} ${affected ? "click-affected" : ""} ${element.locked ? "locked" : ""}`;
    let content = "";
    if (element.type === "text") {
        content = `<div class="text-content" style="font-family:${esc(element.style.fontFamily)};font-size:${element.style.fontSize / 16}cqw;font-weight:${element.style.fontWeight};color:${element.style.color};text-align:${element.style.align};line-height:${element.style.lineHeight};letter-spacing:${element.style.letterSpacing}px;direction:${element.style.direction};">${richText(element.text)}</div>`;
    }
    else if (element.type === "image") {
        content = `<img src="${assetUrl(element.assetId)}" alt="" style="object-fit:${element.fit};border-radius:${element.borderRadius / 16}cqw;" />`;
    }
    else if (element.type === "video") {
        const src = assetUrl(element.assetId);
        if (preview)
            content = `<video src="${src}" style="object-fit:${element.fit};border-radius:${element.borderRadius / 16}cqw" ${element.muted ? "muted" : ""} ${element.loop ? "loop" : ""} ${element.controls ? "controls" : ""} playsinline data-start="${element.startAt}" data-end="${element.endAt ?? ""}" data-volume="${element.volume}" data-timeline-start="${element.timelineStartMs ?? 0}" data-autoplay="${element.autoplay}" data-fade-in="${element.fadeInMs}" data-fade-out="${element.fadeOutMs}" data-playback-rate="${element.playbackRate}"></video>`;
        else if (!interactive)
            content = `<div class="thumb-media-placeholder">▶</div>`;
        else
            content = `<video src="${src}" style="object-fit:${element.fit};border-radius:${element.borderRadius / 16}cqw" muted preload="metadata" playsinline></video><span class="media-chip">VIDEO</span>`;
    }
    else if (element.type === "audio") {
        const src = assetUrl(element.assetId);
        if (preview)
            content = `<div class="audio-preview-card"><span>♫</span><audio src="${src}" ${element.loop ? "loop" : ""} ${element.controls ? "controls" : ""} data-start="${element.startAt}" data-end="${element.endAt ?? ""}" data-volume="${element.volume}" data-timeline-start="${element.timelineStartMs ?? 0}" data-autoplay="${element.autoplay}" data-fade-in="${element.fadeInMs}" data-fade-out="${element.fadeOutMs}" data-duck="${element.duckUnderVoiceOver}" data-role="${element.trackRole}"></audio></div>`;
        else if (!interactive)
            content = `<div class="thumb-media-placeholder">♫</div>`;
        else
            content = `<div class="audio-editor-card"><span class="audio-icon">♫</span><div><b>${esc(element.name)}</b><small>مقطع صوتي</small></div><span class="media-chip">AUDIO</span></div>`;
    }
    else if (element.type === "bulletList") {
        content = `<div class="rich-list" style="font-family:${esc(element.style.fontFamily)};font-size:${element.style.fontSize / 16}cqw;color:${element.style.color};line-height:${element.style.lineHeight};gap:${element.gap / 16}cqw">${element.items.map((item, i) => `<div><b>${listMarker(element.bulletStyle, i)}</b><span>${richText(item)}</span></div>`).join("")}</div>`;
    }
    else if (element.type === "card") {
        content = `<div class="rich-card" style="background:${element.background};border-color:${element.borderColor};border-radius:${element.borderRadius / 16}cqw;border-right-color:${element.accentColor}"><h3 style="color:${element.titleColor}">${richText(element.title)}</h3><p style="color:${element.bodyColor}">${richText(element.body)}</p></div>`;
    }
    else if (element.type === "shape") {
        const radius = element.shape === "circle" ? "999px" : `${element.borderRadius / 16}cqw`;
        const line = element.shape === "line" ? `height:${Math.max(3, element.borderWidth) / 9}%;top:50%;background:${element.borderColor};border:0;` : ``;
        content = `<div class="rich-shape ${element.shape}" style="background:${element.fill};border:${element.borderWidth / 16}cqw solid ${element.borderColor};border-radius:${radius};${line}"></div>`;
    }
    else if (element.type === "question") {
        content = `<div class="rich-question" style="--rich-accent:${element.accentColor}"><div class="rq-stem">${richText(element.question)}</div><div class="rq-choices">${element.choices.map((choice, i) => `<div class="${element.showAnswer && i === element.correctIndex ? "correct" : ""}"><b>${String.fromCharCode(65 + i)}</b><span>${richText(choice)}</span></div>`).join("")}</div>${element.showAnswer && element.explanation ? `<div class="rq-explanation"><b>التفسير</b><span>${richText(element.explanation)}</span></div>` : ""}</div>`;
    }
    else if (element.type === "note") {
        const [bg, accent, icon] = notePalette(element.variant);
        content = `<div class="rich-note" style="background:${bg};border-color:${accent};color:${accent}"><b>${icon}</b><span>${richText(element.text)}</span></div>`;
    }
    else if (element.type === "comparison") {
        const column = (title, items, side) => `<div class="compare-col ${side}"><h3>${richText(title)}</h3>${items.map(item => `<div><b>•</b><span>${richText(item)}</span></div>`).join("")}</div>`;
        content = `<div class="rich-comparison" style="--rich-accent:${element.accentColor}">${column(element.rightTitle, element.rightItems, "right")}${column(element.leftTitle, element.leftItems, "left")}</div>`;
    }
    else if (element.type === "reading") {
        content = `<div class="rich-reading" style="--rich-accent:${element.accentColor}"><h3>${richText(element.title)}</h3><p>${richText(element.passage)}</p></div>`;
    }
    const handles = selected && selectedElementIds.size === 1 && !element.locked
        ? `<span class="resize-handle nw" data-corner="nw"></span><span class="resize-handle ne" data-corner="ne"></span><span class="resize-handle sw" data-corner="sw"></span><span class="resize-handle se" data-corner="se"></span>`
        : "";
    const anim = animationOf(element);
    const wrapped = preview && anim.enabled ? `<div class="element-anim-shell" style="${previewAnimationStyle(element)}">${content}</div>` : content;
    const animBadge = interactive && anim.enabled ? `<span class="animation-badge" title="${animationLabel(anim.entrance)} · ${(anim.delayMs / 1000).toFixed(1)}s">${anim.revealOrder || "•"}</span>` : "";
    return `<div class="${classes}" data-element-id="${element.id}" title="${esc(element.name)}" style="${common}">${wrapped}${animBadge}${handles}</div>`;
}
function updateTextOverflowUi() {
    const slide = currentSlide();
    if (!slide)
        return;
    const canvas = document.querySelector("#canvas");
    if (!canvas)
        return;
    for (const element of slide.elements) {
        if (element.type !== "text")
            continue;
        const node = canvas.querySelector(`.element-text[data-element-id="${CSS.escape(element.id)}"]`), content = node?.querySelector(".text-content");
        if (!node || !content)
            continue;
        node.querySelector(".text-overflow-badge")?.remove();
        node.classList.remove("text-overflow");
        content.style.fontSize = `${element.style.fontSize / 16}cqw`;
        const overflowing = () => content.scrollHeight > content.clientHeight + 2 || content.scrollWidth > content.clientWidth + 2;
        if (element.autoFit && overflowing()) {
            let px = parseFloat(getComputedStyle(content).fontSize) || element.style.fontSize;
            const originalPx = px, minPx = Math.max(6, Math.min(px, 8));
            let guard = 0;
            while (overflowing() && px > minPx && guard++ < 80) {
                px = Math.max(minPx, px - 1);
                content.style.fontSize = `${px}px`;
            }
            if (px < originalPx - .25)
                node.dataset.autoFitApplied = "1";
            else
                delete node.dataset.autoFitApplied;
        }
        else
            delete node.dataset.autoFitApplied;
        if (!element.autoFit && overflowing()) {
            node.classList.add("text-overflow");
            node.insertAdjacentHTML("beforeend", `<span class="text-overflow-badge" title="النص أكبر من مساحة الصندوق">! النص أكبر من المساحة</span>`);
        }
    }
}
function selectionToolbarHtml(element) {
    const selected = selectedElements();
    if (!selected.length)
        return "";
    const left = Math.min(...selected.map(e => e.rect.x));
    const right = Math.max(...selected.map(e => e.rect.x + e.rect.width));
    const top = Math.min(...selected.map(e => e.rect.y));
    const toolbarTop = Math.max(10, top - 56);
    const toolbarLeft = Math.max(10, Math.min(1220, (left + right) / 2 - 220));
    if (selected.length > 1) {
        const grouped = selected.some(e => e.groupId);
        return `<div class="selection-toolbar multi-selection-toolbar" style="left:${toolbarLeft / 16}%;top:${toolbarTop / 9}%;z-index:10020">
      <span class="selection-kind">${selected.length} عناصر</span>
      <button data-align-selection="left" title="محاذاة يسار">⇤</button><button data-align-selection="centerX" title="توسيط أفقي">↔</button><button data-align-selection="right" title="محاذاة يمين">⇥</button>
      <button data-align-selection="top" title="محاذاة أعلى">↥</button><button data-align-selection="centerY" title="توسيط رأسي">↕</button><button data-align-selection="bottom" title="محاذاة أسفل">↧</button>
      <button data-distribute-selection="horizontal" title="توزيع أفقي">⋯</button><button data-distribute-selection="vertical" title="توزيع رأسي">⋮</button>
      <button data-action="${grouped ? "ungroup-selection" : "group-selection"}" title="${grouped ? "فك التجميع" : "تجميع"}">${grouped ? "⛓‍💥" : "⛓"}</button>
      <button class="danger-ghost" data-action="delete-selection" title="حذف المحدد">×</button>
    </div>`;
    }
    if (!element)
        return "";
    return `<div class="selection-toolbar" style="left:${toolbarLeft / 16}%;top:${toolbarTop / 9}%;z-index:10020">
    <span class="selection-kind">${elementTypeLabel(element)}</span>
    <button data-action="back" title="للخلف">↓</button>
    <button data-action="front" title="للأمام">↑</button>
    <button data-action="animation-enable" title="تفعيل/إيقاف الحركة">⏱</button>
    <button data-action="copy-element" title="نسخ">⧉</button>
    <button data-action="duplicate-element" title="تكرار">＋</button>
    <button data-action="lock" title="${element.locked ? "فك القفل" : "قفل"}">${element.locked ? "🔓" : "🔒"}</button>
    <button class="danger-ghost" data-action="delete-element" title="حذف">×</button>
  </div>`;
}
function snapGuidesHtml() {
    return snapGuides.map((guide) => guide.axis === "x"
        ? `<div class="snap-guide vertical ${guide.kind}" style="left:${guide.value / 16}%"></div>`
        : `<div class="snap-guide horizontal ${guide.kind}" style="top:${guide.value / 9}%"></div>`).join("");
}
function fidelityTone(grade) { return grade === "HIGH" ? "high" : grade === "MEDIUM" ? "medium" : "low"; }
function fidelitySummaryHtml(slide) {
    const fidelity = slide.source?.fidelity;
    if (!fidelity)
        return "";
    return `<div class="fidelity-card ${fidelityTone(fidelity.grade)}"><div class="fidelity-head"><div><span>مطابقة الاستيراد</span><strong>${fidelity.score}% · ${fidelity.grade}</strong></div><button data-action="fidelity-open">مقارنة</button></div><div class="fidelity-meter"><i style="width:${fidelity.score}%"></i></div><small>${fidelity.reference?.kind === "exact-html" ? "العرض الأصلي 1:1 من DOM/CSS والـAssets" : fidelity.reference?.kind === "html" ? "مرجع HTML/CSS من النسخة الأصلية" : "مرجع DNA معاد بناؤه من source steps"}</small>${fidelity.warnings.length ? `<div class="fidelity-warning-count">⚠ ${fidelity.warnings.length} ملاحظة</div>` : ""}</div>`;
}
function fidelityComparisonHtml() {
    if (!fidelityOpen)
        return "";
    const slide = currentSlide(), fidelity = slide?.source?.fidelity;
    if (!slide || !fidelity)
        return "";
    const warnings = fidelity.warnings.length ? fidelity.warnings.map(w => `<li>${esc(w)}</li>`).join("") : `<li class="ok">لا توجد تحذيرات Fidelity مسجلة لهذه الشريحة.</li>`;
    const matched = fidelity.matchedSignals.length ? fidelity.matchedSignals.map(m => `<span>${esc(m)}</span>`).join("") : "<span>editable conversion</span>";
    return `<div class="fidelity-backdrop" id="fidelity-backdrop"><section class="fidelity-modal" role="dialog" aria-modal="true"><header><div><span class="eyebrow">مقارنة الملف الأصلي</span><h2>الأصل ↔ النسخة المعدلة</h2><p>${esc(slide.name)} · ${esc(slide.source?.origin ?? "")}</p></div><div class="fidelity-score ${fidelityTone(fidelity.grade)}"><strong>${fidelity.score}%</strong><span>${fidelity.grade}</span></div><button class="hub-close" data-action="fidelity-close">×</button></header><div class="fidelity-body"><div class="fidelity-pane"><div class="fidelity-pane-head"><b>${fidelity.reference?.kind === "exact-html" ? "الأصل 1:1" : fidelity.reference?.kind === "html" ? "مرجع الملف القديم" : "مرجع مُعاد من بنية الملف"}</b><span>المصدر</span></div><div class="fidelity-frame-shell"><iframe id="fidelity-reference-frame" sandbox="" title="Legacy reference"></iframe></div></div><div class="fidelity-pane"><div class="fidelity-pane-head"><b>${isExactLegacyCapable(slide) ? "الأصل + التعديلات" : "النسخة القابلة للتعديل"}</b><span>المشروع الحالي</span></div>${isExactLegacyCapable(slide) ? `<div class="fidelity-frame-shell"><iframe id="fidelity-edit-frame" sandbox="allow-same-origin" title="Editable exact view"></iframe></div>` : `<div class="fidelity-edit-shell"><div class="fidelity-edit-stage" style="background:${backgroundCss(slide)}">${backgroundMediaHtml(slide, false)}${masterLayerHtml(slide)}${slide.elements.map(e => elementHtml(e, false, false)).join("")}</div></div>`}</div></div><footer><div class="fidelity-details"><div><b>ما تم التعرف عليه</b><div class="signal-chips">${matched}</div></div><div><b>ملاحظات التحويل</b><ul>${warnings}</ul></div></div><button class="tool-btn primary" data-action="fidelity-close">العودة للتعديل</button></footer></section></div>`;
}
function legacyCaptureHtml() {
    if (!legacyCaptureOpen)
        return "";
    const slide = currentProject().slides.find(item => item.id === legacyCaptureSlideId), source = slide?.source?.legacyCaptureSource;
    if (!slide || !source)
        return "";
    return `<div class="legacy-capture-backdrop" id="legacy-capture-backdrop"><section class="legacy-capture-modal" role="dialog" aria-modal="true"><header><div><span class="eyebrow">التقاط آمن</span><h2>التقاط الكليكات من العرض القديم</h2><p>${esc(slide.name)} · السكربت القديم يعمل داخل Sandbox بدون وصول للشبكة أو ملفات الجهاز.</p></div><button class="hub-close" data-action="legacy-capture-close">×</button></header><div class="legacy-capture-security"><b>معزول وآمن</b><span>الكود القديم يعمل داخل إطار معزول فقط؛ الشبكة والنماذج والتنقل الخارجي والوصول للملفات محظورة، وما يُحفظ هو شكل الشريحة بعد التنظيف.</span></div><div class="legacy-capture-body"><div class="legacy-capture-stage"><iframe id="legacy-capture-frame" sandbox="allow-scripts" title="Legacy interaction capture"></iframe></div><aside><div class="legacy-capture-count"><strong id="legacy-capture-count">${legacyCaptureBodies.length}</strong><span>حالات ملتقطة</span></div><p id="legacy-capture-status">${legacyCaptureBodies.length ? `تم التقاط ${Math.max(0, legacyCaptureBodies.length - 1)} تغيّر. أكمل الضغط داخل العرض بالترتيب.` : "جاري تحميل الحالة الأساسية…"}</p><ol>${legacyCaptureBodies.slice(0, 12).map((_body, index) => `<li><b>${index === 0 ? "الحالة الأساسية" : `بعد الضغطة ${index}`}</b><span>${index === 0 ? "بداية" : "ضغطة"}</span></li>`).join("") || `<li class="empty">اضغط داخل العرض بعد التحميل.</li>`}</ol>${legacyCaptureBodies.length > 12 ? `<small>+ ${legacyCaptureBodies.length - 12} حالات إضافية</small>` : ""}</aside></div><footer><div><b>استخدم العرض نفسه</b><span>اضغط بالترتيب الطبيعي كما كنت تشرح الدرس. التغييرات المتكررة بدون فرق بصري لا تُحفظ مرتين.</span></div><div><button class="tool-btn" data-action="legacy-capture-reset">إعادة من البداية</button><button class="tool-btn primary" data-action="legacy-capture-save" ${legacyCaptureBodies.length ? "" : "disabled"}>حفظ الحالات داخل الشريحة</button></div></footer></section></div>`;
}
function startLegacyCapture() {
    const slide = currentSlide(), source = slide?.source?.legacyCaptureSource;
    if (!slide || !source)
        return status("لا يوجد Runtime قديم قابل للالتقاط لهذه الشريحة");
    legacyCaptureOpen = true;
    legacyCaptureSlideId = slide.id;
    legacyCaptureBodies = [];
    legacyCaptureKinds = [];
    legacyCaptureMedia = [];
    legacyCaptureAtMs = [];
    legacyCaptureKeys = [];
    legacyCaptureLastAcceptedAt = 0;
    legacyCaptureChannel = makeId("capture");
    fidelityOpen = false;
    render();
}
function resetLegacyCapture() { legacyCaptureBodies = []; legacyCaptureKinds = []; legacyCaptureMedia = []; legacyCaptureAtMs = []; legacyCaptureKeys = []; legacyCaptureLastAcceptedAt = 0; legacyCaptureChannel = makeId("capture"); render(); }
function captureAssetForSource(src) {
    if (!src)
        return undefined;
    const token = /^ecs-project-asset:\/\/(.+)$/.exec(src);
    if (token) {
        try {
            return currentProject().assets.find(asset => asset.id === decodeURIComponent(token[1]));
        }
        catch { }
    }
    return currentProject().assets.find(asset => asset.runtimeUrl === src || asset.dataUrl === src || asset.sourcePath === src || asset.fileName === src.split('/').pop()?.split('?')[0]);
}
function capturedVoiceCandidate() {
    const candidates = new Map();
    legacyCaptureMedia.forEach((items, index) => items.filter(item => item.kind === "audio" && item.src).forEach(item => {
        const key = item.src, current = candidates.get(key), at = legacyCaptureAtMs[index] ?? 0, playing = !item.paused || item.autoplay;
        if (!current)
            candidates.set(key, { state: item, firstSeenAt: at, firstPlayingAt: playing ? at : undefined, playingSeen: playing });
        else {
            current.state = item;
            if (playing) {
                current.playingSeen = true;
                if (current.firstPlayingAt == null || at < current.firstPlayingAt)
                    current.firstPlayingAt = at;
            }
        }
    }));
    return [...candidates.values()].filter(item => item.playingSeen).sort((a, b) => (b.state.duration ?? 0) - (a.state.duration ?? 0))[0];
}
function saveLegacyCapture() {
    const slide = currentProject().slides.find(item => item.id === legacyCaptureSlideId);
    if (!slide || !legacyCaptureBodies.length)
        return status("لم يتم التقاط حالات بعد");
    const reference = slide.source?.fidelity?.reference;
    if (!reference)
        return status("لا يوجد مرجع Exact آمن لبناء الحالات");
    const states = legacyCaptureBodies.map((html, index) => ({ id: `${slide.id}-captured-${index}`, label: index === 0 ? "الحالة الأساسية" : `بعد الضغطة ${index}`, order: index, trigger: index === 0 ? "initial" : "click", atMs: index === 0 ? undefined : Math.max(0, legacyCaptureAtMs[index] ?? 0), snapshot: legacyCaptureKinds[index] === "target" ? { capturedTargetHtml: html } : { capturedBodyHtml: html } }));
    const commands = [{ type: "legacy.interactionReplace", slideId: slide.id, interaction: { version: 1, template: structuredClone(reference), initialStateId: states[0].id, states } }];
    const voice = capturedVoiceCandidate();
    if (voice) {
        const asset = captureAssetForSource(voice.state.src);
        if (asset?.kind === "audio") {
            commands.push({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { assetId: asset.id, autoplay: voice.state.autoplay || voice.playingSeen, loop: voice.state.loop, startAt: 0, timelineStartMs: Math.max(0, voice.firstPlayingAt ?? voice.firstSeenAt), volume: Math.max(0, Math.min(1, voice.state.volume || 1)), fadeInMs: 0, fadeOutMs: 0 } });
            for (const element of slide.elements) {
                if (element.type === "audio" && element.assetId === asset.id && /^Imported media/.test(element.name))
                    commands.push({ type: "element.delete", slideId: slide.id, elementId: element.id });
            }
        }
    }
    dispatch(commands.length === 1 ? commands[0] : { type: "batch", commands });
    legacyActiveStateBySlide.set(slide.id, states[0].id);
    legacyExpandedStates.add(slide.id);
    legacyCaptureOpen = false;
    legacyCaptureBodies = [];
    legacyCaptureKinds = [];
    legacyCaptureMedia = [];
    legacyCaptureAtMs = [];
    legacyCaptureKeys = [];
    legacyCaptureLastAcceptedAt = 0;
    legacyCaptureChannel = "";
    timelineOpen = states.length > 1 || !!voice;
    render();
    status(`تم حفظ ${states.length} حالات${voice ? " وربط الفويس بالخط الزمني" : ""} داخل الشريحة`);
}
function thumbHtml(slide, index, activeIndex) {
    const detailed = Math.abs(index - activeIndex) <= 8;
    const states = legacyStates(slide), expanded = states.length > 1 && (legacyExpandedStates.has(slide.id) || slide.id === activeSlideId);
    const activeState = activeLegacyState(slide), capturePending = states.length <= 1 && !!slide.source?.legacyCaptureSource;
    const stateList = states.length > 1 ? `<div class="legacy-state-list ${expanded ? "expanded" : "collapsed"}"><button class="legacy-state-toggle" data-legacy-state-toggle="${slide.id}"><span>${expanded ? "⌄" : "›"}</span><b>${states.length} حالات داخلية</b><small>Base + ${states.length - 1} Clicks</small></button>${expanded ? `<div class="legacy-state-items">${states.map((state, stateIndex) => { const liveThumb = activeState?.id === state.id && slide.id === activeSlideId; return `<div role="button" tabindex="0" class="legacy-state-item ${liveThumb ? "active" : ""}" data-legacy-state-id="${state.id}" data-legacy-state-slide="${slide.id}"><span class="legacy-state-visual">${liveThumb ? `<iframe class="legacy-state-thumb-frame" data-legacy-state-thumb-slide="${slide.id}" data-legacy-state-thumb-id="${state.id}" sandbox="" aria-hidden="true"></iframe>` : `<span class="legacy-state-thumb-lite"><b>${stateIndex === 0 ? "BASE" : `C${stateIndex}`}</b></span>`}<i>${legacyTriggerIcon(state.trigger)}</i></span><div><b>${esc(state.label || interactionStateLabel(state, stateIndex))}</b><small>${esc(legacyTriggerShortLabel(state, stateIndex))}${state.atMs != null ? ` · ${(state.atMs / 1000).toFixed(1)}ث` : stateIndex ? " · بدون توقيت" : ""}</small></div><em>${index + 1}.${stateIndex}</em></div>`; }).join("")}</div>` : ""}</div>` : capturePending ? `<div class="legacy-state-list capture-pending"><button class="legacy-capture-from-card" data-legacy-capture-slide="${slide.id}"><span>◉</span><div><b>التفاعل يحتاج التقاط</b><small>اضغط هنا لاستخراج حالات الكليك من العرض الأصلي</small></div></button></div>` : "";
    return `<div class="slide-card-wrap ${slide.id === activeSlideId ? "active" : ""}"><div class="slide-card ${slide.id === activeSlideId ? "active" : ""} ${detailed ? "" : "light-thumb"}" data-slide-id="${slide.id}" draggable="true">
    <div class="thumb" style="background:${detailed ? backgroundCss(slide) : currentProject().theme.colors.card}">
      ${slide.source?.fidelity ? `<span class="thumb-fidelity ${fidelityTone(slide.source.fidelity.grade)}">${slide.source.fidelity.score}%</span>` : ""}
      ${isSlideDirty(slide) ? `<span class="thumb-dirty" title="هذه الشريحة بها تعديلات لم تُحفظ يدويًا">●</span>` : ""}${states.length > 1 ? `<span class="thumb-interactions">${states.length - 1} ضغطات</span>` : capturePending ? `<span class="thumb-interactions pending">التقاط الكليكات</span>` : ""}
      ${detailed ? (isExactLegacyCapable(slide) ? `<div class="thumb-light-content exact-thumb"><b>1:1</b><span>${esc(slide.name)}</span><small>${states.length > 1 ? `${states.length} حالات · ` : ""}${slide.source?.legacyPatches?.length ?? 0} تعديل</small></div>` : `<div class="thumb-content">${masterLayerHtml(slide)}${slide.elements.slice(0, 10).map((e) => elementHtml(e, false)).join("")}</div>`) : `<div class="thumb-light-content"><b>${String(index + 1).padStart(2, "0")}</b><span>${esc(slide.name)}</span><small>${slide.elements.length} عناصر</small></div>`}
      <div class="slide-hover-actions">
        <button data-card-action="copy" title="نسخ">⧉</button>
        <button data-card-action="duplicate" title="تكرار">＋</button>
        <button data-card-action="delete" title="حذف">×</button>
      </div>
    </div>
    <div class="slide-meta"><span>${esc(slide.name)}</span><b>${String(index + 1).padStart(2, "0")}</b></div>
  </div>${stateList}</div>`;
}
function slidesSidebarWindowHtml(project, activeIndex) {
    const total = project.slides.length;
    if (!total)
        return "";
    const safeActive = Math.max(0, Math.min(total - 1, activeIndex));
    if (total <= SLIDE_SIDEBAR_WINDOW_SIZE)
        return project.slides.map((item, index) => thumbHtml(item, index, safeActive)).join("");
    const page = Math.floor(safeActive / SLIDE_SIDEBAR_WINDOW_SIZE), start = page * SLIDE_SIDEBAR_WINDOW_SIZE, end = Math.min(total, start + SLIDE_SIDEBAR_WINDOW_SIZE);
    const body = project.slides.slice(start, end).map((item, offset) => thumbHtml(item, start + offset, safeActive)).join("");
    return `<div class="slides-window-nav"><button data-action="slides-page-prev" ${start === 0 ? "disabled" : ""}>‹ الشرائح السابقة</button><span>${start + 1}–${end} من ${total}</span><button data-action="slides-page-next" ${end >= total ? "disabled" : ""}>الشرائح التالية ›</button></div>${body}<div class="slides-window-nav bottom"><button data-action="slides-page-prev" ${start === 0 ? "disabled" : ""}>‹ السابق</button><span>صفحة ${page + 1} من ${Math.ceil(total / SLIDE_SIDEBAR_WINDOW_SIZE)}</span><button data-action="slides-page-next" ${end >= total ? "disabled" : ""}>التالي ›</button></div>`;
}
function slideProperties(slide) {
    const bg = slide.background.type === "color" ? slide.background.value : "#F7F8FC";
    const backgroundLabel = slide.background.type === "image" ? "صورة" : slide.background.type === "video" ? "فيديو" : slide.background.type === "gradient" ? "تدرج لوني" : "لون";
    const voiceAsset = slide.voiceOver ? currentProject().assets.find((a) => a.id === slide.voiceOver?.assetId) : undefined;
    return `<div class="prop-section"><div class="prop-heading"><h3>الشريحة</h3><span>انزلاق</span></div>
    <div class="field"><label>الاسم</label><input data-prop="slide-name" value="${esc(slide.name)}" /></div>
    <div class="field"><label>الخلفية <b>${backgroundLabel}</b></label><div class="color-field"><input data-prop="slide-bg" type="color" value="${esc(bg)}" /><span>${esc(bg)}</span></div></div>
    <div class="media-action-grid">
      <button class="mini-btn" data-action="bg-image">▧ صورة خلفية</button>
      <button class="mini-btn" data-action="bg-video">▶ فيديو خلفية</button>
      <button class="mini-btn" data-action="clear-bg-media">○ لون فقط</button>
    </div>
    <div class="fields-2"><div class="field"><label>مدة الشريحة (ث)</label><input data-prop="slide-duration" type="number" min="1" step="0.5" value="${(slideDuration(slide) / 1000).toFixed(1)}" /></div><div class="field"><label>انتقال الشريحة</label><select data-prop="slide-transition"><option value="none" ${slide.transition?.type === "none" ? "selected" : ""}>بدون</option><option value="fade" ${(slide.transition?.type ?? "fade") === "fade" ? "selected" : ""}>تلاشي</option><option value="slide" ${slide.transition?.type === "slide" ? "selected" : ""}>انزلاق</option><option value="zoom" ${slide.transition?.type === "zoom" ? "selected" : ""}>تكبير</option></select></div></div>
    <button class="wide-mini-btn timing-auto-btn" data-action="auto-sequence">✦ ترتيب الظهور تلقائيًا</button>
  </div>
  <div class="prop-section"><div class="prop-heading"><h3>التعليق الصوتي</h3><span>تعليق صوتي</span></div>
    ${slide.voiceOver ? `<div class="media-file-pill"><span>♫</span><div><b>${esc(voiceAsset?.fileName ?? "تعليق صوتي")}</b><small>مرتبط بهذه الشريحة</small></div></div>
      ${waveformHtml(slide.voiceOver.assetId, "inspector-waveform")}<div class="fields-2"><div class="field"><label>يبدأ في الشريحة (ث)</label><input data-prop="voice-timeline-start" type="number" min="0" step="0.1" value="${((slide.voiceOver.timelineStartMs ?? 0) / 1000).toFixed(1)}" /></div><div class="field"><label>بداية المقطع (ث)</label><input data-prop="voice-start" type="number" min="0" step="0.1" value="${slide.voiceOver.startAt}" /></div><div class="field"><label>نهاية المقطع (ث)</label><input data-prop="voice-end" type="number" min="0" step="0.1" value="${slide.voiceOver.endAt ?? ""}" placeholder="النهاية"/></div><div class="field"><label>مستوى الصوت</label><input data-prop="voice-volume" type="number" min="0" max="100" value="${Math.round(slide.voiceOver.volume * 100)}" /></div><div class="field"><label>تدرج الدخول (ث)</label><input data-prop="voice-fade-in" type="number" min="0" step="0.1" value="${(slide.voiceOver.fadeInMs / 1000).toFixed(1)}" /></div><div class="field"><label>تدرج الخروج (ث)</label><input data-prop="voice-fade-out" type="number" min="0" step="0.1" value="${(slide.voiceOver.fadeOutMs / 1000).toFixed(1)}" /></div></div>
      <div class="toggle-row"><label><input data-prop="voice-autoplay" type="checkbox" ${slide.voiceOver.autoplay ? "checked" : ""}/> تشغيل تلقائي</label><label><input data-prop="voice-loop" type="checkbox" ${slide.voiceOver.loop ? "checked" : ""}/> تكرار</label></div>
      <div class="row-buttons"><button class="mini-btn" data-action="voiceover-pick">استبدال</button><button class="mini-btn danger-text" data-action="voiceover-clear">إزالة</button></div>` : `<button class="media-drop-btn" data-action="voiceover-pick"><span>＋</span><div><b>أضف تعليق صوتي</b><small>ملف صوت خاص بالشريحة</small></div></button>`}
  </div>
  ${fidelitySummaryHtml(slide)}
  <div class="prop-section"><div class="row-buttons">
      <button class="mini-btn" data-action="copy-slide">⧉ نسخ</button>
      <button class="mini-btn" data-action="paste">لصق</button>
      <button class="mini-btn" data-action="slide-duplicate">＋ تكرار</button>
      <button class="mini-btn" data-action="slide-up">↑</button>
      <button class="mini-btn" data-action="slide-down">↓</button>
      <button class="mini-btn danger-text" data-action="slide-delete">حذف</button>
    </div></div>`;
}
function commonElementProperties(element) {
    const advancedGeometry = advancedUiOpen ? `<div class="advanced-geometry"><div class="prop-heading compact"><h4>الموضع الدقيق</h4><span>متقدم</span></div><div class="fields-2 compact-fields">
      <div class="field"><label>أفقي</label><input data-prop="x" type="number" value="${Math.round(element.rect.x)}" /></div>
      <div class="field"><label>رأسي</label><input data-prop="y" type="number" value="${Math.round(element.rect.y)}" /></div>
      <div class="field"><label>العرض</label><input data-prop="width" type="number" value="${Math.round(element.rect.width)}" /></div>
      <div class="field"><label>الارتفاع</label><input data-prop="height" type="number" value="${Math.round(element.rect.height)}" /></div>
    </div></div>` : "";
    return `<div class="prop-section friendly-common-properties"><div class="prop-heading"><h3>${elementTypeLabel(element)}</h3><span>تحريك وتغيير الحجم من الشريحة</span></div>
    <div class="friendly-hint">اسحب العنصر لتحريكه، واسحب مقابض الزوايا لتغيير حجمه.</div>
    <div class="field"><label>الشفافية <b>${Math.round(element.opacity * 100)}%</b></label><input class="range" data-prop="opacity" type="range" min="0" max="100" value="${Math.round(element.opacity * 100)}" /></div>
    <div class="row-buttons">
      <button class="mini-btn" data-action="front">↑ للأمام</button>
      <button class="mini-btn" data-action="back">↓ للخلف</button>
      <button class="mini-btn ${element.locked ? "active" : ""}" data-action="lock">${element.locked ? "🔓 فك القفل" : "🔒 قفل"}</button>
    </div>${advancedGeometry}
  </div>`;
}
function textProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>النص</h3><span>تنسيق النص</span></div>
    <div class="field"><label>المحتوى</label><textarea id="text-content-input" data-prop="text">${esc(element.text)}</textarea></div>
    <div class="field"><label>الخط</label><input data-prop="font-family" value="${esc(element.style.fontFamily)}" /></div>
    <div class="fields-2">
      <div class="field"><label>الحجم</label><input data-prop="font-size" type="number" value="${element.style.fontSize}" /></div>
      <div class="field"><label>الوزن</label><select data-prop="font-weight"><option ${element.style.fontWeight === 400 ? "selected" : ""}>400</option><option ${element.style.fontWeight === 600 ? "selected" : ""}>600</option><option ${element.style.fontWeight === 700 ? "selected" : ""}>700</option><option ${element.style.fontWeight === 800 ? "selected" : ""}>800</option></select></div>
      <div class="field"><label>اللون</label><input data-prop="text-color" type="color" value="${element.style.color}" /></div>
      <div class="field"><label>تباعد السطور</label><input data-prop="line-height" type="number" step="0.05" value="${element.style.lineHeight}" /></div>
    </div>
    <div class="segmented"><button class="${element.style.align === "right" ? "active" : ""}" data-align="right">يمين</button><button class="${element.style.align === "center" ? "active" : ""}" data-align="center">وسط</button><button class="${element.style.align === "left" ? "active" : ""}" data-align="left">شمال</button></div>
    <div class="toggle-row text-fit-toggle"><label><input data-prop="text-autofit" type="checkbox" ${element.autoFit ? "checked" : ""}/> ملاءمة النص تلقائيًا داخل الصندوق</label></div><p class="text-fit-help">لو أوقفتها والنص أكبر من الصندوق، سيظهر تحذير بدل تغيير حجم الخط من نفسه.</p>
  </div>`;
}
function imageProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>الصورة</h3><span>صورة</span></div><div class="field"><label>طريقة الملاءمة</label><div class="segmented"><button data-fit="contain" class="${element.fit === "contain" ? "active" : ""}">احتواء</button><button data-fit="cover" class="${element.fit === "cover" ? "active" : ""}">ملء</button><button data-fit="fill" class="${element.fit === "fill" ? "active" : ""}">تمديد</button></div></div><div class="field"><label>استدارة الحواف</label><input data-prop="radius" type="number" min="0" value="${element.borderRadius}" /></div></div>`;
}
function videoProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>الفيديو</h3><span>أدوات الفيديو</span></div><div class="field"><label>طريقة الملاءمة</label><div class="segmented"><button data-media-fit="contain" class="${element.fit === "contain" ? "active" : ""}">احتواء</button><button data-media-fit="cover" class="${element.fit === "cover" ? "active" : ""}">ملء</button><button data-media-fit="fill" class="${element.fit === "fill" ? "active" : ""}">تمديد</button></div></div><div class="fields-2"><div class="field"><label>يبدأ في الشريحة (ث)</label><input data-prop="media-timeline-start" type="number" min="0" step="0.1" value="${((element.timelineStartMs ?? 0) / 1000).toFixed(1)}" /></div><div class="field"><label>بداية المقطع (ث)</label><input data-prop="media-start" type="number" min="0" step="0.1" value="${element.startAt}" /></div><div class="field"><label>نهاية المقطع (ث)</label><input data-prop="media-end" type="number" min="0" step="0.1" value="${element.endAt ?? ""}" placeholder="النهاية" /></div><div class="field"><label>مستوى الصوت %</label><input data-prop="media-volume" type="number" min="0" max="100" value="${Math.round(element.volume * 100)}" /></div><div class="field"><label>تدرج الدخول (ث)</label><input data-prop="media-fade-in" type="number" min="0" step="0.1" value="${(element.fadeInMs / 1000).toFixed(1)}" /></div><div class="field"><label>تدرج الخروج (ث)</label><input data-prop="media-fade-out" type="number" min="0" step="0.1" value="${(element.fadeOutMs / 1000).toFixed(1)}" /></div><div class="field"><label>سرعة التشغيل</label><select data-prop="media-rate">${[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => `<option value="${rate}" ${element.playbackRate === rate ? "selected" : ""}>${rate}×</option>`).join("")}</select></div><div class="field"><label>استدارة الحواف</label><input data-prop="media-radius" type="number" min="0" value="${element.borderRadius}" /></div></div><div class="toggle-row"><label><input data-prop="media-autoplay" type="checkbox" ${element.autoplay ? "checked" : ""}/> تشغيل تلقائي</label><label><input data-prop="media-muted" type="checkbox" ${element.muted ? "checked" : ""}/> كتم الصوت</label><label><input data-prop="media-loop" type="checkbox" ${element.loop ? "checked" : ""}/> تكرار</label><label><input data-prop="media-controls" type="checkbox" ${element.controls ? "checked" : ""}/> إظهار أدوات التشغيل</label></div><p class="media-help">الـTrim وFade غير تدميريين: الملف الأصلي لا يتغير.</p></div>`;
}
function audioProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>الصوت</h3><span>${mediaRoleLabel(element.trackRole)}</span></div>${waveformHtml(element.assetId, "inspector-waveform")}<div class="fields-2"><div class="field"><label>نوع التراك</label><select data-prop="audio-role"><option value="generic" ${element.trackRole === "generic" ? "selected" : ""}>صوت عام</option><option value="narration" ${element.trackRole === "narration" ? "selected" : ""}>تعليق صوتي</option><option value="music" ${element.trackRole === "music" ? "selected" : ""}>موسيقى</option><option value="sfx" ${element.trackRole === "sfx" ? "selected" : ""}>مؤثر صوتي</option></select></div><div class="field"><label>يبدأ في الشريحة (ث)</label><input data-prop="media-timeline-start" type="number" min="0" step="0.1" value="${((element.timelineStartMs ?? 0) / 1000).toFixed(1)}" /></div><div class="field"><label>بداية المقطع (ث)</label><input data-prop="media-start" type="number" min="0" step="0.1" value="${element.startAt}" /></div><div class="field"><label>نهاية المقطع (ث)</label><input data-prop="media-end" type="number" min="0" step="0.1" value="${element.endAt ?? ""}" placeholder="النهاية" /></div><div class="field"><label>مستوى الصوت %</label><input data-prop="media-volume" type="number" min="0" max="100" value="${Math.round(element.volume * 100)}" /></div><div class="field"><label>تدرج الدخول (ث)</label><input data-prop="media-fade-in" type="number" min="0" step="0.1" value="${(element.fadeInMs / 1000).toFixed(1)}" /></div><div class="field"><label>تدرج الخروج (ث)</label><input data-prop="media-fade-out" type="number" min="0" step="0.1" value="${(element.fadeOutMs / 1000).toFixed(1)}" /></div></div><div class="toggle-row"><label><input data-prop="media-autoplay" type="checkbox" ${element.autoplay ? "checked" : ""}/> تشغيل تلقائي</label><label><input data-prop="media-loop" type="checkbox" ${element.loop ? "checked" : ""}/> تكرار</label><label><input data-prop="media-controls" type="checkbox" ${element.controls ? "checked" : ""}/> إظهار أدوات التشغيل</label><label><input data-prop="audio-duck" type="checkbox" ${element.duckUnderVoiceOver ? "checked" : ""}/> اخفضه تحت تعليق صوتي</label></div><p class="media-help">يمكن إضافة أكثر من Audio Element؛ كل واحد يظهر كتراك مستقل على الـTimeline.</p></div>`;
}
function bulletListProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>النقاط</h3><span>${element.items.length} نقاط</span></div><div class="segmented"><button data-list-style="disc" class="${element.bulletStyle === "disc" ? "active" : ""}">•</button><button data-list-style="number" class="${element.bulletStyle === "number" ? "active" : ""}">1 2 3</button><button data-list-style="check" class="${element.bulletStyle === "check" ? "active" : ""}">✓</button></div><div class="rich-editor-list">${element.items.map((item, i) => `<div class="rich-editor-row"><input data-list-index="${i}" value="${esc(item)}"/><button data-remove-list="${i}" title="حذف">×</button></div>`).join("")}</div><button class="wide-mini-btn" data-action="list-add">＋ إضافة نقطة</button><button class="wide-mini-btn list-explode-btn" data-action="list-explode">↗ حوّل كل نقطة لعنصر مستقل</button><p class="media-help">بعد التحويل تقدر تغيّر لون ومكان وكليك كل نقطة لوحدها، وUndo يرجع القائمة كما كانت.</p></div>`;
}
function cardProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>الكارت</h3><span>كارت</span></div><div class="field"><label>العنوان</label><input data-prop="card-title" value="${esc(element.title)}"/></div><div class="field"><label>النص</label><textarea data-prop="card-body">${esc(element.body)}</textarea></div><div class="fields-2"><div class="field"><label>الخلفية</label><input data-prop="card-bg" type="color" value="${element.background}"/></div><div class="field"><label>اللون المميز</label><input data-prop="card-accent" type="color" value="${element.accentColor}"/></div><div class="field"><label>استدارة الحواف</label><input data-prop="card-radius" type="number" min="0" value="${element.borderRadius}"/></div></div></div>`;
}
function shapeProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>الشكل</h3><span>شكل</span></div><div class="segmented"><button data-shape-kind="rectangle" class="${element.shape === "rectangle" ? "active" : ""}">مستطيل</button><button data-shape-kind="circle" class="${element.shape === "circle" ? "active" : ""}">دائرة</button><button data-shape-kind="line" class="${element.shape === "line" ? "active" : ""}">خط</button></div><div class="fields-2"><div class="field"><label>تمديد</label><input data-prop="shape-fill" type="color" value="${element.fill}"/></div><div class="field"><label>لون الحد</label><input data-prop="shape-border" type="color" value="${element.borderColor}"/></div><div class="field"><label>سمك الحد</label><input data-prop="shape-border-width" type="number" min="0" value="${element.borderWidth}"/></div><div class="field"><label>استدارة الحواف</label><input data-prop="shape-radius" type="number" min="0" value="${element.borderRadius}"/></div></div></div>`;
}
function questionProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>السؤال</h3><span>${element.choices.length} اختيارات</span></div><div class="field"><label>نص السؤال</label><textarea data-prop="question-text">${esc(element.question)}</textarea></div><div class="rich-editor-list">${element.choices.map((choice, i) => `<div class="rich-editor-row choice-row ${i === element.correctIndex ? "is-correct" : ""}"><button data-correct-choice="${i}" title="الإجابة الصحيحة">${i === element.correctIndex ? "✓" : "○"}</button><input data-choice-index="${i}" value="${esc(choice)}"/><button data-remove-choice="${i}" title="حذف">×</button></div>`).join("")}</div><button class="wide-mini-btn" data-action="question-add-choice">＋ إضافة اختيار</button><div class="field"><label>التفسير</label><textarea data-prop="question-explanation">${esc(element.explanation)}</textarea></div><div class="toggle-row"><label><input data-prop="question-show-answer" type="checkbox" ${element.showAnswer ? "checked" : ""}/> إظهار الإجابة والتفسير</label></div><div class="field"><label>لون السؤال</label><input data-prop="question-accent" type="color" value="${element.accentColor}"/></div></div>`;
}
function noteProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>الملاحظة</h3><span>تنبيه بصري</span></div><div class="field"><label>النص</label><textarea data-prop="note-text">${esc(element.text)}</textarea></div><div class="segmented"><button data-note-variant="info" class="${element.variant === "info" ? "active" : ""}">معلومة</button><button data-note-variant="success" class="${element.variant === "success" ? "active" : ""}">نجاح</button><button data-note-variant="warning" class="${element.variant === "warning" ? "active" : ""}">تنبيه</button><button data-note-variant="accent" class="${element.variant === "accent" ? "active" : ""}">مميز</button></div></div>`;
}
function comparisonColumnEditor(side, title, items) {
    return `<div class="comparison-editor-col"><div class="field"><label>${side === "right" ? "عنوان اليمين" : "عنوان الشمال"}</label><input data-comparison-title="${side}" value="${esc(title)}"/></div>${items.map((item, i) => `<div class="rich-editor-row"><input data-comparison-item="${side}" data-index="${i}" value="${esc(item)}"/><button data-remove-comparison="${side}" data-index="${i}">×</button></div>`).join("")}<button class="wide-mini-btn" data-add-comparison="${side}">＋ نقطة</button></div>`;
}
function comparisonProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>المقارنة</h3><span>عمودان</span></div><div class="comparison-editor">${comparisonColumnEditor("right", element.rightTitle, element.rightItems)}${comparisonColumnEditor("left", element.leftTitle, element.leftItems)}</div><div class="field"><label>اللون المميز</label><input data-prop="comparison-accent" type="color" value="${element.accentColor}"/></div></div>`;
}
function readingProperties(element) {
    return `<div class="prop-section"><div class="prop-heading"><h3>قطعة القراءة</h3><span>قطعة قراءة</span></div><div class="field"><label>العنوان</label><input data-prop="reading-title" value="${esc(element.title)}"/></div><div class="field"><label>القطعة</label><textarea class="passage-input" data-prop="reading-passage">${esc(element.passage)}</textarea></div><div class="field"><label>اللون المميز</label><input data-prop="reading-accent" type="color" value="${element.accentColor}"/></div></div>`;
}
function animationProperties(element) {
    const anim = animationOf(element);
    return `<div class="prop-section animation-props"><div class="prop-heading"><h3>الحركة والظهور</h3><span>Timeline</span></div>
    <div class="toggle-row"><label><input data-prop="anim-enabled" type="checkbox" ${anim.enabled ? "checked" : ""}/> تفعيل الظهور الزمني</label></div>
    <div class="field"><label>طريقة الدخول</label><select data-prop="anim-entrance">${["none", "fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "zoomIn", "pop"].map((kind) => `<option value="${kind}" ${anim.entrance === kind ? "selected" : ""}>${animationLabel(kind)}</option>`).join("")}</select></div>
    <div class="fields-2"><div class="field"><label>التأخير (ث)</label><input data-prop="anim-delay" type="number" min="0" step="0.1" value="${(anim.delayMs / 1000).toFixed(1)}" /></div><div class="field"><label>مدة الحركة (ث)</label><input data-prop="anim-duration" type="number" min="0.08" step="0.05" value="${(anim.durationMs / 1000).toFixed(2)}" /></div><div class="field"><label>ترتيب الظهور</label><input data-prop="anim-order" type="number" min="0" step="1" value="${anim.revealOrder}" /></div></div>
    <div class="animation-preview-chip"><span>${anim.enabled ? "●" : "○"}</span><b>${animationLabel(anim.entrance)}</b><small>${(anim.delayMs / 1000).toFixed(1)}s → ${((anim.delayMs + anim.durationMs) / 1000).toFixed(1)}s</small></div>
  </div>`;
}
function multiSelectionProperties() {
    const selected = selectedElements();
    if (selected.length < 2)
        return "";
    const grouped = selected.some(e => e.groupId);
    return `<div class="prop-section multi-props"><div class="prop-heading"><h3>تحديد متعدد</h3><span>${selected.length} عناصر</span></div>
    <div class="selection-summary"><b>${selected.length}</b><span>حرّكهم معًا أو رتّبهم بدقة</span></div>
    <div class="align-grid"><button data-align-selection="left">⇤ يسار</button><button data-align-selection="centerX">↔ وسط أفقي</button><button data-align-selection="right">يمين ⇥</button><button data-align-selection="top">↥ أعلى</button><button data-align-selection="centerY">↕ وسط رأسي</button><button data-align-selection="bottom">↧ أسفل</button></div>
    <div class="row-buttons"><button class="mini-btn" data-distribute-selection="horizontal">⋯ توزيع أفقي</button><button class="mini-btn" data-distribute-selection="vertical">⋮ توزيع رأسي</button></div>
    <div class="row-buttons"><button class="mini-btn" data-action="${grouped ? "ungroup-selection" : "group-selection"}">${grouped ? "⛓‍💥 فك التجميع" : "⛓ تجميع"}</button><button class="mini-btn danger-text" data-action="delete-selection">حذف المحدد</button></div>
  </div>`;
}
function layersHtml(slide) {
    const q = layerSearch.trim().toLowerCase();
    const layers = [...slide.elements].sort((a, b) => b.zIndex - a.zIndex).filter(e => !q || e.name.toLowerCase().includes(q) || elementTypeLabel(e).includes(layerSearch.trim()));
    return `<div class="layers-section"><div class="layers-head"><div><span class="eyebrow">العناصر</span><strong>الطبقات</strong></div><span>${layers.length}</span></div>
    <div class="layer-search"><span>⌕</span><input id="layer-search" placeholder="ابحث عن عنصر…" value="${esc(layerSearch)}" /></div>
    <div class="layers-list">${layers.map(e => `<div class="layer-row ${selectedElementIds.has(e.id) ? "active" : ""}" data-layer-id="${e.id}"><button class="layer-icon" data-layer-select="${e.id}">${e.type === "text" ? "T" : e.type === "image" ? "▧" : e.type === "video" ? "▶" : e.type === "audio" ? "♫" : "◇"}</button><button class="layer-name" data-layer-select="${e.id}"><b>${esc(e.name)}</b><small>${elementTypeLabel(e)}${e.groupId ? " · Group" : ""}</small></button><button data-layer-visible="${e.id}" title="إظهار/إخفاء">${e.visible ? "◉" : "○"}</button><button data-layer-lock="${e.id}" title="قفل/فك">${e.locked ? "🔒" : "🔓"}</button></div>`).join("") || `<div class="layers-empty">لا توجد عناصر مطابقة.</div>`}</div>
  </div>`;
}
function contextMenuHtml() {
    if (!contextMenu)
        return "";
    const hasElement = !!contextMenu.elementId;
    return `<div class="context-menu" id="context-menu" style="left:${contextMenu.x}px;top:${contextMenu.y}px">
    ${hasElement ? `<button data-action="copy-element">⧉ <span>نسخ العنصر</span><kbd>Ctrl C</kbd></button><button data-action="duplicate-element">＋ <span>تكرار</span><kbd></kbd></button><button data-action="front">↑ <span>للأمام</span></button><button data-action="back">↓ <span>للخلف</span></button><i></i>` : ""}
    <button data-action="paste">↳ <span>لصق</span><kbd>Ctrl V</kbd></button>
    ${selectedElementIds.size > 1 ? `<button data-action="group-selection">⛓ <span>تجميع المحدد</span></button>` : ""}
    ${hasElement ? `<i></i><button class="danger" data-action="delete-selection">× <span>حذف</span><kbd>Del</kbd></button>` : ""}
  </div>`;
}
function recoveryHtml() {
    if (!recoveryProject)
        return "";
    return `<div class="recovery-toast"><div class="recovery-icon">↺</div><div><b>وجدنا Auto-save قابل للاسترجاع</b><span>${esc(recoveryProject.title)} · ${new Date(recoveryProject.metadata.updatedAt).toLocaleString("ar-EG")}</span></div><button data-action="recover-autosave">استرجاع</button><button class="dismiss" data-action="dismiss-recovery">×</button></div>`;
}
function propertiesHtml() {
    const slide = currentSlide();
    const element = selectedElement();
    if (!slide)
        return `<div class="empty-state">لا توجد شريحة.</div>`;
    if (selectedElementIds.size > 1)
        return multiSelectionProperties();
    if (!element)
        return slideProperties(slide) + `<div class="empty-state"><div class="empty-icon">✦</div><strong>اختر عنصرًا للتعديل</strong><span>كل الأدوات المناسبة ستظهر هنا تلقائيًا.</span></div>`;
    const specific = element.type === "text" ? textProperties(element) : element.type === "image" ? imageProperties(element) : element.type === "video" ? videoProperties(element) : element.type === "audio" ? audioProperties(element) : element.type === "bulletList" ? bulletListProperties(element) : element.type === "card" ? cardProperties(element) : element.type === "shape" ? shapeProperties(element) : element.type === "question" ? questionProperties(element) : element.type === "note" ? noteProperties(element) : element.type === "comparison" ? comparisonProperties(element) : readingProperties(element);
    return commonElementProperties(element) + animationProperties(element) + specific;
}
function contextualToolbarHtml() {
    const slide = currentSlide();
    if (isLegacyPatchEditMode(slide) && legacyNodeSelection) {
        const node = legacyNodeSelection;
        const canText = !['img', 'video', 'audio', 'source', 'svg', 'path'].includes(node.tag) && node.childElementCount === 0 && !!node.text && !/screen|slide|scene|page|stage|canvas/i.test(node.className || "");
        if (canText)
            return `<div class="context-tools legacy-context-tools"><span class="context-label">نص</span><button data-legacy-font-step="-2" title="تصغير الخط">A−</button><strong>${Math.round(parseFloat(node.fontSize) || 16)}</strong><button data-legacy-font-step="2" title="تكبير الخط">A+</button><span class="divider"></span><button data-legacy-weight="700" title="عريض"><b>B</b></button><button data-legacy-font-style="italic" title="مائل"><i>I</i></button><button data-legacy-decoration="underline" title="تحته خط"><u>U</u></button><span class="divider"></span><button data-legacy-align="right" title="يمين">☷</button><button data-legacy-align="center" title="وسط">☰</button><button data-legacy-align="left" title="يسار">☵</button><span class="divider"></span><button data-action="save-slide">✓ حفظ الشريحة</button></div>`;
        if (node.tag === "img")
            return `<div class="context-tools legacy-context-tools"><span class="context-label">صورة</span><button data-action="legacy-replace-image">استبدال</button><button data-legacy-fit="contain">احتواء</button><button data-legacy-fit="cover">ملء</button><button data-legacy-rotate="-15">↶</button><button data-legacy-rotate="15">↷</button><span class="divider"></span><button data-action="save-slide">✓ حفظ الشريحة</button></div>`;
        if (node.tag === "video" || node.tag === "audio")
            return `<div class="context-tools legacy-context-tools"><span class="context-label">${node.tag === "audio" ? "صوت" : "فيديو"}</span><button data-action="legacy-media-play">▶</button><button data-action="legacy-replace-media">استبدال</button><button data-action="legacy-media-to-track">المونتاج</button><span class="divider"></span><button data-action="save-slide">✓ حفظ الشريحة</button></div>`;
        return `<div class="context-tools legacy-context-tools"><span class="context-label">عنصر بصري</span><button data-legacy-rotate="-15">↶ تدوير</button><button data-legacy-rotate="15">تدوير ↷</button><button data-action="copilot-open">✦ المساعد</button><span class="divider"></span><button data-action="save-slide">✓ حفظ الشريحة</button></div>`;
    }
    const element = selectedElement();
    if (selectedElementIds.size > 1)
        return `<div class="context-tools multi-context"><span class="context-label">${selectedElementIds.size} عناصر</span><button data-align-selection="left">⇤</button><button data-align-selection="centerX">↔</button><button data-align-selection="right">⇥</button><span class="divider"></span><button data-action="group-selection">⛓ تجميع</button></div>`;
    if (!element)
        return `<div class="context-pill"><span class="dot"></span> الشريحة ${currentProject().slides.findIndex((s) => s.id === activeSlideId) + 1} من ${currentProject().slides.length}</div>`;
    if (element.type === "text") {
        return `<div class="context-tools"><span class="context-label">نص</span><button data-quick-font="-2">A−</button><strong>${element.style.fontSize}</strong><button data-quick-font="2">A+</button><span class="divider"></span><button data-align="right" class="${element.style.align === "right" ? "active" : ""}">يمين</button><button data-align="center" class="${element.style.align === "center" ? "active" : ""}">وسط</button><button data-align="left" class="${element.style.align === "left" ? "active" : ""}">شمال</button></div>`;
    }
    if (element.type === "image") {
        return `<div class="context-tools"><span class="context-label">صورة</span><button data-fit="contain" class="${element.fit === "contain" ? "active" : ""}">احتواء</button><button data-fit="cover" class="${element.fit === "cover" ? "active" : ""}">ملء</button><button data-action="add-image">استبدال/إضافة</button></div>`;
    }
    if (element.type === "video")
        return `<div class="context-tools"><span class="context-label">فيديو</span><button data-media-fit="contain" class="${element.fit === "contain" ? "active" : ""}">احتواء</button><button data-media-fit="cover" class="${element.fit === "cover" ? "active" : ""}">ملء</button><button data-action="preview">▶ معاينة</button></div>`;
    if (element.type === "audio")
        return `<div class="context-tools"><span class="context-label">صوت</span><button data-action="preview">▶ استماع بالمعاينة</button></div>`;
    if (element.type === "bulletList")
        return `<div class="context-tools"><span class="context-label">نقاط</span><button data-action="list-add">＋ نقطة</button><strong>${element.items.length}</strong></div>`;
    if (element.type === "question")
        return `<div class="context-tools"><span class="context-label">سؤال</span><button data-action="question-add-choice">＋ اختيار</button><strong>${element.choices.length}</strong></div>`;
    if (element.type === "note")
        return `<div class="context-tools"><span class="context-label">ملاحظة</span><button data-note-variant="info">معلومة</button><button data-note-variant="warning">تنبيه</button></div>`;
    if (element.type === "shape")
        return `<div class="context-tools"><span class="context-label">شكل</span><button data-shape-kind="rectangle">▭</button><button data-shape-kind="circle">○</button><button data-shape-kind="line">—</button></div>`;
    return `<div class="context-pill">${elementTypeLabel(element)}</div>`;
}
function commandPaletteHtml() {
    if (!paletteOpen)
        return "";
    return `<div class="palette-backdrop" id="palette-backdrop"><div class="command-palette" role="dialog" aria-modal="true">
    <div class="palette-title"><strong>ماذا تريد أن تفعل؟</strong><span>ESC للإغلاق</span></div>
    <button data-action="copilot-open"><b>✦</b><span><strong>المساعد الذكي</strong><small>اكتب طلبك بالعربي → خطة → مراجعة → تنفيذ</small></span><kbd>Ctrl J</kbd></button>
    <button data-action="project-hub"><b>◆</b><span><strong>المشاريع والاستيراد</strong><small>فتح سريع، ZIP Package Import، HTML Import، دمج المشاريع</small></span><kbd>M</kbd></button>
    <button data-action="package-import"><b>ZIP</b><span><strong>استيراد باكدج كامل</strong><small>يفك ZIP ويربط الـAssets تلقائيًا</small></span><kbd></kbd></button>
    <button data-action="smart-design"><b>✦</b><span><strong>تصميم ذكي</strong><small>ترتيبات وقوالب ذكية قابلة للتعديل</small></span><kbd>D</kbd></button>
    <button data-action="lesson-builder"><b>نص</b><span><strong>إنشاء درس من المحتوى</strong><small>تحليل → تخطيط → معاينة → إنشاء</small></span><kbd>B</kbd></button>
    <button data-action="add-slide"><b>＋</b><span><strong>إضافة شريحة</strong><small>بعد الشريحة الحالية</small></span><kbd>S</kbd></button>
    <button data-action="add-text"><b>T</b><span><strong>إضافة نص</strong><small>عنوان قابل للتحريك والتعديل</small></span><kbd>T</kbd></button>
    <button data-action="add-image"><b>▧</b><span><strong>إضافة صورة</strong><small>من جهازك مباشرة</small></span><kbd>I</kbd></button>
    <div class="palette-separator"><span>عناصر تعليمية</span></div>
    <button data-action="add-bullets"><b>•</b><span><strong>قائمة نقاط</strong><small>زود أو احذف أي عدد من الـنقاط</small></span><kbd></kbd></button>
    <button data-action="add-question"><b>?</b><span><strong>سؤال واختيارات</strong><small>اختيارات ديناميكية + إجابة + تفسير</small></span><kbd></kbd></button>
    <button data-action="add-card"><b>▤</b><span><strong>كارت شرح</strong><small>عنوان + نص + Accent قابل للتخصيص</small></span><kbd></kbd></button>
    <button data-action="add-note"><b>!</b><span><strong>ملاحظة / Callout</strong><small>معلومة، تنبيه، نجاح أو Highlight</small></span><kbd></kbd></button>
    <button data-action="add-comparison"><b>⇄</b><span><strong>مقارنة</strong><small>عمودان ونقاط مستقلة لكل جانب</small></span><kbd></kbd></button>
    <button data-action="add-reading"><b>¶</b><span><strong>قطعة قراءة</strong><small>عنوان + Passage طويل قابل للتحرير</small></span><kbd></kbd></button>
    <button data-action="add-shape"><b>◇</b><span><strong>شكل</strong><small>مستطيل، دائرة أو خط</small></span><kbd></kbd></button>
    <div class="palette-separator"><span>وسائط</span></div>
    <button data-action="add-video"><b>▶</b><span><strong>إضافة فيديو</strong><small>MP4/WebM داخل الـCanvas</small></span><kbd>V</kbd></button>
    <button data-action="add-audio"><b>♫</b><span><strong>إضافة صوت</strong><small>مقطع صوتي قابل للتحريك</small></span><kbd>A</kbd></button>
    <button data-action="voiceover-pick"><b>VO</b><span><strong>تعليق صوتي للشريحة</strong><small>تعليق صوتي مرتبط بالشريحة الحالية</small></span><kbd></kbd></button>
    <button data-action="preview"><b>▶</b><span><strong>معاينة</strong><small>اعرض الشريحة بدون أدوات التحرير</small></span><kbd>P</kbd></button>
    <button data-action="paste"><b>↳</b><span><strong>لصق</strong><small>شريحة أو عنصر من مشروع آخر</small></span><kbd>Ctrl V</kbd></button>
    <button data-action="save-slide"><b>✓</b><span><strong>حفظ الشريحة</strong><small>احفظ حالة الشريحة الحالية بدون حفظ ملف المشروع كله</small></span><kbd>Ctrl Shift S</kbd></button>
    <button data-action="save"><b>↓</b><span><strong>حفظ المشروع</strong><small>حفظ المشروع كله بصيغة البرنامج</small></span><kbd>Ctrl S</kbd></button>
  </div></div>`;
}
function importBusyHtml() {
    if (!packageImportBusy)
        return "";
    return `<div class="import-busy-backdrop"><div class="import-busy-card"><div class="import-spinner"></div><span class="eyebrow">استيراد الملف المضغوط</span><strong>بنفتح الباكدج بنفس العرض الأصلي</strong><p>جاري فهرسة ZIP، قراءة الـModules، وربط الـAssets مرة واحدة بدون إعادة تصميم تلقائي…</p><small>الملفات الكبيرة قد تحتاج وقتًا حسب حجم الصور والفيديو.</small></div></div>`;
}
function recentWorkspaceHtml() {
    const items = loadRecentWorkspace();
    if (!items.length)
        return `<section class="recent-workspace empty"><header><div><b>الأخيرة</b><small>ستظهر هنا المشاريع والعروض التي فتحتها أو حفظتها.</small></div></header></section>`;
    return `<section class="recent-workspace"><header><div><b>الأخيرة</b><small>قائمة محلية خفيفة فقط — الملفات نفسها تظل على جهازك.</small></div></header><div class="recent-workspace-list">${items.slice(0, 6).map(item => `<article class="recent-workspace-item"><span class="recent-kind ${item.kind}">${item.kind === "project" ? "✎" : "▶"}</span><div><b>${esc(item.name)}</b><small>${item.kind === "project" ? "مشروع" : "عرض"} · ${recentTimeLabel(item.lastUsed)}${item.pathHint ? ` · ${esc(item.pathHint.split(/[\\/]/).slice(-2).join("/"))}` : ""}</small></div><button data-recent-open="${esc(item.id)}" data-recent-kind="${item.kind}">${isDesktopRuntime() ? "تحديد وفتح" : "فتح"}</button><button class="recent-remove" data-recent-remove="${esc(item.id)}" title="إزالة من القائمة فقط">×</button></article>`).join("")}</div></section>`;
}
function projectHubHtml() {
    if (!projectHubOpen)
        return "";
    if (!mergeEntries.length) {
        return `<div class="hub-backdrop" id="project-hub-backdrop"><section class="project-hub" role="dialog" aria-modal="true">
      <div class="hub-head"><div><span class="eyebrow">ابدأ</span><h2>ماذا تريد أن تفعل؟</h2><p>افتح، استورد، أو ادمج من غير ما تغيّر طريقة شغلك.</p></div><button class="hub-close" data-action="close-project-hub">×</button></div>
      <div class="hub-grid">
        <button class="hub-card" data-action="open"><b>✎</b><span><strong>تعديل مشروع جاهز</strong><small>افتح ملف ECS وعدّل أي حاجة فورًا.</small></span></button>
        <button class="hub-card show-hub-card" data-action="open-show"><b>▶</b><span><strong>فتح عرض محفوظ</strong><small>شغّل ملف ECS Show داخل وضع التدريس.</small></span></button>
        <button class="hub-card package-card" data-action="package-import"><b>ZIP</b><span><strong>استيراد ملف مضغوط</strong><small>استيراد ZIP كامل بالصور والفيديو والصوت مع الحفاظ على الأصل.</small></span></button>
        <button class="hub-card accent" data-action="legacy-import"><b>HTML</b><span><strong>استيراد ملف HTML</strong><small>يفتح ملفات HTML ويحافظ على الأصل ويحلل بنيتها تلقائيًا.</small></span></button>
        <button class="hub-card" data-action="merge-pick"><b>⇄</b><span><strong>دمج وتجميع</strong><small>اختار كذا مشروع، رتبهم، وخد الشرائح اللي محتاجها.</small></span></button>
        <button class="hub-card lesson-hub-card" data-action="lesson-builder"><b>AI</b><span><strong>أنشئ درسًا من المحتوى</strong><small>الصق المحتوى العلمي وسيتم تحليله وتقسيمه قبل بناء الشرائح.</small></span></button><button class="hub-card copilot-hub-card" data-action="copilot-open"><b>✦</b><span><strong>المساعد الذكي</strong><small>اكتب أمرًا بالعربي، راجع خطة التغييرات، ثم طبّقها كـUndo واحد.</small></span></button>
        <button class="hub-card health-hub-card" data-action="health-open"><b>✓</b><span><strong>فحص المشروع</strong><small>افحص الوسائط، الحدود، الأسئلة، التوقيت وحجم المشروع قبل النشر.</small></span></button>
        <button class="hub-card" data-action="asset-manager"><b>▣</b><span><strong>الوسائط</strong><small>اعرف كل ملف مستخدم فين ونظّف الملفات غير المستخدمة.</small></span></button>
        <button class="hub-card" data-action="new"><b>＋</b><span><strong>مشروع جديد</strong><small>ابدأ Canvas نظيف من الصفر.</small></span></button>
        <button class="hub-card smart-hub-card" data-action="smart-design"><b>✦</b><span><strong>ابدأ من قالب</strong><small>قوالب وترتيبات جاهزة قابلة للتعديل.</small></span></button>
      </div>
      ${recentWorkspaceHtml()}
      <div class="hub-foot"><span>${studioClipboard ? `الحافظة جاهزة: ${studioClipboard.kind === "slide" ? "شريحة" : "عنصر"}` : "تلميح: إزالة عنصر من «الأخيرة» لا تحذف الملف من جهازك."}</span></div>
    </section></div>`;
    }
    return `<div class="hub-backdrop" id="project-hub-backdrop"><section class="project-hub merge-hub" role="dialog" aria-modal="true">
    <div class="hub-head"><div><span class="eyebrow">دمج المشاريع</span><h2>رتّب المشاريع والشرائح</h2><p>الترتيب من أعلى لأسفل هو ترتيب الدمج النهائي.</p></div><button class="hub-close" data-action="close-project-hub">×</button></div>
    <div class="merge-list">${mergeEntries.map((entry, index) => `<article class="merge-project" data-merge-index="${index}">
      <header><div><strong>${esc(entry.project.title)}</strong><span>${esc(entry.fileName)} · ${entry.project.slides.length} شريحة</span></div><div class="merge-order"><button data-merge-action="up" title="لأعلى">↑</button><button data-merge-action="down" title="لأسفل">↓</button></div></header>
      <div class="merge-toolbar"><button data-merge-action="all">تحديد الكل</button><button data-merge-action="none">إلغاء الكل</button><b>${entry.selected.size} محددة</b></div>
      <div class="merge-slides">${entry.project.slides.map((slide, slideIndex) => `<label class="merge-slide ${entry.selected.has(slide.id) ? "selected" : ""}"><input type="checkbox" data-merge-slide="${esc(slide.id)}" ${entry.selected.has(slide.id) ? "checked" : ""}/><span><b>${String(slideIndex + 1).padStart(2, "0")}</b>${esc(slide.name)}</span></label>`).join("")}</div>
    </article>`).join("")}</div>
    <div class="merge-actions"><button class="tool-btn ghost" data-action="merge-pick">＋ إضافة ملفات</button><span class="merge-spacer"></span><button class="tool-btn" data-action="merge-append">إضافة للمشروع الحالي</button><button class="tool-btn primary" data-action="merge-new">إنشاء مشروع مدمج جديد</button></div>
  </section></div>`;
}
function smartDesignHtml() {
    if (!smartDesignOpen)
        return "";
    const slide = currentSlide();
    return `<div class="smart-backdrop" id="smart-design-backdrop"><section class="smart-design" role="dialog" aria-modal="true">
    <header class="smart-head"><div><span class="eyebrow">تصميم ذكي</span><h2>رتّب بسرعة… ثم عدّل بحرية</h2><p>الـLayout مجرد نقطة بداية قابلة للـUndo. والـTemplate ينشئ شريحة عادية تقدر تغيّر فيها كل Pixel.</p></div><button class="hub-close" data-action="smart-design-close">×</button></header>
    <div class="smart-content">
      <section class="smart-section"><div class="smart-section-title"><div><b>✦ Smart Layout</b><span>${slide?.elements.length ?? 0} عنصر في الشريحة الحالية</span></div><small>لا يحذف أي عنصر ولا يغير المحتوى.</small></div>
        <div class="layout-grid">${smartLayoutPresets.map((preset, index) => `<button class="layout-card layout-${preset.id}" data-smart-layout="${preset.id}"><span class="layout-mini"><i></i><i></i><i></i><i></i></span><b>${esc(preset.name)}</b><small>${esc(preset.description)}</small><em>${String(index + 1).padStart(2, "0")}</em></button>`).join("")}</div>
      </section>
      <section class="smart-section template-section"><div class="smart-section-title"><div><b>▦ Templates من DNA الحالي</b><span>شرائح جاهزة لكن غير مقفولة</span></div><small>تُضاف بعد الشريحة الحالية.</small></div>
        <div class="template-grid">${slideTemplates.map((template) => `<button class="template-card" data-template-id="${template.id}"><span class="template-tag">${esc(template.tag)}</span><div class="template-preview preview-${template.id}"><i></i><i></i><i></i><i></i></div><b>${esc(template.name)}</b><small>${esc(template.description)}</small><strong>＋ إضافة</strong></button>`).join("")}</div>
      </section>
    </div>
    <footer class="smart-foot"><span>بعد التطبيق: Drag / Resize / Undo / Timeline وكل الأدوات تفضل شغالة عادي.</span><button class="tool-btn ghost" data-action="smart-design-close">إغلاق</button></footer>
  </section></div>`;
}
function applySmartLayout(preset) {
    const slide = currentSlide();
    if (!slide)
        return;
    const commands = buildSmartLayoutCommands(slide, currentProject().canvas, preset);
    if (!commands.length)
        return status("لا توجد عناصر قابلة للترتيب");
    smartDesignOpen = false;
    dispatch({ type: "batch", commands });
    status(`تم تطبيق ${smartLayoutPresets.find(p => p.id === preset)?.name ?? "Smart Layout"} — Undo متاح`);
}
function addTemplateSlide(templateId) {
    const slide = createSlideFromTemplate(templateId);
    const index = Math.max(0, currentProject().slides.findIndex(s => s.id === activeSlideId) + 1);
    activeSlideId = slide.id;
    clearSelection();
    smartDesignOpen = false;
    projectHubOpen = false;
    dispatch({ type: "slide.add", slide, index });
    status(`تمت إضافة Template: ${slide.name}`);
}
function timelineHtml() {
    if (!timelineOpen)
        return "";
    const slide = currentSlide();
    if (!slide)
        return "";
    const total = slideDuration(slide);
    timelinePlayheadMs = Math.max(0, Math.min(total, timelinePlayheadMs));
    const playheadPct = Math.max(0, Math.min(100, timelinePlayheadMs / Math.max(1, total) * 100));
    const seconds = (total / 1000).toFixed(1);
    const tracks = [...slide.elements].sort((a, b) => {
        const am = a.type === "audio" ? 0 : a.type === "video" ? 1 : 2;
        const bm = b.type === "audio" ? 0 : b.type === "video" ? 1 : 2;
        return am - bm || animationOf(a).revealOrder - animationOf(b).revealOrder || a.zIndex - b.zIndex;
    });
    const ticks = Array.from({ length: 6 }, (_, i) => Math.round(total * i / 5));
    const rows = tracks.map((element) => {
        const anim = animationOf(element);
        const isMedia = element.type === "video" || element.type === "audio";
        const start = isMedia ? (element.timelineStartMs ?? 0) : (anim.enabled ? anim.delayMs : 0);
        const asset = isMedia ? assetById(element.assetId) : undefined;
        const dur = isMedia ? Math.max(300, clipDurationMs(element, asset)) : (anim.enabled ? anim.durationMs : 80);
        const left = Math.min(99, start / total * 100);
        const width = Math.max(1.2, Math.min(100 - left, dur / total * 100));
        const mediaMeta = isMedia ? `${(element.startAt).toFixed(1)}–${element.endAt != null ? element.endAt.toFixed(1) : asset?.durationMs ? `${(asset.durationMs / 1000).toFixed(1)}` : "…"}s` : "";
        const role = element.type === "audio" ? mediaRoleLabel(element.trackRole) : element.type === "video" ? "فيديو" : elementTypeLabel(element);
        const label = isMedia ? (element.autoplay ? "▶ Playback" : "Manual") : anim.enabled ? animationLabel(anim.entrance) : "دائم";
        const wave = element.type === "audio" ? waveformHtml(element.assetId, "timeline-waveform") : "";
        const fades = isMedia && ((element.fadeInMs ?? 0) > 0 || (element.fadeOutMs ?? 0) > 0) ? `<span class="fade-badge">F</span>` : "";
        const handles = isMedia ? `<i class="trim-handle trim-start" data-trim-handle="start" data-trim-element="${element.id}" title="Trim In"></i><i class="trim-handle trim-end" data-trim-handle="end" data-trim-element="${element.id}" title="Trim Out"></i>` : "";
        return `<div class="timeline-row ${element.id === selectedElementId ? "active" : ""}" data-timeline-select="${element.id}"><div class="timeline-label"><b>${element.type === "audio" ? "♫" : element.type === "video" ? "▶" : anim.revealOrder || "—"}</b><span>${esc(element.name)}</span><small>${role}${mediaMeta ? ` · ${mediaMeta}` : ""}</small></div><div class="timeline-track"><div class="timeline-bar ${isMedia ? "media-play" : anim.enabled ? "enabled" : "disabled"} ${element.type === "audio" ? "audio-track" : ""}" data-timeline-element="${element.id}" data-timeline-mode="${isMedia ? "media" : "animation"}" style="left:${left}%;width:${width}%">${wave}<span class="timeline-bar-label">${label}</span>${fades}${handles}</div></div></div>`;
    }).join("");
    const interactionStates = legacyStates(slide);
    const activeInteraction = activeLegacyState(slide);
    const nativeOrders = Array.from(new Set(slide.elements.map(element => animationOf(element)).filter(anim => anim.enabled && anim.revealOrder > 0).map(anim => anim.revealOrder))).sort((a, b) => a - b);
    const legacyClickLane = interactionStates.length > 1 ? `<div class="timeline-row click-lane-row"><div class="timeline-label"><b>🖱</b><span>خطوات الشرح</span><small>${interactionStates.length - 1} ضغطات · العلامة الزمنية اختيارية</small></div><div class="timeline-track click-lane-track">${interactionStates.map((state, index) => { const fallback = interactionStates.length <= 1 ? 0 : (index / (interactionStates.length - 1)) * 96 + 2; const left = state.atMs != null ? Math.max(0, Math.min(100, state.atMs / Math.max(1, total) * 100)) : fallback; return `<button class="click-marker trigger-${state.trigger} ${activeInteraction?.id === state.id ? "active" : ""} ${index > 0 && state.atMs == null ? "untimed" : ""}" style="left:${left}%" data-legacy-state-id="${state.id}" data-legacy-state-slide="${slide.id}" ${index > 0 ? `data-click-timing-marker="${state.id}"` : ""} title="${esc(state.label || interactionStateLabel(state, index))}${state.atMs != null ? ` · ${(state.atMs / 1000).toFixed(1)}ث` : index ? " · بلا توقيت" : ""}"><i>${index === 0 ? "●" : legacyTriggerIcon(state.trigger)}</i><span>${esc(index === 0 ? "بداية" : state.atMs != null ? `${legacyTriggerShortLabel(state, index)} · ${(state.atMs / 1000).toFixed(1)}ث` : `${legacyTriggerShortLabel(state, index)} · ؟`)}</span></button>`; }).join("")}</div></div>` : "";
    const nativeClickLane = !legacyClickLane && nativeOrders.length ? `<div class="timeline-row click-lane-row"><div class="timeline-label"><b>🖱</b><span>خطوات الظهور</span><small>${nativeOrders.length} خطوات · متزامنة من توقيت الحركة</small></div><div class="timeline-track click-lane-track">${nativeOrders.map(order => { const members = slide.elements.filter(element => { const anim = animationOf(element); return anim.enabled && anim.revealOrder === order; }); const at = Math.min(...members.map(element => animationOf(element).delayMs)); const left = Math.max(0, Math.min(100, at / Math.max(1, total) * 100)); return `<button class="click-marker native-click-marker ${activeNativeClickOrder === order ? "active" : ""}" style="left:${left}%" data-native-click-order="${order}" data-native-click-time="${at}" title="الخطوة ${order} · ${(at / 1000).toFixed(1)}ث · ${members.length} عناصر"><i>🖱</i><span>${order} · ${(at / 1000).toFixed(1)}ث</span></button>`; }).join("")}</div></div>` : "";
    const clickLane = legacyClickLane || nativeClickLane;
    const voice = slide.voiceOver ? (() => {
        const voice = slide.voiceOver;
        const asset = assetById(voice.assetId);
        const start = voice.timelineStartMs ?? 0;
        const dur = Math.max(300, clipDurationMs(voiceOverAsTimedMedia(voice), asset));
        const left = Math.min(99, start / total * 100), width = Math.max(1.2, Math.min(100 - left, dur / total * 100));
        return `<div class="timeline-row media-row voice-row"><div class="timeline-label"><b>🎙</b><span>تعليق صوتي</span><small>${(start / 1000).toFixed(1)}s · ${voice.startAt.toFixed(1)}–${voice.endAt != null ? voice.endAt.toFixed(1) : asset?.durationMs ? `${(asset.durationMs / 1000).toFixed(1)}` : "…"}s</small></div><div class="timeline-track"><div class="timeline-bar voice" data-timeline-voice="true" style="left:${left}%;width:${width}%">${waveformHtml(voice.assetId, "timeline-waveform")}<span class="timeline-bar-label">تعليق صوتي</span>${(voice.fadeInMs || voice.fadeOutMs) ? `<span class="fade-badge">F</span>` : ""}<i class="trim-handle trim-start" data-voice-trim="start" title="Trim In"></i><i class="trim-handle trim-end" data-voice-trim="end" title="Trim Out"></i></div></div></div>`;
    })() : "";
    return `<section class="timeline-dock phase11-timeline"><header><div><span class="eyebrow">الخط الزمني</span><strong>الوسائط والحركة — قص وتدرج ومسارات متعددة</strong></div><div class="timeline-head-actions"><span id="timeline-playhead-label" title="موضع المؤشر">${(timelinePlayheadMs / 1000).toFixed(1)}s / ${seconds}s</span><button data-action="media-split">✂ تقسيم عند المؤشر</button><button data-action="auto-sequence">✦ ترتيب تلقائي</button><button data-action="preview">▶ تشغيل</button><button data-action="timeline-toggle">⌄</button></div></header><div class="timeline-scale"><div class="timeline-label-spacer"></div><div class="timeline-ruler" data-timeline-seek="ruler">${ticks.map((tick) => `<span style="left:${tick / total * 100}%">${(tick / 1000).toFixed(1)}s</span>`).join("")}<i class="timeline-playhead" style="left:${playheadPct}%"><b></b></i></div></div><div class="timeline-scroll">${clickLane}${rows || (!clickLane ? `<div class="timeline-empty">أضف عناصر أو Audio Tracks للشريحة.</div>` : "")}${voice}</div></section>`;
}
function refreshTimelinePlayheadUi() {
    const slide = currentSlide();
    if (!slide)
        return;
    const total = slideDuration(slide);
    timelinePlayheadMs = Math.max(0, Math.min(total, timelinePlayheadMs));
    const pct = Math.max(0, Math.min(100, timelinePlayheadMs / Math.max(1, total) * 100));
    const marker = document.querySelector(".timeline-playhead");
    if (marker)
        marker.style.left = `${pct}%`;
    const label = document.querySelector("#timeline-playhead-label");
    if (label)
        label.textContent = `${(timelinePlayheadMs / 1000).toFixed(1)}s / ${(total / 1000).toFixed(1)}s`;
}
function splitMediaAtPlayhead() {
    const slide = currentSlide(), element = selectedElement();
    if (element && (element.type === 'audio' || element.type === 'video')) {
        const asset = assetById(element.assetId), timelineStart = element.timelineStartMs ?? 0, endTimeline = timelineStart + clipDurationMs(element, asset);
        if (timelinePlayheadMs <= timelineStart + 50 || timelinePlayheadMs >= endTimeline - 50)
            return status('حرّك المؤشر داخل المقطع قبل التقسيم');
        const splitSource = Math.max(element.startAt, element.startAt + (timelinePlayheadMs - timelineStart) / 1000), oldEnd = element.endAt;
        const second = structuredClone(element);
        second.id = makeId(element.type);
        second.name = `${element.name} · جزء 2`;
        second.startAt = splitSource;
        second.endAt = oldEnd;
        second.timelineStartMs = timelinePlayheadMs;
        second.fadeInMs = 0;
        const commands = [element.type === 'audio' ? { type: 'audio.setEndAt', slideId: slide.id, elementId: element.id, endAt: splitSource } : { type: 'video.setEndAt', slideId: slide.id, elementId: element.id, endAt: splitSource }, { type: 'element.add', slideId: slide.id, element: second }];
        dispatch({ type: 'batch', commands });
        setSelection(second.id);
        status('تم تقسيم المقطع — الملف الأصلي لم يتغير');
        return;
    }
    const voice = slide.voiceOver;
    if (voice) {
        const asset = assetById(voice.assetId), timelineStart = voice.timelineStartMs ?? 0, endTimeline = timelineStart + clipDurationMs(voiceOverAsTimedMedia(voice), asset);
        if (timelinePlayheadMs <= timelineStart + 50 || timelinePlayheadMs >= endTimeline - 50)
            return status('حدد Audio/Video أو حرّك المؤشر داخل الـتعليق صوتي');
        const splitSource = voice.startAt + (timelinePlayheadMs - timelineStart) / 1000, oldEnd = voice.endAt;
        const second = makeAudioElement(voice.assetId);
        second.name = 'تعليق صوتي · جزء 2';
        second.trackRole = 'narration';
        second.startAt = splitSource;
        second.endAt = oldEnd;
        second.timelineStartMs = timelinePlayheadMs;
        second.volume = voice.volume;
        second.fadeInMs = 0;
        second.fadeOutMs = voice.fadeOutMs;
        second.autoplay = voice.autoplay;
        second.loop = false;
        second.controls = true;
        second.rect = { x: 980, y: 745, width: 500, height: 90, rotation: 0 };
        second.zIndex = Math.max(1, ...slide.elements.map(e => e.zIndex)) + 1;
        dispatch({ type: 'batch', commands: [{ type: 'slide.setVoiceOver', slideId: slide.id, voiceOver: { ...voice, endAt: splitSource, fadeOutMs: 0 } }, { type: 'element.add', slideId: slide.id, element: second }] });
        setSelection(second.id);
        status('تم تقسيم الـتعليق صوتي إلى مقطعين غير مدمرين');
        return;
    }
    status('حدد مقطع صوت أو فيديو أولًا');
}
function autoSequence() {
    const slide = currentSlide();
    if (!slide || !slide.elements.length)
        return status("لا توجد عناصر للترتيب");
    const ordered = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
    const gap = 700;
    const commands = ordered.map((element, index) => ({ type: "element.setAnimation", slideId: slide.id, elementId: element.id, enabled: true, entrance: element.type === "image" || element.type === "video" ? "zoomIn" : "fadeIn", delayMs: index * gap, durationMs: 550, revealOrder: index + 1 }));
    commands.push({ type: "slide.setDurationMs", slideId: slide.id, durationMs: Math.max(slide.durationMs ?? 10000, ordered.length * gap + 1200) });
    dispatch({ type: "batch", commands });
    status("تم ترتيب الظهور تلقائيًا — يمكنك تعديل أي توقيت يدويًا");
}
function builderSemanticLabel(value) {
    return { intro: "مقدمة", explanation: "شرح", causes: "أسباب", results: "نتائج", comparison: "مقارنة", sequence: "تسلسل", definition: "تعريف", question: "سؤال", summary: "خلاصة", reading: "قراءة" }[value] ?? value;
}
function builderKindLabel(value) {
    return { lessonTitle: "عنوان درس", heading: "عنوان قسم", subheading: "عنوان فرعي", paragraph: "فقرة", bullet: "نقطة", question: "سؤال", choice: "اختيار", answer: "إجابة", note: "ملاحظة", definition: "تعريف" }[value] ?? value;
}
function allBlueprintBlocks(blueprint) { return [...blueprint.orphanBlocks, ...blueprint.sections.flatMap(section => section.blocks)]; }
function lessonBuilderHtml() {
    if (!lessonBuilderOpen)
        return "";
    const steps = `<div class="builder-steps"><span class="${lessonBuilderStage === "input" ? "active" : "done"}"><b>1</b>المحتوى</span><i></i><span class="${lessonBuilderStage === "blueprint" ? "active" : lessonBuilderStage === "storyboard" ? "done" : ""}"><b>2</b>Blueprint</span><i></i><span class="${lessonBuilderStage === "storyboard" ? "active" : ""}"><b>3</b>Storyboard</span></div>`;
    let body = "";
    let footer = "";
    if (lessonBuilderStage === "input") {
        body = `<div class="builder-input-grid"><section class="builder-source"><div class="builder-section-head"><div><span class="eyebrow">SCIENTIFIC CONTENT</span><h3>أدخل المحتوى أو ارفعه من الجهاز</h3></div><div class="builder-source-meta"><span>${esc(lessonSourceName)} · ${lessonBuilderText.length.toLocaleString("ar-EG")} حرف</span><button class="tool-btn" data-action="lesson-source-file">اختيار ملف</button></div></div><textarea id="lesson-content-input" placeholder="مثال:\nالدرس الثالث: ...\n\nأولًا: الأسباب\n- السبب الأول\n- السبب الثاني\n\nثانيًا: النتائج\n1. النتيجة الأولى\n\nسؤال: لماذا...؟\nأ. ...\nب. ...\nالإجابة: ...">${esc(lessonBuilderText)}</textarea><div class="builder-source-tip">يدعم TXT/MD وDOCX مباشرة. PDF يستخدم استخراجًا محليًا مبسطًا، ويطلب منك مراجعة الـBlueprint إذا كانت الخطوط معقدة.${lessonSourceWarnings.length ? `<br><b>${esc(lessonSourceWarnings.join(" · "))}</b>` : ""}</div></section><aside class="builder-options"><div class="builder-section-head"><div><span class="eyebrow">PLANNING</span><h3>طريقة البناء</h3></div></div><label>كثافة الشرائح<select data-builder-option="density"><option value="compact" ${lessonBuilderOptions.density === "compact" ? "selected" : ""}>موجز — شرائح أقل</option><option value="balanced" ${lessonBuilderOptions.density === "balanced" ? "selected" : ""}>متوازن — مقترح</option><option value="detailed" ${lessonBuilderOptions.density === "detailed" ? "selected" : ""}>تفصيلي — شرائح أكثر</option></select></label><label>أسلوب العرض<select data-builder-option="style"><option value="auto" ${lessonBuilderOptions.style === "auto" ? "selected" : ""}>تلقائي</option><option value="history" ${lessonBuilderOptions.style === "history" ? "selected" : ""}>شرح تاريخي / بصري</option><option value="questions" ${lessonBuilderOptions.style === "questions" ? "selected" : ""}>أسئلة وتدريب</option><option value="reading" ${lessonBuilderOptions.style === "reading" ? "selected" : ""}>قراءة واستيعاب</option><option value="visual" ${lessonBuilderOptions.style === "visual" ? "selected" : ""}>عرض بصري</option></select></label><label>الحفاظ على المصدر<select data-builder-option="sourcePolicy"><option value="exact" ${lessonBuilderOptions.sourcePolicy === "exact" ? "selected" : ""}>التزم بالنص كما هو</option><option value="normalize" ${lessonBuilderOptions.sourcePolicy === "normalize" ? "selected" : ""}>تنظيف المسافات والترقيم فقط</option></select></label><label>التنوع البصري<select data-builder-option="visualDiversity"><option value="low" ${lessonBuilderOptions.visualDiversity === "low" ? "selected" : ""}>هادئ ومتناسق</option><option value="balanced" ${lessonBuilderOptions.visualDiversity === "balanced" ? "selected" : ""}>متوازن — مقترح</option><option value="high" ${lessonBuilderOptions.visualDiversity === "high" ? "selected" : ""}>متنوع وواضح</option></select></label><label>طريقة الكليكات<select data-builder-option="interactionPreference"><option value="mostly-static" ${lessonBuilderOptions.interactionPreference === "mostly-static" ? "selected" : ""}>قليل الكليكات</option><option value="guided-clicks" ${lessonBuilderOptions.interactionPreference === "guided-clicks" ? "selected" : ""}>وحدات شرح — مقترح</option><option value="progressive" ${lessonBuilderOptions.interactionPreference === "progressive" ? "selected" : ""}>كل نقطة تدريجيًا</option></select></label><label>دور الوسائط<select data-builder-option="mediaPreference"><option value="text-first" ${lessonBuilderOptions.mediaPreference === "text-first" ? "selected" : ""}>النص أولًا</option><option value="balanced" ${lessonBuilderOptions.mediaPreference === "balanced" ? "selected" : ""}>متوازن — مقترح</option><option value="visual-first" ${lessonBuilderOptions.mediaPreference === "visual-first" ? "selected" : ""}>بصري أكثر</option></select></label><label class="builder-director-brief">توجيهات للمخرج<textarea id="lesson-director-brief" placeholder="مثال: كل نقطة تظهر بضغطة، تنوع بصري كبير، الصور مهمة، والشرح يكون تفصيلي.">${esc(lessonDirectorBrief)}</textarea></label><div class="builder-ai-note"><b>Lesson Director V2 · محلي</b><p>يفكر في الدرس كله، يوازن تكرار الأشكال، ويضيف Coverage + Visual Recipe + Reveal Strategy + Media Intent قبل البناء.</p></div></aside></div>`;
        footer = `<span>لن يتم إنشاء أي شريحة قبل مراجعة التحليل.</span><button class="tool-btn primary builder-main-action" data-action="lesson-analyze">تحليل المحتوى ←</button>`;
    }
    else if (lessonBuilderStage === "blueprint" && lessonBlueprint) {
        const b = lessonBlueprint;
        const warnings = b.warnings.map(w => `<li>${esc(w)}</li>`).join("") || `<li class="ok">لم يتم رصد مشكلة بنيوية واضحة.</li>`;
        body = `<div class="blueprint-layout"><section class="blueprint-main"><div class="builder-summary-strip"><div><b>${b.confidence}%</b><span>ثقة التحليل</span></div><div><b>${b.sections.length}</b><span>أقسام</span></div><div><b>${b.stats.bullets}</b><span>نقاط</span></div><div><b>${b.stats.questions}</b><span>أسئلة</span></div></div><label class="blueprint-title-label">عنوان الدرس<input id="blueprint-title-input" value="${esc(b.title)}"/></label><div class="blueprint-tree">${b.orphanBlocks.length ? `<div class="blueprint-section"><header><b>مقدمة غير مصنفة</b><span>${b.orphanBlocks.length}</span></header>${b.orphanBlocks.map(block => builderBlockHtml(block)).join("")}</div>` : ""}${b.sections.map((section, si) => `<div class="blueprint-section" data-builder-section="${si}"><header><div><input data-builder-section-title="${si}" value="${esc(section.title)}"/><select data-builder-section-semantic="${si}">${["intro", "explanation", "causes", "results", "comparison", "sequence", "definition", "question", "summary", "reading"].map(v => `<option value="${v}" ${section.semantic === v ? "selected" : ""}>${builderSemanticLabel(v)}</option>`).join("")}</select></div><span>${section.blocks.length}</span></header>${section.blocks.map(block => builderBlockHtml(block)).join("") || `<div class="builder-empty">القسم بلا محتوى بعد العنوان.</div>`}</div>`).join("")}</div></section><aside class="blueprint-side"><div><span class="eyebrow">ANALYSIS NOTES</span><h3>ملاحظات قبل التخطيط</h3><ul>${warnings}</ul></div><div class="builder-legend"><b>تقدر تصحح الفهم هنا</b><p>غيّر نوع أي سطر، عدّل النص، أو ثبّته بـ 🔒 لو ممنوع يضيع عند إعادة التخطيط.</p></div></aside></div>`;
        footer = `<button class="tool-btn ghost" data-action="lesson-back-input">← تعديل المصدر</button><span class="builder-spacer"></span><button class="tool-btn primary builder-main-action" data-action="lesson-plan">إنشاء Storyboard ←</button>`;
    }
    else if (lessonBuilderStage === "storyboard" && lessonStoryboard) {
        const sb = lessonStoryboard;
        body = `<div class="storyboard-layout"><section class="storyboard-main"><div class="builder-summary-strip"><div><b>${sb.stats.slides}</b><span>شريحة</span></div><div><b>≈ ${sb.stats.estimatedMinutes}</b><span>دقيقة شرح</span></div><div><b>${sb.stats.averageItems}</b><span>عناصر/شريحة</span></div><div><b>${sb.warnings.length}</b><span>ملاحظات</span></div></div><div class="storyboard-grid">${sb.cards.map((card, index) => storyboardCardHtml(card, index)).join("")}</div></section><aside class="storyboard-side"><span class="eyebrow">LESSON DIRECTOR V2</span><h3>دي خريطة الدرس قبل التنفيذ</h3><div class="coverage-gauge"><b>${sb.director.coverage.coveragePercent}%</b><span>تغطية المصدر</span></div><div class="coverage-stats"><span><b>${sb.director.coverage.covered}</b> مغطى</span><span class="${sb.director.coverage.uncovered ? "warn" : ""}"><b>${sb.director.coverage.uncovered}</b> غير مستخدم</span><span class="${sb.director.coverage.duplicated ? "warn" : ""}"><b>${sb.director.coverage.duplicated}</b> مكرر</span></div><details class="coverage-ledger"><summary>دفتر تغطية المصدر (${sb.director.coverage.entries.length})</summary><div>${sb.director.coverage.entries.map(entry => `<p class="${entry.status}"><b>${entry.status === "covered" ? "✓" : entry.status === "duplicate" ? "↻" : "!"}</b><span>${esc(entry.sourceText.slice(0, 100))}${entry.sourceText.length > 100 ? "…" : ""}</span><small>${entry.storyboardCardIds.length} مشهد${entry.mustKeep ? " · 🔒" : ""}</small></p>`).join("")}</div></details>${sb.director.briefUnderstood.length ? `<div class="director-understood"><b>ما فهمته من توجيهاتك</b>${sb.director.briefUnderstood.map(item => `<span>✓ ${esc(item)}</span>`).join("")}</div>` : ""}<p>كل بطاقة لها Recipe وتفاعل وMedia Intent. تغيير الشكل هنا لا يغير النص العلمي.</p><div class="storyboard-warning-list">${sb.warnings.slice(0, 8).map(w => `<div>⚠ ${esc(w)}</div>`).join("") || `<div class="ok">✓ الخطة جاهزة للبناء.</div>`}</div><button class="tool-btn ghost" data-action="lesson-replan">↻ إعادة التخطيط بالإعدادات الحالية</button></aside></div>`;
        footer = `<button class="tool-btn ghost" data-action="lesson-back-blueprint">← Blueprint</button><span class="builder-spacer"></span><button class="tool-btn" data-action="lesson-build-append" ${sb.director.coverage.mustKeepUncovered ? "disabled" : ""}>إضافة للمشروع الحالي</button><button class="tool-btn primary builder-main-action" data-action="lesson-build-new" ${sb.director.coverage.mustKeepUncovered ? "disabled" : ""}>إنشاء مشروع جديد</button>`;
    }
    return `<div class="lesson-builder-backdrop" id="lesson-builder-backdrop"><section class="lesson-builder-modal" role="dialog" aria-modal="true"><header><div><span class="eyebrow">LESSON DIRECTOR V2</span><h2>صانع سيناريو الدرس</h2><p>مصدر علمي → Blueprint → Coverage → Visual Recipes → درس قابل للتعديل.</p></div>${steps}<button class="hub-close" data-action="lesson-builder-close">×</button></header><div class="lesson-builder-body">${body}</div><footer>${footer}</footer></section></div>`;
}
function builderBlockHtml(block) {
    return `<div class="builder-block ${block.mustKeep ? "must-keep" : ""}" data-builder-block="${block.id}"><select data-builder-block-kind="${block.id}">${["subheading", "paragraph", "bullet", "question", "choice", "answer", "note", "definition"].map(v => `<option value="${v}" ${block.kind === v ? "selected" : ""}>${builderKindLabel(v)}</option>`).join("")}</select><input data-builder-block-text="${block.id}" value="${esc(block.text)}"/><label title="ثبّت المحتوى"><input type="checkbox" data-builder-must-keep="${block.id}" ${block.mustKeep ? "checked" : ""}/>🔒</label><small>L${block.lineStart}</small></div>`;
}
function storyboardCardHtml(card, index) {
    const preview = card.body || card.items?.slice(0, 3).join(" • ") || card.choices?.slice(0, 3).join(" / ") || card.leftItems?.slice(0, 2).join(" • ") || "";
    const types = ["cover", "explanation", "bullets", "cards", "branches", "sequence", "summary", "question", "reading", "note", "comparison"];
    const labels = { cover: "غلاف", explanation: "شرح", bullets: "نقاط", cards: "بطاقات", branches: "تفريعات", sequence: "تسلسل", summary: "خلاصة", question: "سؤال", reading: "قراءة", note: "ملاحظة", comparison: "مقارنة" };
    const recipes = ["cover-focus", "explanation-focus", "points-stack", "points-media-split", "cards-grid", "branch-map", "cause-flow", "comparison-dual", "sequence-steps", "reading-focus", "question-reveal", "summary-checklist"];
    const d = card.director;
    return `<article class="storyboard-card ${card.mustKeep ? "locked-content" : ""}" data-story-index="${index}" draggable="true"><header><span>${String(index + 1).padStart(2, "0")}</span><select data-story-type="${index}">${types.map(t => `<option value="${t}" ${card.type === t ? "selected" : ""}>${labels[t]}</option>`).join("")}</select><div><button data-story-action="up" title="لأعلى">↑</button><button data-story-action="down" title="لأسفل">↓</button><button data-story-action="delete" title="حذف">×</button></div></header><b>${esc(card.title)}</b><p>${esc(preview.slice(0, 190))}${preview.length > 190 ? "…" : ""}</p>${d ? `<label class="story-recipe-label"><span>شكل المشهد</span><select data-story-recipe="${index}">${recipes.map(r => `<option value="${r}" ${d.recipeId === r ? "selected" : ""}>${esc(recipeLabel(r))}</option>`).join("")}</select></label><div class="story-director-mini"><span>◎ ${esc(d.primaryFocus)}</span><span>🖱 ${esc(d.revealStrategy)}</span><span>◫ ${esc(d.mediaIntent.kind)}</span></div>` : ""}<footer><span>${builderSemanticLabel(card.semantic)}</span><span>${card.sourceBlockIds.length} مصادر</span>${card.mustKeep ? `<strong>🔒 Must Keep</strong>` : ""}</footer>${d?.qualityWarnings.length ? `<div class="story-card-warning">⚠ ${esc(d.qualityWarnings.join(" · "))}</div>` : card.warning ? `<div class="story-card-warning">⚠ ${esc(card.warning)}</div>` : ""}</article>`;
}
async function requireContentBuilder() { if (isDesktopRuntime())
    await requireSecurityCapability("content_builder"); }
async function analyzeBuilderContent() {
    if (!lessonBuilderText.trim())
        return status("الصق المحتوى العلمي أولًا");
    try {
        await requireContentBuilder();
        lessonBlueprint = analyzeLessonContent(lessonBuilderText, lessonBuilderOptions.sourcePolicy);
        lessonStoryboard = null;
        lessonBuilderStage = "blueprint";
        render();
    }
    catch (error) {
        status(error instanceof Error ? error.message : String(error));
    }
}
async function planBuilderContent() {
    if (!lessonBlueprint)
        return;
    try {
        await requireContentBuilder();
        lessonBlueprint.title = lessonBlueprint.title.trim() || "درس جديد";
        lessonStoryboard = directLessonStoryboard(lessonBlueprint, lessonBuilderOptions, lessonDirectorBrief);
        lessonBuilderStage = "storyboard";
        render();
    }
    catch (error) {
        status(error instanceof Error ? error.message : String(error));
    }
}
async function buildBuilderLesson(asNewProject) {
    if (!lessonBlueprint || !lessonStoryboard)
        return;
    try {
        await requireContentBuilder();
        const coverage = recomputeCoverage(lessonBlueprint, lessonStoryboard);
        lessonStoryboard.director.coverage = coverage;
        if (coverage.mustKeepUncovered)
            return status("فيه محتوى Must Keep غير مغطى — راجع الـStoryboard قبل البناء");
        if (asNewProject) {
            const project = makeProject(lessonBlueprint.title);
            project.slides = [];
            project.sections = [];
            replaceProjectState(project);
            activeSlideId = "";
            clearSelection();
        }
        const currentIndex = currentProject().slides.findIndex(slide => slide.id === activeSlideId);
        const insertIndex = asNewProject || currentIndex < 0 ? currentProject().slides.length : currentIndex + 1;
        const built = buildLessonCommands(lessonBlueprint, lessonStoryboard, insertIndex);
        dispatch(built.command);
        activeSlideId = built.slideIds[0] ?? currentProject().slides[0]?.id ?? "";
        clearSelection();
        lessonBuilderOpen = false;
        projectHubOpen = false;
        lessonBuilderStage = "input";
        status(`تم إنشاء ${built.slideIds.length} شريحة عبر Lesson Director — Undo متاح`);
    }
    catch (error) {
        status(error instanceof Error ? error.message : String(error));
    }
}
function healthSeverityLabel(severity) {
    return severity === "error" ? "خطأ" : severity === "warning" ? "تحذير" : "معلومة";
}
function identityCenterHtml() {
    if (!identityCenterOpen)
        return "";
    const project = currentProject(), slide = currentSlide();
    const resolved = slide ? resolveMasterForSlide(project, slide) : undefined;
    const tabs = `<nav class="identity-tabs"><button data-identity-tab="theme" class="${identityTab === "theme" ? "active" : ""}">◈ الهوية</button><button data-identity-tab="masters" class="${identityTab === "masters" ? "active" : ""}">▣ Masters</button><button data-identity-tab="components" class="${identityTab === "components" ? "active" : ""}">◇ Components</button></nav>`;
    let body = "";
    if (identityTab === "theme") {
        const t = project.theme;
        body = `<div class="identity-theme-grid"><section><div class="identity-section-head"><div><span class="eyebrow">THEME PRESETS</span><h3>هوية جاهزة بنقرة واحدة</h3></div><span>${esc(t.name)}</span></div><div class="theme-preset-grid">${themePresets.map(preset => `<button class="theme-preset-card ${preset.theme.id === t.id ? "active" : ""}" data-theme-preset="${preset.id}"><div class="theme-swatches">${Object.values(preset.theme.colors).slice(0, 5).map(color => `<i style="background:${color}"></i>`).join("")}</div><b>${esc(preset.name)}</b><small>${esc(preset.description)}</small><strong>تطبيق على المشروع</strong></button>`).join("")}</div></section><aside class="theme-custom"><div class="identity-section-head"><div><span class="eyebrow">BRAND TOKENS</span><h3>تخصيص الهوية</h3></div></div><div class="theme-color-grid">${Object.entries(t.colors).map(([key, value]) => `<label><span>${{ background: "الخلفية", text: "النص", primary: "Primary", secondary: "Secondary", accent: "Accent", card: "Cards" }[key] ?? key}</span><div><input type="color" data-theme-color="${key}" value="${esc(value)}"><code>${esc(value)}</code></div></label>`).join("")}</div><label class="theme-font-field">خط العناوين<input data-theme-font="headingFont" value="${esc(t.typography.headingFont)}"></label><label class="theme-font-field">خط المحتوى<input data-theme-font="bodyFont" value="${esc(t.typography.bodyFont)}"></label><button class="tool-btn primary identity-wide" data-action="theme-restyle">تطبيق الهوية على العناصر الحالية</button><p class="identity-tip">تغيير Tokens يحفظ الهوية المركزية. زر التطبيق يعيد تنسيق العناصر الحالية بشكل مقصود وقابل للـUndo.</p></aside></div>`;
    }
    else if (identityTab === "masters") {
        const masters = project.masters.map(master => { const usage = masterUsage(project, master.id).length; const isDefault = project.defaultMasterId === master.id; const active = resolved?.id === master.id; return `<article class="master-card ${active ? "active" : ""}"><div class="master-preview" style="background:${master.background?.type === "color" ? master.background.value : project.theme.colors.background}">${master.elements.slice(0, 6).map(e => elementHtml(e, false, false)).join("")}</div><div><b>${esc(master.name)}</b><small>${usage} شريحة ${isDefault ? "· Default" : ""}</small></div><footer><button data-master-apply="${master.id}">تطبيق على الحالية</button><button data-master-default="${master.id}">${isDefault ? "✓ الافتراضي" : "اجعله الافتراضي"}</button><button class="danger-text" data-master-delete="${master.id}">حذف</button></footer></article>`; }).join("");
        body = `<div class="masters-layout"><section><div class="identity-section-head"><div><span class="eyebrow">MASTER SLIDES</span><h3>عناصر وهوية مشتركة</h3></div><span>${project.masters.length} Masters</span></div><div class="master-actions"><button class="tool-btn primary" data-action="master-create">＋ حفظ التحديد + الخلفية كـMaster</button><button class="tool-btn" data-action="master-create-bg">＋ Master من الخلفية فقط</button></div><div class="master-grid">${masters || `<div class="identity-empty">لسه مفيش Master. اعمل Footer/Logo أو اختر خلفية واحفظها مرة واحدة.</div>`}</div></section><aside class="master-current"><span class="eyebrow">CURRENT SLIDE</span><h3>${esc(slide?.name ?? "")}</h3><div class="current-master-box"><b>${resolved ? esc(resolved.name) : "بدون Master"}</b><small>${slide?.masterId ? "تعيين مباشر" : resolved ? "موروث من Section/Default" : "لا يوجد تعيين"}</small></div><label class="toggle-line"><input type="checkbox" id="master-bg-toggle" ${slide?.inheritMasterBackground ? "checked" : ""}> استخدام خلفية الـMaster</label><button class="tool-btn identity-wide" data-action="master-clear-slide">إلغاء Master المباشر للشريحة</button><button class="tool-btn identity-wide ghost" data-action="master-clear-default">إلغاء الـDefault Master</button><p class="identity-tip">الأولوية: Master الشريحة ← Master القسم ← Default Master. عناصر الـMaster تظهر مقفولة خلف محتوى الشريحة.</p></aside></div>`;
    }
    else {
        const cards = project.components.map(component => `<article class="component-card"><div class="component-icon">◇</div><div><b>${esc(component.name)}</b><small>${esc(component.category)} · ${component.elements.length} عناصر · ${component.assets.length} Assets</small><p>${Math.round(component.bounds.width)}×${Math.round(component.bounds.height)}</p></div><footer><button data-component-insert="${component.id}">＋ إدراج</button><button data-component-export="${component.id}">تصدير</button><button class="danger-text" data-component-delete="${component.id}">حذف</button></footer></article>`).join("");
        body = `<div class="components-layout"><header class="component-actions"><div><span class="eyebrow">REUSABLE LIBRARY</span><h3>احفظ أي مجموعة مرة واستخدمها في أي مشروع</h3><p>المكوّن يحتفظ بترتيب العناصر والـAssets المرتبطة به.</p></div><div><button class="tool-btn primary" data-action="component-save-selection" ${selectedElementIds.size ? "" : "disabled"}>＋ حفظ التحديد (${selectedElementIds.size})</button><button class="tool-btn" data-action="component-import">استيراد Component</button></div></header><div class="component-grid">${cards || `<div class="identity-empty">حدد عنصرًا أو مجموعة عناصر في الشريحة ثم اختر «حفظ التحديد».</div>`}</div></div>`;
    }
    return `<div class="identity-backdrop" id="identity-backdrop"><section class="identity-modal" role="dialog" aria-modal="true"><header><div><span class="eyebrow">DESIGN SYSTEM</span><h2>Masters, Themes & Components</h2><p>هوية مركزية ومكوّنات قابلة لإعادة الاستخدام بدون فقد حرية التصميم.</p></div><button class="hub-close" data-action="identity-close">×</button></header>${tabs}<div class="identity-body">${body}</div></section></div>`;
}
function copilotScopeLabel(scope) { return scope === "selection" ? "العنصر المحدد" : scope === "state" ? "الحالة الحالية" : scope === "slide" ? "الشريحة الحالية" : scope === "section" ? "القسم الحالي" : "المشروع"; }
function copilotQuickPrompts() {
    return [
        "اشرح لي الشريحة الحالية",
        "العنوان حجم 48 في المنتصف ولونه أبيض ويظهر من البداية",
        "الصورة يمين وكبّرها وتظهر بعد الضغطة الثانية",
        "خلّي الحالة الحالية مع السابق",
        "كبّر العنوان ورتّب الشريحة",
        "طبّق ثيم تاريخي على المشروع",
    ];
}
function copilotLockLabel(key) { return { content: "المحتوى", design: "التصميم", media: "الوسائط", interactions: "الكليكات", timing: "التوقيت" }[key]; }
function copilotCenterHtml() {
    if (!copilotOpen)
        return "";
    const manifest = copilotManifest();
    const result = copilotResult, review = copilotReview;
    const confidence = Math.round((result?.confidence ?? 0) * 100);
    const understood = result?.understood.length ? result.understood.map(item => `<li><b>✓</b><span>${esc(item)}</span></li>`).join("") : `<li class="muted"><b>·</b><span>لسه مفيش خطة. اكتب طلبك واضغط «جهّز الخطة».</span></li>`;
    const unsupported = result?.unsupported.length ? `<div class="copilot-unsupported"><strong>غير منفذ</strong>${result.unsupported.map(item => `<p>• ${esc(item)}</p>`).join("")}</div>` : "";
    const notes = result?.notes.length ? `<div class="copilot-notes">${result.notes.map(item => `<span>${esc(item)}</span>`).join("")}</div>` : "";
    const reviewBox = review ? `<div class="copilot-review ${review.valid ? "valid" : "invalid"}"><header><div><span class="eyebrow">COMMAND REVIEW</span><b>${review.valid ? "جاهزة للمراجعة النهائية" : "الخطة تحتاج تعديل"}</b></div><span class="api-risk ${review.risk}">${commandApiRiskLabel(review.risk)}</span></header><div class="copilot-stats"><span><b>${review.summary.commands}</b> أوامر</span><span><b>${review.summary.affectedSlides}</b> شرائح</span><span><b>${review.summary.affectedElements}</b> عناصر</span><span class="${review.summary.destructive ? "danger" : ""}"><b>${review.summary.destructive}</b> حذف</span></div>${review.issues.length ? `<div class="copilot-review-issues">${review.issues.map(issue => `<p class="${issue.severity}">${issue.severity === "error" ? "×" : issue.severity === "warning" ? "!" : "i"} ${esc(issue.message)}</p>`).join("")}</div>` : `<p class="copilot-review-ok">✓ Dry-run سليم. لن يحدث أي تغيير قبل الضغط على Apply.</p>`}</div>` : "";
    const history = copilotHistory.length ? copilotHistory.slice(-4).reverse().map(item => `<button class="copilot-history-item" data-copilot-history="${esc(item.text)}"><span>${item.applied ? "✓" : "○"}</span><b>${esc(item.text)}</b></button>`).join("") : `<div class="copilot-history-empty">لا توجد طلبات سابقة في الجلسة.</div>`;
    return `<div class="copilot-backdrop" id="copilot-backdrop"><section class="copilot-modal" role="dialog" aria-modal="true"><header><div><span class="eyebrow">AI SCENE ASSISTANT · REVIEW FIRST</span><h2>وصفك يتحول لخطة تعديل على المشهد</h2><p>Natural language → Command Plan → Dry-run → Review → Apply → Undo</p></div><button class="hub-close" data-action="copilot-close">×</button></header><div class="copilot-provider-strip"><div><small>Provider</small><b>Scene Assistant v2</b></div><div><small>Status</small><b class="online">● Offline & Ready</b></div><div><small>Protocol</small><b>${manifest.protocol} v${manifest.protocolVersion}</b></div><div><small>Project Revision</small><code>${esc(projectRevision(currentProject()))}</code></div><div><small>Auto Apply</small><b>OFF</b></div></div><div class="copilot-body"><section class="copilot-compose"><div class="copilot-scope"><span>النطاق</span>${["selection", "state", "slide", "section", "project"].map(scope => { const disabled = scope === "selection" && !selectedElementIds.size && !legacyNodeSelection || scope === "state" && !legacyStates(currentSlide()).length; const count = scope === "selection" ? (legacyNodeSelection ? 1 : selectedElementIds.size) : 0; return `<button data-copilot-scope="${scope}" class="${copilotScope === scope ? "active" : ""}" ${disabled ? "disabled" : ""}>${copilotScopeLabel(scope)}${scope === "selection" ? ` (${count})` : ""}</button>`; }).join("")}</div><div class="copilot-locks"><span>ثبّت اللي مش عايز المساعد يلمسه</span><div>${Object.keys(copilotLocks).map(key => `<button data-copilot-lock="${key}" class="${copilotLocks[key] ? "active" : ""}">${copilotLocks[key] ? "🔒" : "○"} ${copilotLockLabel(key)}</button>`).join("")}</div></div><textarea id="copilot-text" placeholder="مثال:
العنوان: أسباب الحملة، حجم 48، في المنتصف، أبيض، يظهر من البداية
الصورة يمين وتظهر بعد الضغطة الثانية
الحالة الحالية مع السابق" spellcheck="true">${esc(copilotText)}</textarea><div class="copilot-quick"><span>اقتراحات سريعة</span><div>${copilotQuickPrompts().map(prompt => `<button data-copilot-prompt="${esc(prompt)}">${esc(prompt)}</button>`).join("")}</div></div><div class="copilot-compose-actions"><button class="tool-btn ghost" data-action="copilot-clear">مسح</button><button class="tool-btn primary copilot-plan-btn" data-action="copilot-plan" ${copilotBusy || !copilotText.trim() ? "disabled" : ""}>${copilotBusy ? "جاري التحليل…" : "✦ جهّز الخطة"}</button></div><aside class="copilot-history"><header><span>طلبات الجلسة</span><small>محلية فقط</small></header>${history}</aside></section><section class="copilot-insight"><div class="copilot-understood-head"><div><span class="eyebrow">WHAT I UNDERSTOOD</span><h3>${result ? `فهمت ${result.understood.length} إجراء${result.unsupported.length ? ` · ${result.unsupported.length} غير مدعوم` : ""}` : "هنا هتشوف فهم الطلب قبل التنفيذ"}</h3></div>${result ? `<div class="copilot-confidence"><b>${confidence}%</b><span>Confidence</span></div>` : ""}</div><ul class="copilot-understood">${understood}</ul>${unsupported}${notes}${reviewBox}</section></div><footer><div><b>مفيش تنفيذ تلقائي</b><span>المساعد لا يعدّل الـDOM مباشرة؛ كل تغيير يمر عبر Command Validation وDry-run وStale Plan Protection.</span></div><div class="copilot-footer-actions"><button class="tool-btn" data-action="copilot-to-api" ${result?.plan ? "" : "disabled"}>فتح JSON في API</button><button class="tool-btn ${review?.valid ? "primary" : ""}" data-action="copilot-apply" ${review?.valid ? "" : "disabled"}>تطبيق كـUndo واحد</button></div></footer></section></div>`;
}
async function runCopilotPlan() {
    if (!copilotText.trim() || copilotBusy)
        return;
    copilotBusy = true;
    render();
    try {
        if (isDesktopRuntime())
            await requireSecurityCapability("ai");
        const result = await localCopilotProvider.plan(currentProject(), { text: copilotText, scope: copilotScope, activeSlideId, activeStateId: activeLegacyStateId(currentSlide()), selectedElementIds: [...selectedElementIds], legacyNodeId: legacyNodeSelection?.nodeId, locks: copilotLocks });
        copilotResult = result;
        copilotReview = result.plan ? reviewCommandPlan(currentProject(), result.plan, { includeProjectedProject: false }) : null;
        copilotHistory.push({ text: copilotText, understood: result.understood, applied: false });
        if (copilotHistory.length > 20)
            copilotHistory = copilotHistory.slice(-20);
    }
    catch (error) {
        copilotResult = { providerId: "local-scene-v2", providerName: "Scene Assistant", providerKind: "local", confidence: 0, understood: [], unsupported: [error instanceof Error ? error.message : String(error)], notes: [] };
        copilotReview = null;
    }
    finally {
        copilotBusy = false;
        render();
    }
}
async function applyCopilotPlan() {
    const plan = copilotResult?.plan;
    if (!plan)
        return;
    try {
        if (isDesktopRuntime())
            await requireSecurityCapability("ai");
        const review = reviewCommandPlan(currentProject(), plan, { includeProjectedProject: false });
        copilotReview = review;
        if (!review.valid) {
            render();
            status(review.stale ? "الخطة أصبحت قديمة — جهّزها من جديد" : "الخطة غير صالحة للتطبيق");
            return;
        }
        dispatch({ type: "batch", commands: plan.commands });
        const last = copilotHistory.at(-1);
        if (last && last.text === copilotText)
            last.applied = true;
        copilotResult = null;
        copilotReview = null;
        copilotText = "";
        copilotOpen = false;
        status(`المساعد طبّق ${plan.commands.length} أمر — Ctrl+Z يرجعهم كلهم`);
    }
    catch (error) {
        status(error instanceof Error ? error.message : String(error));
    }
}
function openCopilotPlanInApi() {
    const plan = copilotResult?.plan;
    if (!plan)
        return;
    commandPlanText = serializeCommandPlan(plan);
    reviewedCommandPlan = plan;
    commandPlanReview = reviewCommandPlan(currentProject(), plan, { includeProjectedProject: false });
    copilotOpen = false;
    commandApiOpen = true;
    render();
}
function commandApiIssueIcon(severity) { return severity === "error" ? "×" : severity === "warning" ? "!" : "i"; }
function commandApiRiskLabel(risk) { return { low: "منخفض", medium: "متوسط", high: "مرتفع" }[risk]; }
function commandApiCenterHtml() {
    if (!commandApiOpen)
        return "";
    const manifest = commandApiManifest();
    const review = commandPlanReview;
    const issues = review?.issues.map(issue => `<div class="api-issue ${issue.severity}"><b>${commandApiIssueIcon(issue.severity)}</b><div><strong>${esc(issue.code)}</strong><span>${esc(issue.message)}</span>${issue.commandIndex != null ? `<small>Command #${issue.commandIndex + 1}${issue.commandType ? ` · ${esc(issue.commandType)}` : ""}</small>` : ""}</div></div>`).join("") ?? "";
    const reviewPanel = review ? `<section class="api-review ${review.valid ? "valid" : "invalid"}"><div class="api-review-head"><div><span class="eyebrow">PLAN REVIEW</span><h3>${review.valid ? "الخطة صالحة للتطبيق" : "الخطة تحتاج تصحيح"}</h3></div><span class="api-risk ${review.risk}">Risk: ${commandApiRiskLabel(review.risk)}</span></div><div class="api-review-stats"><div><b>${review.summary.commands}</b><span>أمر</span></div><div><b>${review.summary.affectedSlides}</b><span>شريحة</span></div><div><b>${review.summary.affectedElements}</b><span>عنصر</span></div><div class="${review.summary.destructive ? "danger" : ""}"><b>${review.summary.destructive}</b><span>حذف/إزالة</span></div></div><div class="api-diff"><span>قبل: ${review.summary.before.slides} Slides · ${review.summary.before.elements} Elements · ${review.summary.before.assets} Assets</span>${review.summary.after ? `<span>بعد: ${review.summary.after.slides} Slides · ${review.summary.after.elements} Elements · ${review.summary.after.assets} Assets</span>` : ""}</div><div class="api-issues">${issues || `<div class="api-perfect">✓ لا توجد مشاكل في الخطة.</div>`}</div></section>` : `<section class="api-empty-review"><span>⌁</span><b>راجع الخطة قبل التطبيق</b><p>البرنامج سيجري Dry-run على نسخة من المشروع ويتحقق من IDs، نوع العنصر، المخاطر، وسلامة المشروع المتوقعة.</p></section>`;
    return `<div class="api-backdrop" id="command-api-backdrop"><section class="api-modal" role="dialog" aria-modal="true"><header><div><span class="eyebrow">COMMAND API · AI FOUNDATION</span><h2>Command Review Center</h2><p>لغة أوامر موحدة بين الواجهة والـAI والـAPI — بدون تنفيذ مباشر قبل المراجعة.</p></div><button class="hub-close" data-action="command-api-close">×</button></header><div class="api-contract-strip"><div><small>Protocol</small><b>${manifest.protocol} v${manifest.protocolVersion}</b></div><div><small>Project Schema</small><b>v${currentProject().schemaVersion}</b></div><div><small>Commands</small><b>${manifest.supportedCommands.length}</b></div><div><small>Revision</small><code>${esc(projectRevision(currentProject()))}</code></div><div class="safe"><small>Execution</small><b>Review → Apply → Undo</b></div></div><div class="api-body"><section class="api-plan-editor"><div class="api-section-head"><div><span class="eyebrow">COMMAND PLAN JSON</span><h3>الخطة المقترحة</h3></div><span>${reviewedCommandPlan ? esc(reviewedCommandPlan.source.toUpperCase()) : "NO PLAN"}</span></div><textarea id="command-plan-text" spellcheck="false" placeholder="الصق ecs-command-plan v1 هنا...">${esc(commandPlanText)}</textarea><div class="api-plan-actions"><button class="tool-btn" data-action="command-api-sample">تحميل مثال آمن</button><button class="tool-btn" data-action="command-api-context">نسخ سياق AI</button><button class="tool-btn" data-action="command-api-manifest">تصدير Manifest</button><button class="tool-btn primary" data-action="command-api-review">مراجعة الخطة</button></div><div class="api-note"><b>Phase 14: الـCopilot يولّد خطط هنا، وCommand API يظل بوابة المراجعة المتقدمة.</b><span>يمكنك لصق Plan يدوي أو فتح خطة Copilot هنا لفحص JSON والـvalidation بالتفصيل.</span></div></section>${reviewPanel}</div><footer><div><b>Stale Plan Protection</b><span>لو تغيّر المشروع بعد تجهيز الخطة، Apply يتوقف تلقائيًا حتى تعيد المراجعة.</span></div><button class="tool-btn ${review?.valid ? "primary" : ""}" data-action="command-api-apply" ${review?.valid ? "" : "disabled"}>تطبيق الخطة كـUndo واحد</button></footer></section></div>`;
}
async function copyCommandApiContext() {
    const snapshot = buildAiContextSnapshot(currentProject(), activeSlideId, [...selectedElementIds]);
    const text = JSON.stringify(snapshot, null, 2);
    try {
        await navigator.clipboard.writeText(text);
        status("تم نسخ سياق AI الحالي");
    }
    catch {
        const blob = new Blob([text], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "ecs-ai-context.json";
        a.click();
        URL.revokeObjectURL(url);
        status("تم تصدير سياق AI كملف");
    }
}
function exportCommandManifest() {
    const blob = new Blob([serializeCommandApiManifest()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ecs-command-api-v1.manifest.json";
    a.click();
    URL.revokeObjectURL(url);
    status("تم تصدير Command API Manifest");
}
function loadCommandApiSample() {
    const slide = currentSlide();
    if (!slide)
        return;
    const commands = [{ type: "slide.rename", slideId: slide.id, name: `${slide.name} — API` }];
    const plan = createCommandPlan(currentProject(), "مثال آمن: إعادة تسمية الشريحة", commands, "manual", "مثال يوضح Review → Apply بدون تعديل مباشر.");
    commandPlanText = serializeCommandPlan(plan);
    reviewedCommandPlan = plan;
    commandPlanReview = reviewCommandPlan(currentProject(), plan, { includeProjectedProject: false });
    render();
}
function reviewCommandApiText() {
    try {
        const plan = parseCommandPlanText(commandPlanText);
        reviewedCommandPlan = plan;
        commandPlanReview = reviewCommandPlan(currentProject(), plan, { includeProjectedProject: false });
        render();
    }
    catch (error) {
        reviewedCommandPlan = null;
        commandPlanReview = { valid: false, stale: false, risk: "low", issues: [{ severity: "error", code: "PARSE_ERROR", message: error instanceof Error ? error.message : String(error) }], summary: { commands: 0, affectedSlides: 0, affectedElements: 0, destructive: 0, projectWide: 0, assetsAdded: 0, assetsRemoved: 0, before: { slides: currentProject().slides.length, elements: currentProject().slides.reduce((n, s) => n + s.elements.length, 0), assets: currentProject().assets.length, masters: currentProject().masters.length, components: currentProject().components.length } } };
        render();
    }
}
function applyReviewedCommandApiPlan() {
    try {
        const plan = parseCommandPlanText(commandPlanText);
        const review = reviewCommandPlan(currentProject(), plan, { includeProjectedProject: false });
        reviewedCommandPlan = plan;
        commandPlanReview = review;
        if (!review.valid) {
            render();
            status("الخطة غير صالحة أو أصبحت قديمة");
            return;
        }
        dispatch({ type: "batch", commands: plan.commands });
        commandApiOpen = false;
        reviewedCommandPlan = null;
        commandPlanReview = null;
        commandPlanText = "";
        status(`تم تطبيق ${plan.commands.length} أمر — Undo واحد متاح`);
    }
    catch (error) {
        alert(error instanceof Error ? error.message : String(error));
    }
}
function projectHealthHtml() {
    if (!healthOpen)
        return "";
    const report = runProjectHealthCheck(currentProject());
    const tone = report.score >= 90 ? "good" : report.score >= 70 ? "warn" : "bad";
    const issues = report.issues.length ? report.issues.map(issue => `<article class="health-issue ${issue.severity}"><span>${issue.severity === "error" ? "×" : issue.severity === "warning" ? "!" : "i"}</span><div><header><b>${esc(issue.title)}</b><small>${healthSeverityLabel(issue.severity)}</small></header><p>${esc(issue.detail)}</p></div>${issue.slideId && currentProject().slides.some(slide => slide.id === issue.slideId) ? `<button data-health-slide="${esc(issue.slideId)}" data-health-element="${esc(issue.elementId ?? "")}">اذهب للشريحة</button>` : ""}</article>`).join("") : `<div class="health-perfect">✓ لا توجد مشاكل مكتشفة في الفحص الحالي.</div>`;
    return `<div class="hardening-backdrop"><section class="health-modal" role="dialog" aria-modal="true"><header class="hardening-head"><div><span class="eyebrow">فحص المشروع</span><h2>فحص سلامة المشروع</h2><p>فحص Read-only قبل العرض أو النشر. لا يغيّر أي محتوى تلقائيًا.</p></div><button class="hub-close" data-action="health-close">×</button></header><div class="health-overview"><div class="health-score ${tone}"><strong>${report.score}</strong><span>/ 100</span><small>درجة السلامة</small></div><div class="health-stat error"><b>${report.errors}</b><span>أخطاء</span></div><div class="health-stat warning"><b>${report.warnings}</b><span>تحذيرات</span></div><div class="health-stat info"><b>${report.info}</b><span>معلومات</span></div></div><div class="health-metrics"><span>${report.metrics.slides} شريحة</span><span>${report.metrics.elements} عنصر</span><span>${report.metrics.assets} Asset</span><span>${report.metrics.embeddedMB} MB مدمج تقريبًا</span><span>Schema v${currentProject().schemaVersion}</span></div><div class="health-issues">${issues}</div><footer><small>الفحص الحالي يشمل: مراجع الوسائط، IDs، حدود الـCanvas، الأسئلة، العناصر المخفية، توقيت الوسائط، وحجم المشروع.</small><button class="tool-btn" data-action="asset-manager">فتح الوسائط</button><button class="tool-btn primary" data-action="health-close">إغلاق</button></footer></section></div>`;
}
function assetManagerHtml() {
    if (!assetManagerOpen)
        return "";
    const analysis = analyzeAssets(currentProject());
    const rows = currentProject().assets.slice(0, 160).map(asset => { const usage = analysis.usages.get(asset.id) ?? []; return `<article class="asset-row ${usage.length ? "used" : "unused"}"><div class="asset-kind">${asset.kind === "image" ? "▧" : asset.kind === "video" ? "▶" : asset.kind === "audio" ? "♫" : "□"}</div><div class="asset-main"><b>${esc(asset.fileName)}</b><small>${assetKindLabel(asset.kind)} · ${usage.length ? `${usage.length} استخدام` : "غير مستخدم"}${asset.embedded ? " · مدمج" : ""}</small>${usage.length ? `<p>${usage.slice(0, 3).map(ref => esc(ref.slideName)).join(" · ")}${usage.length > 3 ? ` +${usage.length - 3}` : ""}</p>` : ""}</div><code>${esc(asset.id.slice(0, 18))}${asset.id.length > 18 ? "…" : ""}</code></article>`; }).join("");
    return `<div class="hardening-backdrop"><section class="asset-modal" role="dialog" aria-modal="true"><header class="hardening-head"><div><span class="eyebrow">الوسائط</span><h2>ملفات المشروع</h2><p>اعرف كل Asset مستخدم فين قبل تنظيف أو تسليم المشروع.</p></div><button class="hub-close" data-action="asset-manager-close">×</button></header><div class="asset-summary"><div><b>${analysis.total}</b><span>إجمالي</span></div><div><b>${analysis.used}</b><span>مستخدم</span></div><div class="unused"><b>${analysis.unused.length}</b><span>غير مستخدم</span></div><div><b>${analysis.missingReferences.length}</b><span>مراجع مفقودة</span></div><div><b>${analysis.duplicateGroups.length}</b><span>مجموعات مكررة</span></div></div><div class="asset-actions"><span>الحذف الآمن هنا يزيل الملفات التي لا يشير إليها أي عنصر/خلفية/تعليق صوتي.</span><button class="tool-btn ${analysis.unused.length ? "danger-soft" : "ghost"}" data-action="asset-clean-unused" ${analysis.unused.length ? "" : "disabled"}>تنظيف ${analysis.unused.length} غير مستخدم</button></div><div class="asset-list">${rows || `<div class="health-perfect">لا توجد Assets داخل المشروع حاليًا.</div>`}${currentProject().assets.length > 160 ? `<div class="asset-limit-note">يتم عرض أول 160 Asset فقط للحفاظ على سرعة الواجهة.</div>` : ""}</div><footer><small>إجمالي البيانات المدمجة تقريبًا ${(analysis.embeddedBytesApprox / 1024 / 1024).toFixed(2)} MB.</small><button class="tool-btn" data-action="health-open">تشغيل Health Check</button><button class="tool-btn primary" data-action="asset-manager-close">إغلاق</button></footer></section></div>`;
}
function scheduleRender() {
    if (scheduledRenderFrame)
        return;
    scheduledRenderFrame = window.requestAnimationFrame(() => { scheduledRenderFrame = 0; render(); });
}
function legacyNativeOverlayElements(slide) {
    if (!isLegacyPatchEditMode(slide))
        return [];
    return slide.elements.filter(element => element.legacyOverlay === true || element.name === "تعليق صوتي مستورد" || element.name === "فيديو مستورد");
}
function render() {
    if (isDesktopRuntime() && !editorUnlocked)
        return;
    if (scheduledRenderFrame) {
        window.cancelAnimationFrame(scheduledRenderFrame);
        scheduledRenderFrame = 0;
    }
    const preservedExactFrame = document.querySelector("#exact-legacy-frame");
    const preservedExactKey = preservedExactFrame?.dataset.ecsRenderKey ?? "";
    const project = currentProject();
    if (!project.slides.some((s) => s.id === activeSlideId))
        activeSlideId = project.slides[0]?.id ?? "";
    const validIds = new Set(currentSlide()?.elements.map(e => e.id) ?? []);
    for (const id of [...selectedElementIds])
        if (!validIds.has(id))
            selectedElementIds.delete(id);
    if (selectedElementId && !validIds.has(selectedElementId))
        selectedElementId = null;
    if (selectedElementId && !selectedElementIds.has(selectedElementId))
        selectedElementIds.add(selectedElementId);
    const slide = currentSlide();
    const element = selectedElement();
    root.innerHTML = `<main class="studio ${timelineOpen ? "timeline-open" : ""}">
    <header class="toolbar">
      <div class="brand"><div class="brand-mark">د</div><div><strong>استوديو الدرس</strong><span>${esc(project.title)}</span></div></div>
      <div class="toolbar-group file-tools">
        <button class="tool-btn ghost" data-action="project-hub">المشاريع</button>
        <button class="tool-btn ghost" data-action="new" title="مشروع جديد">＋ جديد</button>
        <button class="tool-btn ghost" data-action="open">فتح</button>
        <button class="tool-btn slide-save-btn ${isSlideDirty(slide) ? "dirty" : ""}" data-action="save-slide" ${isSlideDirty(slide) ? "" : "disabled"}>حفظ الشريحة</button>
        <button class="tool-btn" data-action="save">حفظ المشروع</button>
      </div>
      <div class="toolbar-divider"></div>
      <div class="toolbar-group">
        <button class="icon-tool" data-action="undo" ${store.canUndo() ? "" : "disabled"} title="تراجع Ctrl+Z">↶</button>
        <button class="icon-tool" data-action="redo" ${store.canRedo() ? "" : "disabled"} title="إعادة Ctrl+Y">↷</button>
      </div>
      <div class="toolbar-divider"></div>
      <div class="toolbar-group add-tools">
        ${isExactLegacyCapable(slide) ? `<span class="exact-toolbar-hint">${isLegacyPatchEditMode(slide) ? "اضغط على عنصر داخل العرض لتعديله" : "اعرض الأصل أو ادخل وضع التحرير المطابق"}</span>` : `<button class="tool-btn primary" data-action="add-text">＋ نص</button><button class="tool-btn primary-soft" data-action="add-image">＋ صورة</button><button class="tool-btn content-tool" data-action="palette">＋ عناصر</button><button class="tool-btn smart-design-btn" data-action="smart-design">✦ تصميم ذكي</button><button class="tool-btn lesson-builder-btn" data-action="lesson-builder">إنشاء من المحتوى</button>`}
      </div>
      <div class="context-zone">${contextualToolbarHtml()}</div>
      <div class="toolbar-group end-tools">
        <div class="zoom-controls"><button data-action="zoom-out">−</button><button data-action="zoom-fit">${Math.round(zoomLevel * 100)}%</button><button data-action="zoom-in">＋</button></div>
        ${isExactLegacyCapable(slide) ? `<div class="legacy-view-toggle"><button class="${isExactLegacyView(slide) ? "active" : ""}" data-action="legacy-exact-view">الأصل</button><button class="${isLegacyPatchEditMode(slide) ? "active" : ""}" data-action="legacy-edit-view">تحرير</button></div>` : ""}
        ${(legacyStates(slide).length > 1 || slide?.voiceOver || slide?.elements.some(e => e.type === "video" || e.type === "audio")) ? `<button class="tool-btn timeline-quick-btn ${timelineOpen ? "active" : ""}" data-action="timeline-toggle">🎞 المونتاج</button>` : ""}
        <button class="tool-btn preview-btn" data-action="preview">▶ عرض</button>
        <button class="shortcut-btn ${advancedUiOpen ? "active" : ""}" data-action="advanced-toggle">المزيد ⋯</button>
        ${advancedUiOpen ? `<div class="advanced-tools-popover">
          <button data-action="timeline-toggle">الخط الزمني</button>
          ${slide?.source?.fidelity ? `<button data-action="fidelity-open">مقارنة بالأصل</button>` : ""}
          <button data-action="identity-open">تصميم الدرس</button>
          <button data-action="asset-manager">الوسائط</button>
          <button data-action="health-open">فحص المشروع</button>
          <button data-action="publish-show">حفظ نسخة عرض</button>
          <button data-action="open-show">فتح عرض محفوظ</button>
          <button data-action="copilot-open">المساعد الذكي</button>
          <button data-action="palette">كل الأدوات</button>
          <button class="developer-only" data-action="command-api-open">أدوات المطور</button>
        </div>` : ""}
        <span class="slide-save-state ${isSlideDirty(slide) ? "dirty" : ""}" id="slide-save-state">${isSlideDirty(slide) ? "● تعديلات غير محفوظة" : "✓ مسودة الشريحة محفوظة"}</span>
        <span class="autosave-mark" id="autosave-mark">● حماية تلقائية للاسترجاع</span>
      </div>    </header>
    <section class="workspace">
      <aside class="panel slides-panel">
        <div class="panel-head"><div><span class="eyebrow">المشروع</span><strong>الشرائح</strong></div><span class="count-badge">${project.slides.length}</span></div>
        <button class="add-slide-btn" data-action="add-slide"><span>＋</span> إضافة شريحة</button>
        <div class="slides-list">${slidesSidebarWindowHtml(project, project.slides.findIndex(s => s.id === activeSlideId))}</div>
      </aside>
      <section class="canvas-area" id="canvas-area">
        <div class="canvas-backdrop-label">16 : 9</div>
        ${slide ? `<div class="canvas-shell ${isExactLegacyCapable(slide) ? "exact-legacy-shell" : ""} ${isLegacyPatchEditMode(slide) ? "exact-editing" : ""}" id="canvas-shell" style="transform:translate(${panX}px,${panY}px) scale(${zoomLevel});"><div class="canvas" id="canvas" style="background:${backgroundCss(slide)}">${isExactLegacyCapable(slide) ? `<iframe class="exact-legacy-frame" id="exact-legacy-frame" sandbox="allow-same-origin" title="${isLegacyPatchEditMode(slide) ? "تحرير مطابق للأصل" : "العرض الأصلي 1:1"}"></iframe><div class="legacy-native-overlays">${legacyNativeOverlayElements(slide).map((e) => elementHtml(e, true, false)).join("")}${snapGuidesHtml()}${selectionToolbarHtml(element)}</div><div class="exact-mode-badge">${isLegacyPatchEditMode(slide) ? "تحرير مطابق · الأصل + التعديلات" : "الأصل 1:1 · بدون تعديلات"}${legacyStates(slide).length > 1 ? ` · ${esc(activeLegacyState(slide)?.label ?? "الحالة الأساسية")}` : ""}</div>` : `${backgroundMediaHtml(slide, false)}${masterLayerHtml(slide)}<div class="canvas-grid"></div>${slide.elements.map((e) => elementHtml(e, true, false)).join("")}${snapGuidesHtml()}${selectionToolbarHtml(element)}${slide.voiceOver ? `<div class="voiceover-badge">♫ تعليق صوتي</div>` : ""}`}</div></div>` : `<div class="empty-state">أضف شريحة للبدء.</div>`}
        <div class="canvas-hint"><span>Shift/Ctrl + ضغط = تحديد متعدد</span><i></i><span>Space + سحب = تحريك مساحة العمل</span><i></i><span>Ctrl + عجلة الماوس = تكبير</span></div>
      </section>
      <aside class="panel props-panel"><div class="panel-head properties-head"><div><span class="eyebrow">تعديل</span><strong>الخصائص</strong></div>${selectedElementIds.size > 1 ? `<span class="type-badge">${selectedElementIds.size} عناصر</span>` : element ? `<span class="type-badge">${elementTypeLabel(element)}</span>` : ""}</div>${slide && isExactLegacyCapable(slide) && !element ? exactLegacyInspectorHtml(slide) : `${propertiesHtml()}${slide ? layersHtml(slide) : ""}`}</aside>
    </section>
    ${timelineHtml()}
    <div class="statusbar" id="statusbar"></div>
    <div class="preview-overlay hidden" id="preview-overlay"><button class="preview-close" data-action="close-preview">✕ إغلاق</button><div class="preview-stage" id="preview-stage"></div></div>
    ${commandPaletteHtml()}
    ${projectHubHtml()}
    ${smartDesignHtml()}
    ${lessonBuilderHtml()}
    ${fidelityComparisonHtml()}
    ${legacyCaptureHtml()}
    ${importBusyHtml()}
    ${contextMenuHtml()}
    ${identityCenterHtml()}
    ${copilotCenterHtml()}
    ${commandApiCenterHtml()}
    ${projectHealthHtml()}
    ${assetManagerHtml()}
    ${recoveryHtml()}
  </main>`;
    const freshExactFrame = document.querySelector("#exact-legacy-frame");
    const desiredExactKey = legacyFrameKey(slide);
    if (freshExactFrame && desiredExactKey) {
        freshExactFrame.dataset.ecsRenderKey = desiredExactKey;
        if (preservedExactFrame && preservedExactKey === desiredExactKey) {
            preservedExactFrame.className = freshExactFrame.className;
            preservedExactFrame.title = freshExactFrame.title;
            preservedExactFrame.dataset.ecsRenderKey = desiredExactKey;
            freshExactFrame.replaceWith(preservedExactFrame);
        }
    }
    bindEvents();
    window.requestAnimationFrame(updateTextOverflowUi);
}
function dispatch(command, history = true, renderMode = "full") {
    if (renderMode === "none")
        suppressNextStoreRender = true;
    store.dispatch(command, { history });
    queueRecoveryCommand(command);
    if (renderMode === "none")
        refreshSlideSaveUi();
}
function undoProject() {
    invalidateLegacyFrame();
    store.undo();
    checkpointCurrentState();
}
function redoProject() {
    invalidateLegacyFrame();
    store.redo();
    checkpointCurrentState();
}
function addSlide() {
    const slide = makeSlide(`شريحة ${currentProject().slides.length + 1}`);
    const index = Math.max(0, currentProject().slides.findIndex((s) => s.id === activeSlideId) + 1);
    activeSlideId = slide.id;
    clearSelection();
    paletteOpen = false;
    dispatch({ type: "slide.add", slide, index });
    status("تمت إضافة شريحة جديدة");
}
function deleteSlide(slideId = activeSlideId) {
    const project = currentProject();
    if (project.slides.length <= 1)
        return status("لا يمكن حذف آخر شريحة");
    const index = project.slides.findIndex((s) => s.id === slideId);
    const nextId = project.slides[Math.max(0, index - 1)]?.id === slideId ? project.slides[index + 1]?.id : project.slides[Math.max(0, index - 1)]?.id;
    activeSlideId = nextId ?? project.slides.find(s => s.id !== slideId).id;
    clearSelection();
    dispatch({ type: "slide.delete", slideId });
    status("تم حذف الشريحة");
}
function duplicateSlide(slideId = activeSlideId) {
    const newId = makeId("slide");
    const index = currentProject().slides.findIndex((s) => s.id === slideId);
    activeSlideId = newId;
    clearSelection();
    dispatch({ type: "slide.duplicate", slideId, newSlideId: newId, index: index + 1 });
    status("تم تكرار الشريحة");
}
function moveSlide(delta) {
    const project = currentProject();
    const from = project.slides.findIndex((s) => s.id === activeSlideId);
    const to = Math.max(0, Math.min(project.slides.length - 1, from + delta));
    if (from === to)
        return;
    dispatch({ type: "slide.move", slideId: activeSlideId, toIndex: to });
}
function addText() {
    if (!activeSlideId)
        return;
    const element = makeTextElement("عنوان جديد");
    applyThemeToElement(element, currentProject().theme);
    element.zIndex = Math.max(0, ...currentSlide().elements.map((e) => e.zIndex)) + 1;
    paletteOpen = false;
    dispatch({ type: "element.add", slideId: activeSlideId, element });
    setSelection(element.id);
    render();
    status("تمت إضافة نص — اسحبه لأي مكان");
}
function addRichElement(kind) {
    if (!activeSlideId)
        return;
    const makers = {
        bulletList: makeBulletListElement,
        card: makeCardElement,
        shape: makeShapeElement,
        question: makeQuestionElement,
        note: makeNoteElement,
        comparison: makeComparisonElement,
        reading: makeReadingElement,
    };
    const element = makers[kind]();
    applyThemeToElement(element, currentProject().theme);
    element.zIndex = Math.max(0, ...currentSlide().elements.map(e => e.zIndex)) + 1;
    paletteOpen = false;
    dispatch({ type: "element.add", slideId: activeSlideId, element });
    setSelection(element.id);
    render();
    status(`تمت إضافة ${elementTypeLabel(element)}`);
}
function legacyPatchTargets(slide) {
    const states = legacyStates(slide), activeIndex = activeLegacyStateIndex(slide);
    if (!states.length || legacyPatchScope === "all")
        return legacyPatchScope === "all" ? [undefined] : [activeLegacyStateId(slide)];
    if (legacyPatchScope === "forward")
        return states.slice(Math.max(0, activeIndex)).map(state => state.id);
    return [activeLegacyStateId(slide)];
}
function upsertLegacyPatch(kind, property, value, assetId) {
    const slide = currentSlide();
    const node = legacyNodeSelection;
    if (!slide || !node || !isLegacyPatchEditMode(slide))
        return;
    const commands = legacyPatchTargets(slide).map(stateId => {
        const patch = { id: legacyPatchId(node.nodeId, kind, property ?? "", stateId ?? ""), nodeId: node.nodeId, kind, property, value, assetId, stateId };
        return { type: "legacy.patchUpsert", slideId: slide.id, patch };
    });
    applyLegacyPatchLive(kind, property, value);
    dispatch(commands.length === 1 ? commands[0] : { type: "batch", commands }, true, "none");
    renderLegacyInspectorOnly();
}
function upsertLegacyStyleBatch(styles, scopeOverride) {
    const slide = currentSlide(), node = legacyNodeSelection;
    if (!slide || !node || !isLegacyPatchEditMode(slide) || !styles.length)
        return;
    const previousScope = legacyPatchScope;
    if (scopeOverride)
        legacyPatchScope = scopeOverride;
    const targets = legacyPatchTargets(slide), commands = [];
    for (const stateId of targets) {
        for (const [property, value] of styles) {
            const patch = { id: legacyPatchId(node.nodeId, "style", property, stateId ?? ""), nodeId: node.nodeId, kind: "style", property, value, stateId };
            commands.push({ type: "legacy.patchUpsert", slideId: slide.id, patch });
        }
    }
    for (const [property, value] of styles)
        applyLegacyPatchLive("style", property, value);
    legacyPatchScope = previousScope;
    dispatch({ type: "batch", commands }, true, "none");
    renderLegacyInspectorOnly();
}
function setLegacyLayer(direction) {
    const node = legacyNodeSelection, live = currentLegacyDomNode();
    if (!node || !live)
        return;
    const parent = live.parentElement;
    const values = parent ? Array.from(parent.children).map(child => Number.parseInt(child.ownerDocument.defaultView?.getComputedStyle(child).zIndex || "0") || 0) : [0];
    const next = direction === "front" ? Math.max(0, ...values) + 1 : Math.min(0, ...values) - 1;
    node.zIndex = String(next);
    const styles = [];
    if ((live.ownerDocument.defaultView?.getComputedStyle(live).position || node.position) === "static") {
        node.position = "relative";
        styles.push(["position", "relative"]);
    }
    styles.push(["z-index", String(next)]);
    upsertLegacyStyleBatch(styles);
    status(direction === "front" ? "تم إحضار العنصر للأمام" : "تم إرسال العنصر للخلف");
}
function hideLegacyCurrentState() {
    const slide = currentSlide(), node = legacyNodeSelection;
    if (!slide || !node)
        return;
    const stateId = activeLegacyStateId(slide);
    const patch = { id: legacyPatchId(node.nodeId, "visibility", "", stateId ?? ""), nodeId: node.nodeId, kind: "visibility", value: "hidden", stateId };
    applyLegacyPatchLive("visibility", undefined, "hidden");
    node.visible = false;
    dispatch({ type: "legacy.patchUpsert", slideId: slide.id, patch }, true, "none");
    renderLegacyInspectorOnly();
    status("تم إخفاء العنصر في الحالة الحالية");
}
function deleteLegacyVisual() {
    const slide = currentSlide(), node = legacyNodeSelection;
    if (!slide || !node)
        return;
    const states = legacyStates(slide);
    const ids = states.length ? states.map(state => state.id) : [undefined];
    const commands = ids.map(stateId => ({ type: "legacy.patchUpsert", slideId: slide.id, patch: { id: legacyPatchId(node.nodeId, "visibility", "", stateId ?? ""), nodeId: node.nodeId, kind: "visibility", value: "hidden", stateId } }));
    applyLegacyPatchLive("visibility", undefined, "hidden");
    dispatch({ type: "batch", commands }, true, "none");
    legacyNodeSelection = null;
    renderLegacyInspectorOnly();
    status("تم حذف العنصر من العرض — الأصل ما زال محفوظًا ويمكن استعادته");
}
function toggleLegacyShadow() {
    const node = legacyNodeSelection;
    if (!node)
        return;
    const enabled = !!node.boxShadow && node.boxShadow !== "none";
    const value = enabled ? "none" : "0 10px 24px rgba(15, 23, 42, .22)";
    node.boxShadow = value;
    upsertLegacyPatch("style", "box-shadow", value);
    status(enabled ? "تمت إزالة الظل" : "تمت إضافة ظل");
}
function addLegacyRevealStepForSelected() {
    const slide = currentSlide(), node = legacyNodeSelection, sequence = slide?.source?.legacyInteraction;
    if (!slide || !node || !sequence)
        return;
    const copy = structuredClone(sequence);
    const order = copy.states.length;
    const previous = copy.states.at(-1);
    if (!previous)
        return;
    const state = { ...structuredClone(previous), id: `${slide.id}-manual-${Date.now().toString(36)}`, label: `بعد الضغطة ${order}`, order, trigger: "click" };
    copy.states.push(state);
    const commands = [{ type: "legacy.interactionReplace", slideId: slide.id, interaction: copy }];
    for (let i = 0; i < copy.states.length; i++) {
        const stateId = copy.states[i].id;
        commands.push({ type: "legacy.patchUpsert", slideId: slide.id, patch: { id: legacyPatchId(node.nodeId, "visibility", "", stateId), nodeId: node.nodeId, kind: "visibility", value: i < order ? "hidden" : "visible", stateId } });
    }
    dispatch({ type: "batch", commands }, true, "none");
    legacyActiveStateBySlide.set(slide.id, state.id);
    legacyExpandedStates.add(slide.id);
    timelineOpen = true;
    invalidateLegacyFrame();
    render();
    status(`تمت إضافة الضغطة ${order} وربط العنصر بها`);
}
function setLegacyNodeRevealFrom(index) {
    const slide = currentSlide(), node = legacyNodeSelection, states = legacyStates(slide);
    if (!slide || !node || !states.length)
        return;
    const commands = [];
    for (let i = 0; i < states.length; i++) {
        const stateId = states[i].id;
        const patch = { id: legacyPatchId(node.nodeId, "visibility", "", stateId), nodeId: node.nodeId, kind: "visibility", value: i < index ? "hidden" : "visible", stateId };
        commands.push({ type: "legacy.patchUpsert", slideId: slide.id, patch });
    }
    const activeIndex = activeLegacyStateIndex(slide);
    if (legacyNodeSelection) {
        legacyNodeSelection.visible = activeIndex >= index;
        applyLegacyPatchLive("visibility", undefined, activeIndex >= index ? "visible" : "hidden");
    }
    dispatch({ type: "batch", commands }, true, "none");
    renderLegacyInspectorOnly();
    status(index === 0 ? "العنصر ظاهر من البداية" : `العنصر يبدأ عند الضغطة ${index}`);
}
async function replaceLegacyImage(file) {
    const node = legacyNodeSelection, slide = currentSlide();
    if (!node || node.tag !== "img" || !isLegacyPatchEditMode(slide))
        return;
    const dataUrl = await fileToDataUrl(file);
    const dims = await new Promise((resolve) => { const image = new Image(); image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight }); image.onerror = () => resolve({ width: 0, height: 0 }); image.src = dataUrl; });
    const assetId = makeId("asset");
    const asset = { id: assetId, kind: "image", fileName: file.name, mimeType: file.type, embedded: true, dataUrl, width: dims.width || undefined, height: dims.height || undefined };
    const targets = legacyPatchTargets(slide);
    const commands = [{ type: "asset.add", asset }];
    for (const stateId of targets) {
        const patch = { id: legacyPatchId(node.nodeId, "attribute", "src", stateId ?? ""), nodeId: node.nodeId, kind: "attribute", property: "src", value: `ecs-project-asset://${assetId}`, assetId, stateId };
        commands.push({ type: "legacy.patchUpsert", slideId: slide.id, patch });
    }
    applyLegacyPatchLive("attribute", "src", dataUrl);
    node.src = dataUrl;
    dispatch({ type: "batch", commands }, true, "none");
    renderLegacyInspectorOnly();
    status("تم استبدال الصورة في نفس مكانها الأصلي");
}
async function replaceLegacyMedia(file) {
    const node = legacyNodeSelection, slide = currentSlide();
    if (!node || !['audio', 'video'].includes(node.tag) || !isLegacyPatchEditMode(slide))
        return;
    const kind = node.tag === 'audio' ? 'audio' : 'video';
    if (kind === 'audio' && !file.type.startsWith('audio/'))
        return status('اختر ملف صوت');
    if (kind === 'video' && !file.type.startsWith('video/'))
        return status('اختر ملف فيديو');
    const dataUrl = await fileToDataUrl(file), assetId = makeId('asset');
    const asset = { id: assetId, kind, fileName: file.name, mimeType: file.type || undefined, embedded: true, dataUrl };
    const targets = legacyPatchTargets(slide), commands = [{ type: 'asset.add', asset }];
    for (const stateId of targets) {
        const patch = { id: legacyPatchId(node.nodeId, 'attribute', 'src', stateId ?? ''), nodeId: node.nodeId, kind: 'attribute', property: 'src', value: `ecs-project-asset://${assetId}`, assetId, stateId };
        commands.push({ type: 'legacy.patchUpsert', slideId: slide.id, patch });
    }
    applyLegacyPatchLive('attribute', 'src', dataUrl);
    node.src = dataUrl;
    dispatch({ type: 'batch', commands }, true, 'none');
    renderLegacyInspectorOnly();
    status(kind === 'audio' ? 'تم استبدال الصوت' : 'تم استبدال الفيديو');
}
async function replaceLegacyBackgroundImage(file) {
    const node = legacyNodeSelection, slide = currentSlide();
    if (!node || !isLegacyPatchEditMode(slide))
        return;
    if (!file.type.startsWith('image/'))
        return status('اختر ملف صورة للخلفية');
    const dataUrl = await fileToDataUrl(file), assetId = makeId('asset');
    const asset = { id: assetId, kind: 'image', fileName: file.name, mimeType: file.type, embedded: true, dataUrl };
    const targets = legacyPatchTargets(slide), commands = [{ type: 'asset.add', asset }];
    for (const stateId of targets) {
        const patch = { id: legacyPatchId(node.nodeId, 'style', 'background-image', stateId ?? ''), nodeId: node.nodeId, kind: 'style', property: 'background-image', value: `url("ecs-project-asset://${assetId}")`, assetId, stateId };
        commands.push({ type: 'legacy.patchUpsert', slideId: slide.id, patch });
    }
    const live = currentLegacyDomNode();
    if (live) {
        live.style.backgroundImage = `url("${dataUrl}")`;
        live.style.backgroundSize = 'cover';
        live.style.backgroundPosition = 'center';
    }
    for (const stateId of targets) {
        for (const [property, value] of [['background-size', 'cover'], ['background-position', 'center']]) {
            const patch = { id: legacyPatchId(node.nodeId, 'style', property, stateId ?? ''), nodeId: node.nodeId, kind: 'style', property, value, stateId };
            commands.push({ type: 'legacy.patchUpsert', slideId: slide.id, patch });
        }
    }
    dispatch({ type: 'batch', commands }, true, 'none');
    renderLegacyInspectorOnly();
    status('تم تغيير صورة الخلفية بدون تعديل الملف الأصلي');
}
function findLegacyNodeInDocument(doc, nodeId) {
    const own = doc.querySelector(`[data-ecs-node-id="${nodeId.replace(/"/g, '\\"')}"]`);
    if (own)
        return own;
    for (const frame of Array.from(doc.querySelectorAll('iframe'))) {
        try {
            const nested = frame.contentDocument;
            if (nested) {
                const found = findLegacyNodeInDocument(nested, nodeId);
                if (found)
                    return found;
            }
        }
        catch { }
    }
    return null;
}
function currentLegacyDomNode() {
    const frame = document.querySelector('#exact-legacy-frame'), id = legacyNodeSelection?.nodeId;
    if (!frame?.contentDocument || !id)
        return null;
    try {
        return findLegacyNodeInDocument(frame.contentDocument, id);
    }
    catch {
        return null;
    }
}
function findLegacySceneSurface(doc) {
    const target = doc.querySelector('.screen.ecs-exact-target[data-ecs-node-id],.screen[data-ecs-node-id],.slide[data-ecs-node-id],.scene[data-ecs-node-id],.page[data-ecs-node-id],[data-scene][data-ecs-node-id],[data-slide][data-ecs-node-id]');
    if (target)
        return target;
    for (const frame of Array.from(doc.querySelectorAll('iframe'))) {
        try {
            if (frame.contentDocument) {
                const nested = findLegacySceneSurface(frame.contentDocument);
                if (nested)
                    return nested;
            }
        }
        catch { }
    }
    return doc.querySelector('body>[data-ecs-node-id]');
}
function selectLegacySlideSurface() {
    const frame = document.querySelector('#exact-legacy-frame');
    if (!frame?.contentDocument)
        return status('تعذر الوصول لخلفية الشريحة');
    const target = findLegacySceneSurface(frame.contentDocument);
    if (!target)
        return status('الخلفية الأصلية ليست عنصرًا منفصلًا قابلًا للتعديل');
    legacyNodeSelection = describeLegacyNode(target);
    paintLegacySelection(frame.contentDocument);
    renderLegacyInspectorOnly();
    status('تم تحديد مساحة الشريحة / الخلفية');
}
function assetForLegacySource(src) {
    if (!src)
        return undefined;
    const token = /^ecs-project-asset:\/\/(.+)$/.exec(src);
    if (token) {
        try {
            return currentProject().assets.find(asset => asset.id === decodeURIComponent(token[1]));
        }
        catch { }
    }
    return currentProject().assets.find(asset => asset.runtimeUrl === src || asset.dataUrl === src || asset.sourcePath === src);
}
function promoteLegacyMediaToTimeline() {
    const slide = currentSlide(), node = legacyNodeSelection;
    if (!slide || !node || !['audio', 'video'].includes(node.tag))
        return;
    const live = currentLegacyDomNode();
    const src = live?.currentSrc || live?.getAttribute('src') || node.src;
    const asset = assetForLegacySource(src);
    if (!asset)
        return status('تعذر ربط ملف الوسائط الأصلي بمخزن المشروع');
    const element = node.tag === 'audio' ? makeAudioElement(asset.id) : makeVideoElement(asset.id, Math.max(160, node.width), Math.max(90, node.height));
    element.name = node.tag === 'audio' ? 'تعليق صوتي مستورد' : 'فيديو مستورد';
    element.legacyOverlay = true;
    element.rect = node.tag === 'audio' ? { x: 980, y: 745, width: 500, height: 90, rotation: 0 } : { x: 850, y: 220, width: Math.max(320, node.width), height: Math.max(180, node.height), rotation: 0 };
    element.zIndex = Math.max(1, ...slide.elements.map(e => e.zIndex)) + 1;
    if (element.type === 'audio') {
        element.trackRole = 'narration';
        element.controls = true;
    }
    else
        element.controls = true;
    const stateId = legacyPatchScope === 'all' ? undefined : activeLegacyStateId(slide);
    const hide = { id: legacyPatchId(node.nodeId, 'visibility', '', stateId ?? ''), nodeId: node.nodeId, kind: 'visibility', value: 'hidden', stateId };
    dispatch({ type: 'batch', commands: [{ type: 'element.add', slideId: slide.id, element }, { type: 'legacy.patchUpsert', slideId: slide.id, patch: hide }] });
    legacyNodeSelection = null;
    setSelection(element.id);
    timelineOpen = true;
    status('تم نقل الوسائط إلى مسار المونتاج بدون تغيير الملف الأصلي');
}
function parseLegacyTranslate(value) {
    const matches = value.match(/-?\d+(?:\.\d+)?px/g) ?? [];
    return { x: Number.parseFloat(matches[0] ?? "0") || 0, y: Number.parseFloat(matches[1] ?? "0") || 0 };
}
function installLegacyResizeHandle(doc, target) {
    doc.querySelectorAll(".ecs-legacy-resize-handle").forEach(node => node.remove());
    const handle = doc.createElement("button");
    handle.className = "ecs-legacy-resize-handle";
    handle.type = "button";
    handle.title = "اسحب لتغيير الحجم";
    Object.assign(handle.style, { position: "fixed", width: "16px", height: "16px", borderRadius: "5px", background: "#2563eb", border: "2px solid white", boxShadow: "0 1px 6px rgba(0,0,0,.35)", zIndex: "2147483647", padding: "0", cursor: "nwse-resize", pointerEvents: "auto" });
    const place = () => { const rect = target.getBoundingClientRect(); handle.style.left = `${Math.max(0, rect.right - 8)}px`; handle.style.top = `${Math.max(0, rect.bottom - 8)}px`; };
    place();
    doc.body?.appendChild(handle);
    handle.addEventListener("pointerdown", event => {
        event.preventDefault();
        event.stopPropagation();
        const startX = event.clientX, startY = event.clientY, start = target.getBoundingClientRect();
        const move = (moveEvent) => { const width = Math.max(8, start.width + moveEvent.clientX - startX), height = Math.max(8, start.height + moveEvent.clientY - startY); target.style.width = `${width}px`; target.style.height = `${height}px`; place(); };
        const up = (upEvent) => { doc.removeEventListener("pointermove", move, true); doc.removeEventListener("pointerup", up, true); const rect = target.getBoundingClientRect(); if (legacyNodeSelection) {
            legacyNodeSelection.width = rect.width;
            legacyNodeSelection.height = rect.height;
        } const slide = currentSlide(), node = legacyNodeSelection; if (!slide || !node)
            return; const targets = legacyPatchTargets(slide); const commands = []; for (const stateId of targets) {
            for (const [property, value] of [["width", `${Math.round(rect.width)}px`], ["height", `${Math.round(rect.height)}px`]]) {
                const patch = { id: legacyPatchId(node.nodeId, "style", property, stateId ?? ""), nodeId: node.nodeId, kind: "style", property, value, stateId };
                commands.push({ type: "legacy.patchUpsert", slideId: slide.id, patch });
            }
        } dispatch({ type: "batch", commands }, true, "none"); renderLegacyInspectorOnly(); status("تم تغيير حجم العنصر"); };
        doc.addEventListener("pointermove", move, true);
        doc.addEventListener("pointerup", up, true);
    });
}
function bindExactEditorDocument(doc) {
    if (!isLegacyPatchEditMode(currentSlide()))
        return;
    const docRoot = doc.documentElement;
    if (docRoot.dataset.ecsEditorEventsBound === "1") {
        paintLegacySelection(doc);
        return;
    }
    docRoot.dataset.ecsEditorEventsBound = "1";
    doc.querySelectorAll("[data-ecs-node-id]").forEach(el => {
        if (el.dataset.ecsBound === "1")
            return;
        el.dataset.ecsBound = "1";
    });
    paintLegacySelection(doc);
    doc.addEventListener("pointerdown", event => {
        if (event.button !== 0)
            return;
        const target = event.target?.closest?.("[data-ecs-node-id]");
        if (!target || target.getAttribute("data-ecs-node-id") !== legacyNodeSelection?.nodeId || target.isContentEditable)
            return;
        const origin = parseLegacyTranslate((target.ownerDocument.defaultView?.getComputedStyle(target).translate) || target.style.translate || "0px 0px");
        const startX = event.clientX, startY = event.clientY;
        let moved = false;
        const move = (moveEvent) => { const dx = moveEvent.clientX - startX, dy = moveEvent.clientY - startY; if (Math.abs(dx) + Math.abs(dy) < 3)
            return; moved = true; target.style.translate = `${origin.x + dx}px ${origin.y + dy}px`; target.dataset.ecsDragged = "1"; };
        const up = (upEvent) => { doc.removeEventListener("pointermove", move, true); doc.removeEventListener("pointerup", up, true); if (!moved)
            return; const dx = upEvent.clientX - startX, dy = upEvent.clientY - startY; const value = `${Math.round(origin.x + dx)}px ${Math.round(origin.y + dy)}px`; if (legacyNodeSelection)
            legacyNodeSelection.translate = value; upsertLegacyPatch("style", "translate", value); status("تم تحريك العنصر"); };
        doc.addEventListener("pointermove", move, true);
        doc.addEventListener("pointerup", up, true);
    }, true);
    doc.addEventListener("click", event => {
        const raw = event.target?.closest?.("[data-ecs-node-id]");
        if (!raw)
            return;
        event.preventDefault();
        event.stopPropagation();
        if (raw.dataset.ecsDragged === "1") {
            delete raw.dataset.ecsDragged;
            return;
        }
        const target = preferredLegacySelectionTarget(raw);
        if (target.getAttribute("data-ecs-node-id") === legacyNodeSelection?.nodeId) {
            paintLegacySelection(doc);
            return;
        }
        legacyNodeSelection = describeLegacyNode(target);
        paintLegacySelection(doc);
        renderLegacyInspectorOnly();
    }, true);
    doc.addEventListener("dblclick", event => {
        const raw = event.target?.closest?.("[data-ecs-node-id]");
        const target = raw ? preferredLegacySelectionTarget(raw) : null;
        if (!target || target.getAttribute("data-ecs-node-id") !== legacyNodeSelection?.nodeId || ['IMG', 'VIDEO', 'AUDIO', 'SOURCE', 'SVG', 'PATH'].includes(target.tagName))
            return;
        event.preventDefault();
        event.stopPropagation();
        target.contentEditable = "true";
        target.spellcheck = true;
        target.focus();
        const range = target.ownerDocument.createRange();
        range.selectNodeContents(target);
        range.collapse(false);
        const selection = target.ownerDocument.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        target.addEventListener("blur", () => { target.contentEditable = "false"; const value = (target.textContent ?? "").trim(); if (legacyNodeSelection) {
            legacyNodeSelection.text = value;
            upsertLegacyPatch("text", undefined, value);
        } }, { once: true });
    }, true);
    doc.querySelectorAll("iframe").forEach(frame => {
        const attach = () => { try {
            if (frame.contentDocument) {
                bindExactEditorDocument(frame.contentDocument);
                renderLegacyInspectorOnly();
            }
        }
        catch { } };
        frame.addEventListener("load", attach, { once: true });
        window.setTimeout(attach, 0);
    });
}
function bindExactEditorFrame(frame) {
    if (!isLegacyPatchEditMode(currentSlide()))
        return;
    const attach = () => { try {
        if (frame.contentDocument) {
            bindExactEditorDocument(frame.contentDocument);
            renderLegacyInspectorOnly();
        }
    }
    catch { } };
    if (frame.dataset.ecsEditorFrameBound !== "1") {
        frame.dataset.ecsEditorFrameBound = "1";
        frame.addEventListener("load", attach);
    }
    window.setTimeout(attach, 0);
}
function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}
const WEB_MEDIA_MAX_BYTES = 64 * 1024 * 1024;
function assertWebMediaBudget(file) {
    if (!isDesktopRuntime() && file.size > WEB_MEDIA_MAX_BYTES)
        throw new Error("في Web Preview الحد الآمن للملف الواحد 64MB. استخدم نسخة Desktop للميديا الكبيرة.");
}
function runtimeAssetFromNative(picked, kind) {
    const id = makeId("asset");
    const runtimeUrl = nativeFileUrl(picked.nativePath);
    if (!runtimeUrl)
        throw new Error("تعذر إنشاء رابط Native للميديا");
    return { id, kind, fileName: picked.fileName, mimeType: picked.mimeType, sourcePath: picked.fileName, embedded: false, runtimeUrl, nativeCachePath: picked.nativePath };
}
async function probeMediaDurationUrl(url, kind) {
    return new Promise((resolve) => { const media = document.createElement(kind); const done = (v) => { media.removeAttribute("src"); resolve(v); }; media.preload = "metadata"; media.onloadedmetadata = () => done(Number.isFinite(media.duration) ? Math.round(media.duration * 1000) : undefined); media.onerror = () => done(undefined); media.src = url; });
}
async function pickNativeAsset(kind) {
    const picked = await pickNativeMediaAsset(kind);
    if (!picked)
        return null;
    const asset = runtimeAssetFromNative(picked, kind);
    if (kind === "image")
        await new Promise((resolve) => { const image = new Image(); image.onload = () => { asset.width = image.naturalWidth; asset.height = image.naturalHeight; resolve(); }; image.onerror = () => resolve(); image.src = asset.runtimeUrl; });
    else
        asset.durationMs = await probeMediaDurationUrl(asset.runtimeUrl, kind);
    return asset;
}
async function addImageNative() { const asset = await pickNativeAsset("image"); if (!asset)
    return; dispatch({ type: "asset.add", asset }); const maxW = 620, ratio = (asset.height ?? 360) / Math.max(1, asset.width ?? 560), width = Math.min(maxW, asset.width ?? maxW), height = Math.min(480, width * ratio); const element = makeImageElement(asset.id, width, height); element.zIndex = Math.max(0, ...currentSlide().elements.map(e => e.zIndex)) + 1; dispatch({ type: "element.add", slideId: activeSlideId, element }); setSelection(element.id); render(); status("تمت إضافة الصورة Native بدون Base64"); }
async function addMediaNative(kind) { const asset = await pickNativeAsset(kind); if (!asset)
    return; dispatch({ type: "asset.add", asset }); const element = kind === "video" ? makeVideoElement(asset.id) : makeAudioElement(asset.id); element.zIndex = Math.max(0, ...currentSlide().elements.map(e => e.zIndex)) + 1; dispatch({ type: "element.add", slideId: activeSlideId, element }); setSelection(element.id); render(); status(kind === "video" ? "تمت إضافة الفيديو Native" : "تمت إضافة الصوت Native"); }
async function setBackgroundNative(kind) { const asset = await pickNativeAsset(kind); if (!asset)
    return; clearSelection(); dispatch({ type: "batch", commands: [{ type: "asset.add", asset }, { type: "slide.setBackground", slideId: activeSlideId, background: { type: kind, assetId: asset.id } }] }); status("تم تعيين الخلفية Native"); }
async function setVoiceOverNative() { const asset = await pickNativeAsset("audio"); if (!asset)
    return; clearSelection(); dispatch({ type: "batch", commands: [{ type: "asset.add", asset }, { type: "slide.setVoiceOver", slideId: activeSlideId, voiceOver: { assetId: asset.id, autoplay: true, loop: false, startAt: 0, timelineStartMs: 0, volume: 1, fadeInMs: 0, fadeOutMs: 0 } }] }); status("تم ربط التعليق الصوتي Native"); }
async function probeMediaDuration(file, kind) {
    return await new Promise((resolve) => {
        const media = document.createElement(kind);
        const url = URL.createObjectURL(file);
        const done = (value) => { URL.revokeObjectURL(url); resolve(value); };
        media.preload = "metadata";
        media.onloadedmetadata = () => done(Number.isFinite(media.duration) ? Math.round(media.duration * 1000) : undefined);
        media.onerror = () => done(undefined);
        media.src = url;
    });
}
async function analyzeAudioWaveform(file) {
    // Web Preview only: decoding large compressed audio duplicates the whole file as
    // ArrayBuffer + decoded PCM. Skip waveform above 24 MiB to keep peak memory bounded.
    if (file.size > 24 * 1024 * 1024)
        return undefined;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx)
            return undefined;
        const ctx = new Ctx();
        const buffer = await ctx.decodeAudioData((await file.arrayBuffer()).slice(0));
        const data = buffer.getChannelData(0);
        const bars = 96;
        const step = Math.max(1, Math.floor(data.length / bars));
        const waveform = Array.from({ length: bars }, (_, i) => {
            const from = i * step, to = Math.min(data.length, from + step);
            let peak = 0;
            for (let j = from; j < to; j++)
                peak = Math.max(peak, Math.abs(data[j] ?? 0));
            return Number(Math.min(1, peak).toFixed(4));
        });
        await ctx.close().catch(() => { });
        return waveform;
    }
    catch {
        return undefined;
    }
}
async function mediaAssetMetadata(file, kind) {
    const [durationMs, waveform] = await Promise.all([
        probeMediaDuration(file, kind),
        kind === "audio" ? analyzeAudioWaveform(file) : Promise.resolve(undefined)
    ]);
    return { durationMs, waveform };
}
async function addImage(file) {
    assertWebMediaBudget(file);
    const dataUrl = await fileToDataUrl(file);
    const dims = await new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () => resolve({ width: 560, height: 360 });
        image.src = dataUrl;
    });
    const assetId = makeId("asset");
    const asset = { id: assetId, kind: "image", fileName: file.name, mimeType: file.type, embedded: true, dataUrl, runtimeUrl: createTransientAssetUrl(assetId, file), width: dims.width, height: dims.height };
    dispatch({ type: "asset.add", asset });
    const maxW = 620;
    const ratio = dims.height / Math.max(1, dims.width);
    const width = Math.min(maxW, dims.width || maxW);
    const height = Math.min(480, width * ratio || 360);
    const element = makeImageElement(assetId, width, height);
    element.zIndex = Math.max(0, ...currentSlide().elements.map((e) => e.zIndex)) + 1;
    paletteOpen = false;
    dispatch({ type: "element.add", slideId: activeSlideId, element });
    setSelection(element.id);
    render();
    status("تمت إضافة الصورة");
}
async function addMediaAsset(file, kind) {
    assertWebMediaBudget(file);
    // Run metadata first, then DataURL creation. Parallel execution doubled peak RAM.
    const meta = await mediaAssetMetadata(file, kind);
    const dataUrl = await fileToDataUrl(file);
    const assetId = makeId("asset");
    const asset = { id: assetId, kind, fileName: file.name, mimeType: file.type, embedded: true, dataUrl, runtimeUrl: createTransientAssetUrl(assetId, file), durationMs: meta.durationMs, waveform: meta.waveform };
    dispatch({ type: "asset.add", asset });
    const element = kind === "video" ? makeVideoElement(assetId) : makeAudioElement(assetId);
    element.zIndex = Math.max(0, ...currentSlide().elements.map((e) => e.zIndex)) + 1;
    paletteOpen = false;
    dispatch({ type: "element.add", slideId: activeSlideId, element });
    setSelection(element.id);
    render();
    status(kind === "video" ? "تمت إضافة الفيديو" : "تمت إضافة الصوت");
}
async function setBackgroundMedia(file, kind) {
    assertWebMediaBudget(file);
    const dataUrl = await fileToDataUrl(file);
    const meta = kind === "video" ? await mediaAssetMetadata(file, "video") : { durationMs: undefined, waveform: undefined };
    const assetId = makeId("asset");
    const asset = { id: assetId, kind, fileName: file.name, mimeType: file.type, embedded: true, dataUrl, runtimeUrl: createTransientAssetUrl(assetId, file), durationMs: meta.durationMs };
    clearSelection();
    dispatch({ type: "batch", commands: [{ type: "asset.add", asset }, { type: "slide.setBackground", slideId: activeSlideId, background: { type: kind, assetId } }] });
    status(kind === "image" ? "تم تعيين صورة الخلفية" : "تم تعيين فيديو الخلفية");
}
async function setVoiceOver(file) {
    assertWebMediaBudget(file);
    // Sequence decode/metadata and Base64 conversion to avoid simultaneous large buffers.
    const meta = await mediaAssetMetadata(file, "audio");
    const dataUrl = await fileToDataUrl(file);
    const assetId = makeId("asset");
    const asset = { id: assetId, kind: "audio", fileName: file.name, mimeType: file.type, embedded: true, dataUrl, runtimeUrl: createTransientAssetUrl(assetId, file), durationMs: meta.durationMs, waveform: meta.waveform };
    clearSelection();
    dispatch({ type: "batch", commands: [{ type: "asset.add", asset }, { type: "slide.setVoiceOver", slideId: activeSlideId, voiceOver: { assetId, autoplay: true, loop: false, startAt: 0, timelineStartMs: 0, volume: 1, fadeInMs: 0, fadeOutMs: 0 } }] });
    status("تم ربط الـتعليق صوتي بالشريحة");
}
function preparePreviewMedia(scope) {
    const voice = scope.querySelector(".slide-voiceover");
    const voiceIsActive = () => !!voice && !voice.paused && !voice.ended;
    scope.querySelectorAll("video[data-start],audio[data-start]").forEach((media) => {
        const start = Number(media.dataset.start || 0);
        const end = media.dataset.end ? Number(media.dataset.end) : undefined;
        const baseVolume = Math.max(0, Math.min(1, Number(media.dataset.volume || 1)));
        const timelineStart = Math.max(0, Number(media.dataset.timelineStart || 0));
        const autoplay = media.dataset.autoplay === "true";
        const fadeInMs = Math.max(0, Number(media.dataset.fadeIn || 0));
        const fadeOutMs = Math.max(0, Number(media.dataset.fadeOut || 0));
        const duck = media.dataset.duck === "true";
        const playbackRate = Math.max(.25, Math.min(4, Number(media.dataset.playbackRate || 1)));
        media.playbackRate = playbackRate;
        const envelope = { startAt: start, endAt: end, timelineStartMs: timelineStart, fadeInMs, fadeOutMs };
        const applyMix = () => {
            const gain = normalizedEnvelopeGain(media.currentTime, envelope);
            const duckGain = duck && voiceIsActive() ? .35 : 1;
            media.volume = Math.max(0, Math.min(1, baseVolume * gain * duckGain));
            if (media instanceof HTMLVideoElement)
                media.style.opacity = String(Math.max(.08, gain));
        };
        const seek = () => { if (start > 0 && Number.isFinite(media.duration))
            media.currentTime = Math.min(start, Math.max(0, media.duration - .05)); applyMix(); };
        if (media.readyState >= 1)
            seek();
        else
            media.addEventListener("loadedmetadata", seek, { once: true });
        if (autoplay)
            window.setTimeout(() => { seek(); void media.play().catch(() => { }); }, timelineStart);
        media.addEventListener("timeupdate", () => {
            applyMix();
            if (end != null && Number.isFinite(end) && media.currentTime >= end) {
                if (media.loop) {
                    media.currentTime = start;
                    void media.play().catch(() => { });
                }
                else {
                    media.pause();
                    media.currentTime = start;
                    applyMix();
                }
            }
        });
        media.addEventListener("play", applyMix);
        media.addEventListener("pause", applyMix);
        voice?.addEventListener("play", applyMix);
        voice?.addEventListener("pause", applyMix);
        voice?.addEventListener("ended", applyMix);
    });
}
function copySelected() {
    const element = selectedElement();
    if (element) {
        studioClipboard = { kind: "element", payload: portableElement(currentProject(), activeSlideId, element.id) };
        status("تم نسخ العنصر — افتح أي مشروع والصقه");
        return;
    }
    if (activeSlideId) {
        studioClipboard = { kind: "slide", payload: portableSlide(currentProject(), activeSlideId) };
        status("تم نسخ الشريحة — يمكن لصقها داخل مشروع آخر");
    }
}
function copySlide(slideId = activeSlideId) {
    studioClipboard = { kind: "slide", payload: portableSlide(currentProject(), slideId) };
    status("تم نسخ الشريحة");
}
function copyElement(elementId = selectedElementId) {
    if (!elementId)
        return;
    studioClipboard = { kind: "element", payload: portableElement(currentProject(), activeSlideId, elementId) };
    status("تم نسخ العنصر");
}
function pasteClipboard() {
    if (!studioClipboard)
        return status("الحافظة فارغة");
    if (studioClipboard.kind === "slide") {
        const materialized = materializePortableSlide(studioClipboard.payload);
        const index = Math.max(0, currentProject().slides.findIndex((s) => s.id === activeSlideId) + 1);
        activeSlideId = materialized.slide.id;
        clearSelection();
        dispatch({ type: "batch", commands: [
                ...materialized.assets.map((asset) => ({ type: "asset.add", asset })),
                ...(materialized.master ? [{ type: "master.add", master: materialized.master }] : []),
                { type: "slide.add", slide: materialized.slide, index }
            ] });
        status("تم لصق الشريحة");
        return;
    }
    const materialized = materializePortableElement(studioClipboard.payload);
    materialized.element.zIndex = Math.max(0, ...currentSlide().elements.map((e) => e.zIndex)) + 1;
    clearSelection();
    dispatch({ type: "batch", commands: [
            ...materialized.assets.map((asset) => ({ type: "asset.add", asset })),
            { type: "element.add", slideId: activeSlideId, element: materialized.element }
        ] });
    setSelection(materialized.element.id);
    render();
    status("تم لصق العنصر");
}
async function parseProjectFile(file) {
    const result = parseProjectText(await file.text());
    return result.project;
}
async function prepareMerge(files) {
    const entries = [];
    const errors = [];
    for (const file of files) {
        try {
            const project = await parseProjectFile(file);
            entries.push({ fileName: file.name, project, selected: new Set(project.slides.map((slide) => slide.id)) });
        }
        catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
    }
    if (entries.length) {
        // Add, do not discard existing picks when user adds more files.
        mergeEntries = [...mergeEntries, ...entries];
        projectHubOpen = true;
        paletteOpen = false;
        render();
    }
    if (errors.length)
        alert(`بعض الملفات لم تُفتح:\n${errors.join("\n")}`);
}
function selectedMergeSources() {
    return mergeEntries.map((entry) => ({ project: entry.project, slideIds: entry.project.slides.filter((slide) => entry.selected.has(slide.id)).map((slide) => slide.id) })).filter((entry) => entry.slideIds.length);
}
function mergeAppend() {
    const sources = selectedMergeSources();
    if (!sources.length)
        return status("حدد شريحة واحدة على الأقل");
    const commands = [];
    const importedFrom = [];
    let insertIndex = currentProject().slides.findIndex((s) => s.id === activeSlideId) + 1;
    let lastSlideId = activeSlideId;
    for (const source of sources) {
        importedFrom.push(source.project.title || source.project.id);
        for (const slideId of source.slideIds) {
            const materialized = materializePortableSlide(portableSlide(source.project, slideId));
            for (const asset of materialized.assets)
                commands.push({ type: "asset.add", asset });
            if (materialized.master)
                commands.push({ type: "master.add", master: materialized.master });
            commands.push({ type: "slide.add", slide: materialized.slide, index: insertIndex++ });
            lastSlideId = materialized.slide.id;
        }
    }
    commands.push({ type: "project.addImportedFrom", sources: importedFrom });
    activeSlideId = lastSlideId;
    clearSelection();
    mergeEntries = [];
    projectHubOpen = false;
    dispatch({ type: "batch", commands });
    status(`تمت إضافة ${sources.reduce((n, s) => n + s.slideIds.length, 0)} شريحة للمشروع الحالي`);
}
function mergeNew() {
    const sources = selectedMergeSources();
    if (!sources.length)
        return status("حدد شريحة واحدة على الأقل");
    const title = `مشروع مدمج — ${sources.map((source) => source.project.title).join(" + ")}`;
    const project = mergeProjectsAsNew(sources, title);
    activeSlideId = project.slides[0]?.id ?? "";
    clearSelection();
    mergeEntries = [];
    projectHubOpen = false;
    replaceProjectState(project);
    status(`تم إنشاء مشروع جديد من ${project.slides.length} شريحة`);
}
async function applyImportedPackage(result, sourceLabel = "Native ZIP") {
    nativeProjectGrantId = null;
    const { project, report } = result;
    activeSlideId = project.slides[0]?.id ?? "";
    clearSelection();
    projectHubOpen = false;
    paletteOpen = false;
    smartDesignOpen = false;
    fidelityOpen = false;
    legacyEditableOverrides.clear();
    legacyNodeSelection = null;
    replaceProjectState(project);
    status(`${sourceLabel}: ${report.slidesImported} شريحة · ${report.assetsLinked} وسائط`);
    const unresolved = report.unresolvedReferences.length ? `\n• مراجع غير محلولة: ${report.unresolvedReferences.length}` : "";
    window.setTimeout(() => alert(`تم استيراد الباكدج بنجاح.\n\n• Modules: ${report.modulesImported}\n• Slides: ${report.slidesImported}\n• Exact 1:1 references: ${report.exactReferences}/${report.slidesImported}\n• Assets مرتبطة: ${report.assetsLinked}\n• صور: ${report.imageAssets}\n• فيديو: ${report.videoAssets}\n• صوت: ${report.audioAssets}${unresolved}\n\nZIP Diagnostics:\n• Entries: ${report.diagnostics.centralDirectoryEntries}\n• Files: ${report.diagnostics.filesIndexed}\n• Uncompressed: ${report.diagnostics.totalUncompressedMB} MB\n\n${report.warnings.length ? `ملاحظات:\n- ${report.warnings.join("\n- ")}` : ""}`), 80);
}
async function importFullPackageNative() {
    packageImportBusy = true;
    projectHubOpen = false;
    paletteOpen = false;
    render();
    let archive;
    try {
        const picked = await pickNativeImportFile("zip");
        if (!picked)
            return;
        status(`جاري فهرسة ${picked.fileName} من القرص...`);
        archive = await NativeZipArchive.fromGrant(picked.grantId);
        await applyImportedPackage(await importPackageArchive(archive, picked.fileName), "استيراد Native");
    }
    catch (error) {
        alert(`تعذر Import الـZIP من محرك سطح المكتب:\n${error instanceof Error ? error.message : String(error)}`);
    }
    finally {
        if (archive)
            await archive.release().catch(() => { });
        packageImportBusy = false;
        render();
    }
}
async function importLegacyHtmlNative() {
    nativeProjectGrantId = null;
    try {
        const picked = await pickNativeImportFile("html");
        if (!picked)
            return;
        const html = await readNativeGrantedText(picked.grantId);
        const { project, report } = importLegacyStandaloneHtml(html, picked.fileName);
        activeSlideId = project.slides[0]?.id ?? "";
        clearSelection();
        projectHubOpen = false;
        paletteOpen = false;
        smartDesignOpen = false;
        fidelityOpen = false;
        legacyEditableOverrides.clear();
        legacyNodeSelection = null;
        replaceProjectState(project);
        status(`تم الاستيراد Native: ${report.slidesImported} شريحة`);
    }
    catch (error) {
        alert(`تعذر Import الـHTML من محرك سطح المكتب:\n${error instanceof Error ? error.message : String(error)}`);
    }
}
async function importFullPackage(file) {
    nativeProjectGrantId = null;
    packageImportBusy = true;
    projectHubOpen = false;
    paletteOpen = false;
    render();
    try {
        const { project, report } = await importPackageZip(file);
        activeSlideId = project.slides[0]?.id ?? "";
        clearSelection();
        projectHubOpen = false;
        paletteOpen = false;
        smartDesignOpen = false;
        fidelityOpen = false;
        legacyEditableOverrides.clear();
        legacyNodeSelection = null;
        replaceProjectState(project);
        status(`Package Import: ${report.slidesImported} شريحة · ${report.assetsLinked} Asset`);
        const unresolved = report.unresolvedReferences.length ? `\n• مراجع غير محلولة: ${report.unresolvedReferences.length}` : "";
        window.setTimeout(() => alert(`تم استيراد الباكدج بنجاح.\n\n• Modules: ${report.modulesImported}\n• Slides: ${report.slidesImported}\n• Exact 1:1 references: ${report.exactReferences}/${report.slidesImported}\n• Exact failures: ${report.exactReferenceFailures}\n• Assets مرتبطة: ${report.assetsLinked}\n• صور: ${report.imageAssets}\n• فيديو: ${report.videoAssets}\n• صوت: ${report.audioAssets}${unresolved}\n\nZIP Diagnostics:\n• Entries: ${report.diagnostics.centralDirectoryEntries}\n• Files: ${report.diagnostics.filesIndexed}\n• Uncompressed: ${report.diagnostics.totalUncompressedMB} MB\n• Compression: ${report.diagnostics.compressionMethods.join(", ") || "Store"}\n• UTF-8 names without flag: ${report.diagnostics.utf8UnflaggedNames}\n\n${report.warnings.length ? `ملاحظات:\n- ${report.warnings.join("\n- ")}` : ""}`), 80);
    }
    catch (error) {
        alert(`تعذر Import الـZIP:\n${error instanceof Error ? error.message : String(error)}`);
    }
    finally {
        packageImportBusy = false;
        render();
    }
}
async function importLegacyHtml(file) {
    nativeProjectGrantId = null;
    try {
        const { project, report } = importLegacyStandaloneHtml(await file.text(), file.name);
        activeSlideId = project.slides[0]?.id ?? "";
        clearSelection();
        projectHubOpen = false;
        paletteOpen = false;
        smartDesignOpen = false;
        fidelityOpen = false;
        legacyEditableOverrides.clear();
        legacyNodeSelection = null;
        replaceProjectState(project);
        status(`تم الاستيراد: ${report.slidesImported} شريحة · تحليل ${report.resolverTier === "fast" ? "سريع" : report.resolverTier === "extended" ? "موسع" : "عميق"} ${report.resolverConfidence ?? ""}%`);
        if (report.warnings.length)
            window.setTimeout(() => alert(`تم الاستيراد بنجاح.\n\nStructured conversion:\n• أسئلة: ${report.structuredQuestions}\n• قراءة: ${report.structuredReadings}\n• مقارنات: ${report.structuredComparisons}\n• صور مدمجة: ${report.embeddedImages}\n\nملاحظات:\n- ${report.warnings.join("\n- ")}`), 60);
    }
    catch (error) {
        alert(`تعذر Import الـHTML:\n${error instanceof Error ? error.message : String(error)}`);
    }
}
const AUTOSAVE_DB = "ecs-studio-autosave-v1";
function autosaveDb() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(AUTOSAVE_DB, 3);
        request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains("snapshots"))
            db.createObjectStore("snapshots"); if (!db.objectStoreNames.contains("slideDrafts"))
            db.createObjectStore("slideDrafts"); if (!db.objectStoreNames.contains("recoveryBaseline"))
            db.createObjectStore("recoveryBaseline"); if (!db.objectStoreNames.contains("recoveryJournal"))
            db.createObjectStore("recoveryJournal", { autoIncrement: true }); };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}
async function writeWebSlideDraft(projectId, slide) {
    const db = await autosaveDb();
    await new Promise((resolve, reject) => { const tx = db.transaction("slideDrafts", "readwrite"); tx.objectStore("slideDrafts").put({ projectId, slideId: slide.id, slide: structuredClone(slide), savedAt: new Date().toISOString() }, `${projectId}:${slide.id}`); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
}
async function readWebSlideDrafts(projectId) {
    const db = await autosaveDb();
    const records = await new Promise((resolve, reject) => { const tx = db.transaction("slideDrafts", "readonly"), req = tx.objectStore("slideDrafts").getAll(); tx.oncomplete = () => resolve((req.result ?? []).filter((item) => item?.projectId === projectId && item?.slideId && item?.slide && item?.savedAt)); tx.onerror = () => reject(tx.error); });
    db.close();
    return records;
}
async function restoreWebSlideDrafts(project) {
    try {
        const records = await readWebSlideDrafts(project.id);
        if (!records.length)
            return project;
        const projectTime = Date.parse(project.metadata.updatedAt || "") || 0;
        const newer = records.filter(record => (Date.parse(record.savedAt) || 0) > projectTime && project.slides.some(slide => slide.id === record.slideId));
        if (!newer.length)
            return project;
        if (!confirm(`يوجد ${newer.length} شريحة محفوظة محليًا بزر «حفظ الشريحة» بعد آخر حفظ للمشروع. هل تريد استعادتها؟`))
            return project;
        const copy = structuredClone(project);
        for (const record of newer) {
            const index = copy.slides.findIndex(slide => slide.id === record.slideId);
            if (index >= 0)
                copy.slides[index] = structuredClone(record.slide);
        }
        copy.metadata.updatedAt = new Date().toISOString();
        status(`تمت استعادة ${newer.length} مسودة شريحة محفوظة`);
        return copy;
    }
    catch (error) {
        console.warn("Slide draft restore failed", error);
        return project;
    }
}
/**
 * Web Preview recovery mirrors the native baseline+journal model. The previous
 * implementation wrote the complete project to IndexedDB after every quiet
 * command burst; large Exact HTML projects caused browser-wide structured
 * clones and eventually Chrome OOM. The full project is now written only when
 * a baseline is intentionally reset, while normal edits append small commands.
 */
async function resetWebRecoveryBaseline(project) {
    const db = await autosaveDb();
    await new Promise((resolve, reject) => { const tx = db.transaction(["recoveryBaseline", "recoveryJournal"], "readwrite"); tx.objectStore("recoveryBaseline").put(project, "latest"); tx.objectStore("recoveryJournal").clear(); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
    webRecoveryBaselineReady = true;
    webRecoveryJournalCount = 0;
    webRecoveryCommandBuffer = [];
    window.clearTimeout(webRecoveryFlushTimer);
    setAutosaveMark("● نقطة الاسترجاع محدثة", true);
}
function queueWebRecoveryCommand(command) {
    webRecoveryCommandBuffer.push(command);
    setAutosaveMark("● حفظ آمن…");
    window.clearTimeout(webRecoveryFlushTimer);
    webRecoveryFlushTimer = window.setTimeout(() => void flushWebRecovery(), 1200);
}
async function flushWebRecovery() {
    if (isDesktopRuntime() || !webRecoveryCommandBuffer.length)
        return;
    if (!webRecoveryBaselineReady) {
        try {
            await resetWebRecoveryBaseline(currentProject());
            return;
        }
        catch {
            setAutosaveMark("الحماية التلقائية غير متاحة");
            return;
        }
    }
    const queued = webRecoveryCommandBuffer.splice(0, webRecoveryCommandBuffer.length);
    try {
        const db = await autosaveDb();
        await new Promise((resolve, reject) => { const tx = db.transaction("recoveryJournal", "readwrite"), store = tx.objectStore("recoveryJournal"); for (const command of queued)
            store.add(command); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
        db.close();
        webRecoveryJournalCount += queued.length;
        setAutosaveMark("● محفوظ آمنًا", true);
        // Bound replay cost and IndexedDB growth. Compaction is infrequent and done
        // only after hundreds of commands, never after each editor operation.
        if (webRecoveryJournalCount >= 300)
            await resetWebRecoveryBaseline(currentProject());
    }
    catch (error) {
        webRecoveryCommandBuffer.unshift(...queued);
        setAutosaveMark("تعذر حفظ الاسترجاع");
        console.warn("Web recovery journal failed", error);
    }
}
async function loadWebRecoveryCandidate() {
    if (recoveryChecked)
        return;
    recoveryChecked = true;
    try {
        const db = await autosaveDb();
        const result = await new Promise((resolve, reject) => { const tx = db.transaction(["recoveryBaseline", "recoveryJournal", "snapshots"], "readonly"); const baselineReq = tx.objectStore("recoveryBaseline").get("latest"), journalReq = tx.objectStore("recoveryJournal").getAll(), legacyReq = tx.objectStore("snapshots").get("latest"); tx.oncomplete = () => resolve({ baseline: baselineReq.result, journal: (journalReq.result ?? []), legacy: legacyReq.result }); tx.onerror = () => reject(tx.error); });
        db.close();
        if (result.baseline) {
            const recovered = migrateProjectData(result.baseline).project;
            for (const command of result.journal) {
                try {
                    applyCommandInPlace(recovered, command);
                }
                catch (error) {
                    console.warn("Web recovery journal stopped at invalid command", error);
                    break;
                }
            }
            recoveryProject = recovered;
            webRecoveryBaselineReady = true;
            webRecoveryJournalCount = result.journal.length;
            render();
            return;
        }
        // Backward compatibility with v1.15.3 and earlier Web Preview snapshots.
        if (result.legacy) {
            recoveryProject = migrateProjectData(result.legacy).project;
            render();
            return;
        }
        webRecoveryBaselineReady = false;
    }
    catch {
        webRecoveryBaselineReady = false;
    }
}
function setAutosaveMark(text, saved = false) { const mark = document.querySelector("#autosave-mark"); if (!mark)
    return; mark.textContent = text; mark.classList.toggle("saved", saved); }
function queueRecoveryCommand(command) {
    if (!isDesktopRuntime()) {
        queueWebRecoveryCommand(command);
        return;
    }
    if (!nativeRecoveryReady)
        return;
    recoveryCommandBuffer.push(structuredClone(command));
    setAutosaveMark("● حفظ آمن…");
    window.clearTimeout(recoveryFlushTimer);
    recoveryFlushTimer = window.setTimeout(() => void flushNativeRecovery(), 1200);
}
async function flushNativeRecovery() {
    if (!isDesktopRuntime() || !nativeRecoveryReady || !recoveryCommandBuffer.length)
        return;
    const queued = recoveryCommandBuffer.splice(0, recoveryCommandBuffer.length);
    try {
        await appendNativeRecoveryCommands(queued.map(command => JSON.stringify(command)));
        setAutosaveMark("● محفوظ آمنًا", true);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/Checkpoint|الحد|baseline/i.test(message)) {
            try {
                await resetNativeRecoveryBaseline(serializeProject(currentProject()));
                setAutosaveMark("● نقطة استرجاع جديدة", true);
                return;
            }
            catch { }
        }
        recoveryCommandBuffer.unshift(...queued);
        setAutosaveMark("تعذر حفظ الاسترجاع");
        console.warn("Native recovery flush failed", error);
    }
}
async function resetNativeRecoveryForProject(project = currentProject()) {
    if (!isDesktopRuntime())
        return;
    if (!document.documentElement.dataset.licenseSession)
        return;
    nativeRecoveryReady = false;
    recoveryCommandBuffer = [];
    window.clearTimeout(recoveryFlushTimer);
    try {
        await resetNativeRecoveryBaseline(serializeProject(project));
        nativeRecoveryReady = true;
        setAutosaveMark("● الاسترجاع الآمن جاهز", true);
    }
    catch (error) {
        setAutosaveMark("الاسترجاع الآمن غير متاح");
        console.warn("Recovery baseline failed", error);
    }
}
async function loadNativeRecoveryCandidate() {
    if (!isDesktopRuntime() || nativeRecoveryInitializing || recoveryChecked)
        return;
    nativeRecoveryInitializing = true;
    recoveryChecked = true;
    try {
        const result = await loadNativeRecovery();
        if (!result) {
            await resetNativeRecoveryForProject(currentProject());
            return;
        }
        let recovered = parseProjectText(result.baselineProjectJson).project;
        for (const batchText of result.commandBatchesJson) {
            try {
                const command = JSON.parse(batchText);
                recovered = applyCommand(recovered, command);
            }
            catch (error) {
                console.warn("Recovery journal stopped at invalid batch", error);
                break;
            }
        }
        recoveryProject = recovered;
        nativeRecoveryReady = false;
        render();
    }
    catch (error) {
        console.warn("Native recovery load failed", error);
        await resetNativeRecoveryForProject(currentProject());
    }
    finally {
        nativeRecoveryInitializing = false;
    }
}
async function dismissNativeRecovery() {
    recoveryProject = null;
    render();
    try {
        await clearNativeRecovery();
    }
    catch { }
    await resetNativeRecoveryForProject(currentProject());
}
function replaceProjectState(project) {
    pruneTransientAssetUrls(new Set(project.assets.map(asset => asset.id)));
    store.replace(project);
    resetSlideCheckpoints(project);
    if (isDesktopRuntime()) {
        void resetNativeRecoveryForProject(project);
        return;
    }
    void (async () => {
        const restored = await restoreWebSlideDrafts(project);
        if (restored !== project) {
            store.replace(restored);
            activeSlideId = restored.slides.some(slide => slide.id === activeSlideId) ? activeSlideId : (restored.slides[0]?.id ?? "");
            resetSlideCheckpoints(restored);
        }
        await resetWebRecoveryBaseline(store.get());
    })().catch(() => setAutosaveMark("الحماية التلقائية غير متاحة"));
}
let recoveryCheckpointTimer = 0;
function checkpointCurrentState(immediate = false) {
    const run = () => {
        recoveryCheckpointTimer = 0;
        if (isDesktopRuntime())
            void resetNativeRecoveryForProject(currentProject());
        else
            void resetWebRecoveryBaseline(currentProject()).catch(() => setAutosaveMark("الحماية التلقائية غير متاحة"));
    };
    window.clearTimeout(recoveryCheckpointTimer);
    if (immediate) {
        run();
        return;
    }
    // Undo/redo may be pressed repeatedly. Coalesce the expensive full recovery baseline
    // into one checkpoint after the user pauses instead of serializing the project per keypress.
    recoveryCheckpointTimer = window.setTimeout(run, 650);
}
function saveProject() {
    if (isDesktopRuntime()) {
        void saveProjectNative();
        return;
    }
    // Web preview is a development fallback only. Commercial desktop saves encrypted .ecsproj.
    const blob = new Blob([serializeProject(currentProject())], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentProject().title.replace(/[\/:*?"<>|]+/g, "_") || "project"}.ecs.json`;
    a.click();
    URL.revokeObjectURL(url);
    paletteOpen = false;
    checkpointAllSlides();
    status("تم حفظ المشروع بالكامل — وكل الشرائح أصبحت محفوظة");
}
async function saveProjectNative() {
    try {
        await flushNativeRecovery();
        const result = await saveNativeEcsProject(serializeProject(currentProject()), currentProject().title, nativeProjectGrantId);
        if (!result)
            return;
        nativeProjectGrantId = result.grantId;
        rememberRecentWorkspace("project", result.fileName, result.nativePath);
        await resetNativeRecoveryForProject(currentProject());
        paletteOpen = false;
        checkpointAllSlides();
        status(`تم حفظ المشروع بالكامل: ${result.fileName}`);
    }
    catch (error) {
        alert(`تعذر حفظ المشروع المشفر:\n${error instanceof Error ? error.message : String(error)}`);
    }
}
async function openProjectNative() {
    try {
        const opened = await openNativeEcsProject();
        if (!opened)
            return;
        const result = parseProjectText(opened.projectJson);
        const value = result.project;
        nativeProjectGrantId = opened.grantId;
        rememberRecentWorkspace("project", opened.fileName);
        activeSlideId = value.slides[0]?.id ?? "";
        clearSelection();
        paletteOpen = false;
        projectHubOpen = false;
        smartDesignOpen = false;
        mergeEntries = [];
        replaceProjectState(value);
        status(result.migrated ? `تم فتح ${opened.fileName} وترقية المشروع إلى schema v5` : `تم فتح ${opened.fileName}`);
    }
    catch (error) {
        alert(`تعذر فتح مشروع ECS المشفر:\n${error instanceof Error ? error.message : String(error)}`);
    }
}
async function openProject(file) {
    try {
        nativeProjectGrantId = null;
        const result = parseProjectText(await file.text());
        const value = result.project;
        activeSlideId = value.slides[0]?.id ?? "";
        clearSelection();
        paletteOpen = false;
        projectHubOpen = false;
        smartDesignOpen = false;
        mergeEntries = [];
        replaceProjectState(value);
        rememberRecentWorkspace("project", file.name);
        status(result.migrated ? `تم فتح المشروع وترقيته من schema v${result.fromVersion} إلى v5` : "تم فتح المشروع");
        if (result.warnings.length)
            window.setTimeout(() => alert(result.warnings.join("\n")), 80);
    }
    catch (error) {
        alert(`تعذر فتح المشروع: ${error instanceof Error ? error.message : String(error)}`);
    }
}
function newProject() {
    nativeProjectGrantId = null;
    if (!confirm("إنشاء مشروع جديد؟ سيتم فقد أي تعديلات غير محفوظة."))
        return;
    const project = makeProject("مشروع تعليمي جديد");
    activeSlideId = project.slides[0].id;
    clearSelection();
    paletteOpen = false;
    projectHubOpen = false;
    smartDesignOpen = false;
    mergeEntries = [];
    replaceProjectState(project);
    status("مشروع جديد جاهز");
}
function teacherRuntimeHost() {
    let host = document.querySelector("#teacher-runtime-host");
    if (!host) {
        host = document.createElement("div");
        host.id = "teacher-runtime-host";
        host.className = "teacher-runtime-host hidden";
        document.body.appendChild(host);
    }
    return host;
}
async function startTeacherMode(show) {
    try {
        if (isDesktopRuntime())
            await requireSecurityCapability("present");
        const runtimeShow = show ?? compilePublishedShow(currentProject()).show;
        teacherRuntimeController?.destroy();
        const host = teacherRuntimeHost();
        teacherRuntimeController = mountTeacherRuntime(host, runtimeShow, {
            startSlideId: show ? undefined : activeSlideId,
            onExit: () => { teacherRuntimeController = null; }
        });
        projectHubOpen = false;
        paletteOpen = false;
        advancedUiOpen = false;
    }
    catch (error) {
        alert(`تعذر بدء وضع التدريس:
${error instanceof Error ? error.message : String(error)}`);
    }
}
async function publishShow() {
    if (!isDesktopRuntime()) {
        alert("حفظ نسخة العرض المشفرة متاح داخل تطبيق سطح المكتب فقط.");
        return;
    }
    try {
        await requireSecurityCapability("present");
        const health = runProjectHealthCheck(currentProject());
        if (health.errors > 0 && !confirm(`يوجد ${health.errors} أخطاء في فحص المشروع. هل تريد متابعة إنشاء نسخة العرض رغم ذلك؟`))
            return;
        const publication = compilePublishedShow(currentProject());
        if (publication.warnings.length && !confirm(`يوجد ${publication.warnings.length} ملاحظات أثناء تجهيز العرض. هل تريد المتابعة؟\n\n${publication.warnings.slice(0, 6).join("\n")}`))
            return;
        const result = await publishNativeEcsShow(serializePublishedShow(publication.show), currentProject().title);
        if (!result)
            return;
        rememberRecentWorkspace("show", result.fileName, result.nativePath);
        advancedUiOpen = false;
        status(`تم حفظ نسخة العرض المشفرة: ${result.fileName}`);
    }
    catch (error) {
        alert(`تعذر حفظ نسخة العرض:
${error instanceof Error ? error.message : String(error)}`);
    }
}
async function openShow() {
    if (!isDesktopRuntime()) {
        alert("فتح ملفات العرض المشفرة متاح داخل تطبيق سطح المكتب فقط.");
        return;
    }
    try {
        await requireSecurityCapability("present");
        const opened = await openNativeEcsShow();
        if (!opened)
            return;
        const show = parsePublishedShowText(opened.showJson);
        rememberRecentWorkspace("show", opened.fileName);
        await startTeacherMode(show);
        status(`وضع التدريس: ${opened.fileName}`);
    }
    catch (error) {
        alert(`تعذر فتح العرض:
${error instanceof Error ? error.message : String(error)}`);
    }
}
function preview() {
    const slide = currentSlide();
    if (!slide)
        return;
    const overlay = document.querySelector("#preview-overlay");
    const stage = document.querySelector("#preview-stage");
    stage.style.background = backgroundCss(slide);
    stage.className = `preview-stage transition-${slide.transition?.type ?? "fade"}`;
    stage.style.setProperty("--transition-duration", `${slide.transition?.durationMs ?? 350}ms`);
    stage.innerHTML = `${backgroundMediaHtml(slide, true)}${masterLayerHtml(slide)}${slide.elements.map((e) => elementHtml(e, false, true)).join("")}${voiceOverHtml(slide, true)}<div class="preview-time-badge">${(slideDuration(slide) / 1000).toFixed(1)}s</div>`;
    window.setTimeout(() => preparePreviewMedia(stage), 0);
    overlay.classList.remove("hidden");
    window.clearTimeout(previewEndTimer);
    previewEndTimer = window.setTimeout(() => stage.classList.add("preview-finished"), slideDuration(slide));
    paletteOpen = false;
}
function setTextAlign(align) {
    const element = selectedElement();
    if (!element || element.type !== "text")
        return;
    dispatch({ type: "text.setAlign", slideId: activeSlideId, elementId: element.id, align });
}
function setImageFit(fit) {
    const element = selectedElement();
    if (!element || element.type !== "image")
        return;
    dispatch({ type: "image.setFit", slideId: activeSlideId, elementId: element.id, fit });
}
function alignSelection(mode) {
    const ids = [...selectedElementIds];
    const commands = alignCommands(currentSlide(), ids, mode);
    if (!commands.length)
        return status("حدد عنصرين على الأقل للمحاذاة");
    dispatch({ type: "batch", commands });
    status("تمت محاذاة العناصر");
}
function distributeSelection(mode) {
    const commands = distributeCommands(currentSlide(), [...selectedElementIds], mode);
    if (!commands.length)
        return status("حدد 3 عناصر على الأقل للتوزيع");
    dispatch({ type: "batch", commands });
    status("تم توزيع العناصر بالتساوي");
}
function groupSelection() {
    const ids = [...selectedElementIds];
    if (ids.length < 2)
        return status("حدد عنصرين على الأقل للتجميع");
    const groupId = makeId("group");
    const commands = groupCommands(currentSlide(), ids, groupId);
    if (!commands.length)
        return;
    dispatch({ type: "batch", commands });
    status("تم تجميع العناصر — تحريك واحد يحرك المجموعة");
}
function ungroupSelection() {
    const commands = ungroupCommands(currentSlide(), [...selectedElementIds]);
    if (!commands.length)
        return status("العناصر المحددة ليست داخل Group");
    dispatch({ type: "batch", commands });
    status("تم فك التجميع");
}
function deleteSelection() {
    const ids = [...selectedElementIds];
    if (!ids.length)
        return;
    dispatch({ type: "batch", commands: ids.map(elementId => ({ type: "element.delete", slideId: activeSlideId, elementId })) });
    clearSelection();
    status(`تم حذف ${ids.length} عنصر`);
}
function refreshViewportUi() {
    const shell = document.querySelector("#canvas-shell");
    if (shell)
        shell.style.transform = `translate(${panX}px,${panY}px) scale(${zoomLevel})`;
    document.querySelectorAll('[data-action="zoom-fit"]').forEach(button => button.textContent = `${Math.round(zoomLevel * 100)}%`);
}
function zoomBy(delta) { zoomLevel = Math.max(.35, Math.min(2.5, Math.round((zoomLevel + delta) * 20) / 20)); refreshViewportUi(); }
function zoomFit() { zoomLevel = 1; panX = 0; panY = 0; refreshViewportUi(); }
function applyThemePresetById(id) {
    const preset = themePresets.find(item => item.id === id);
    if (!preset)
        return;
    dispatch({ type: "project.setTheme", theme: cloneTheme(preset.theme), restyle: true });
    status(`تم تطبيق ${preset.name} على المشروع — Undo متاح`);
}
function updateThemeToken(kind, key, value) {
    const theme = cloneTheme(currentProject().theme);
    if (kind === "color" && (key in theme.colors))
        theme.colors[key] = value;
    if (kind === "font" && (key in theme.typography))
        theme.typography[key] = value;
    dispatch({ type: "project.setTheme", theme, restyle: false });
}
function createMasterAction(backgroundOnly = false) {
    const ids = backgroundOnly ? [] : [...selectedElementIds];
    if (!backgroundOnly && !ids.length && !confirm("لا يوجد تحديد. هل تريد إنشاء Master من خلفية الشريحة فقط؟"))
        return;
    const name = prompt("اسم الـMaster", `Master ${currentProject().masters.length + 1}`)?.trim();
    if (!name)
        return;
    try {
        const master = createMasterFromSelection(currentProject(), activeSlideId, ids, name, true);
        const commands = [{ type: "master.add", master }, ...ids.map(elementId => ({ type: "element.delete", slideId: activeSlideId, elementId })), { type: "slide.setMaster", slideId: activeSlideId, masterId: master.id, inheritBackground: true }];
        dispatch({ type: "batch", commands });
        clearSelection();
        identityTab = "masters";
        status("تمت ترقية التحديد إلى Master وتطبيقه — Undo واحد متاح");
    }
    catch (error) {
        alert(error instanceof Error ? error.message : String(error));
    }
}
function saveSelectionAsComponent() {
    const ids = [...selectedElementIds];
    if (!ids.length)
        return status("حدد عنصرًا أو أكثر أولًا");
    const name = prompt("اسم الـComponent", `Component ${currentProject().components.length + 1}`)?.trim();
    if (!name)
        return;
    try {
        const component = createReusableComponent(currentProject(), activeSlideId, ids, name, "custom");
        dispatch({ type: "component.add", component });
        status("تم حفظ التحديد كمكوّن قابل لإعادة الاستخدام");
    }
    catch (error) {
        alert(error instanceof Error ? error.message : String(error));
    }
}
function insertComponent(componentId) {
    const component = currentProject().components.find(item => item.id === componentId);
    if (!component)
        return;
    const x = Math.max(40, (currentProject().canvas.width - component.bounds.width) / 2), y = Math.max(40, (currentProject().canvas.height - component.bounds.height) / 2);
    const commands = instantiateComponentCommands(currentProject(), activeSlideId, component, x, y);
    if (!commands.length)
        return;
    dispatch({ type: "batch", commands });
    identityCenterOpen = false;
    clearSelection();
    const added = commands.filter(c => c.type === "element.add").map(c => c.element.id);
    for (const id of added)
        selectedElementIds.add(id);
    selectedElementId = added[0] ?? null;
    render();
    status(`تم إدراج ${component.name}`);
}
function exportComponent(componentId) {
    const component = currentProject().components.find(item => item.id === componentId);
    if (!component)
        return;
    const blob = new Blob([componentPortableJson(component)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${component.name.replace(/[\\/:*?"<>|]+/g, "_") || "component"}.ecscomp.json`;
    a.click();
    URL.revokeObjectURL(url);
    status("تم تصدير الـComponent");
}
async function importComponentFile(file) {
    try {
        const component = parsePortableComponent(await file.text());
        dispatch({ type: "component.add", component });
        identityCenterOpen = true;
        identityTab = "components";
        status(`تم استيراد ${component.name}`);
    }
    catch (error) {
        alert(`تعذر استيراد الـComponent: ${error instanceof Error ? error.message : String(error)}`);
    }
}
function explodeSelectedBulletList() {
    const slide = currentSlide(), element = selectedElement();
    if (!slide || element?.type !== "bulletList")
        return;
    const count = Math.max(1, element.items.length), gap = Math.max(8, element.gap), rowHeight = Math.max(42, (element.rect.height - gap * (count - 1)) / count);
    const commands = [];
    const ids = [];
    element.items.forEach((item, index) => {
        const text = makeTextElement(`${listMarker(element.bulletStyle, index)} ${item}`);
        ids.push(text.id);
        text.name = `نقطة ${index + 1}`;
        text.rect = { x: element.rect.x, y: element.rect.y + index * (rowHeight + gap), width: element.rect.width, height: rowHeight, rotation: element.rect.rotation };
        text.opacity = element.opacity;
        text.visible = element.visible;
        text.locked = false;
        text.zIndex = element.zIndex + index;
        text.style = structuredClone(element.style);
        text.animation = { enabled: true, entrance: "fadeIn", delayMs: index * 350, durationMs: 450, revealOrder: index + 1 };
        commands.push({ type: "element.add", slideId: slide.id, element: text });
    });
    commands.push({ type: "element.delete", slideId: slide.id, elementId: element.id });
    dispatch({ type: "batch", commands });
    selectedElementIds = new Set(ids);
    selectedElementId = ids[0] ?? null;
    activeNativeClickOrder = 1;
    timelineOpen = true;
    render();
    status("تم تحويل النقاط لعناصر مستقلة — كل نقطة لها لون ومكان وكليك مستقل");
}
function handleAction(action) {
    const element = selectedElement();
    switch (action) {
        case "copilot-open":
            copilotOpen = true;
            commandApiOpen = false;
            identityCenterOpen = false;
            healthOpen = false;
            assetManagerOpen = false;
            projectHubOpen = false;
            paletteOpen = false;
            copilotScope = (selectedElementIds.size || legacyNodeSelection) ? "selection" : "slide";
            render();
            break;
        case "copilot-close":
            copilotOpen = false;
            render();
            break;
        case "copilot-plan":
            void runCopilotPlan();
            break;
        case "copilot-apply":
            void applyCopilotPlan();
            break;
        case "copilot-to-api":
            openCopilotPlanInApi();
            break;
        case "copilot-clear":
            copilotText = "";
            copilotResult = null;
            copilotReview = null;
            render();
            break;
        case "command-api-open":
            commandApiOpen = true;
            copilotOpen = false;
            identityCenterOpen = false;
            healthOpen = false;
            assetManagerOpen = false;
            projectHubOpen = false;
            paletteOpen = false;
            render();
            break;
        case "command-api-close":
            commandApiOpen = false;
            render();
            break;
        case "command-api-sample":
            loadCommandApiSample();
            break;
        case "command-api-context":
            void copyCommandApiContext();
            break;
        case "command-api-manifest":
            exportCommandManifest();
            break;
        case "command-api-review":
            reviewCommandApiText();
            break;
        case "command-api-apply":
            applyReviewedCommandApiPlan();
            break;
        case "identity-open":
            identityCenterOpen = true;
            healthOpen = false;
            assetManagerOpen = false;
            projectHubOpen = false;
            paletteOpen = false;
            render();
            break;
        case "identity-close":
            identityCenterOpen = false;
            render();
            break;
        case "theme-restyle":
            dispatch({ type: "project.setTheme", theme: cloneTheme(currentProject().theme), restyle: true });
            status("تم تطبيق الهوية على العناصر الحالية — Undo متاح");
            break;
        case "master-create":
            createMasterAction(false);
            break;
        case "master-create-bg":
            createMasterAction(true);
            break;
        case "master-clear-slide":
            dispatch({ type: "slide.setMaster", slideId: activeSlideId, masterId: undefined, inheritBackground: false });
            status("تم إلغاء تعيين Master المباشر");
            break;
        case "master-clear-default":
            dispatch({ type: "master.setDefault", masterId: undefined });
            status("تم إلغاء الـDefault Master");
            break;
        case "component-save-selection":
            saveSelectionAsComponent();
            break;
        case "component-import":
            componentImportInput.click();
            break;
        case "health-open":
            healthOpen = true;
            assetManagerOpen = false;
            projectHubOpen = false;
            paletteOpen = false;
            render();
            break;
        case "health-close":
            healthOpen = false;
            render();
            break;
        case "asset-manager":
            assetManagerOpen = true;
            healthOpen = false;
            projectHubOpen = false;
            paletteOpen = false;
            render();
            break;
        case "asset-manager-close":
            assetManagerOpen = false;
            render();
            break;
        case "asset-clean-unused": {
            const commands = removeUnusedAssetCommands(currentProject());
            if (!commands.length) {
                status("لا توجد Assets غير مستخدمة");
                break;
            }
            dispatch({ type: "batch", commands });
            status(`تم حذف ${commands.length} Asset غير مستخدم — Undo متاح`);
            render();
            break;
        }
        case "lesson-builder":
            lessonBuilderOpen = true;
            projectHubOpen = false;
            smartDesignOpen = false;
            fidelityOpen = false;
            paletteOpen = false;
            render();
            break;
        case "lesson-builder-close":
            lessonBuilderOpen = false;
            render();
            break;
        case "lesson-source-file":
            lessonSourceInput.click();
            break;
        case "lesson-analyze":
            void analyzeBuilderContent();
            break;
        case "lesson-back-input":
            lessonBuilderStage = "input";
            render();
            break;
        case "lesson-plan":
            void planBuilderContent();
            break;
        case "lesson-back-blueprint":
            lessonBuilderStage = "blueprint";
            render();
            break;
        case "lesson-replan":
            void planBuilderContent();
            break;
        case "lesson-build-append":
            void buildBuilderLesson(false);
            break;
        case "lesson-build-new":
            void buildBuilderLesson(true);
            break;
        case "new":
            newProject();
            break;
        case "project-hub":
            projectHubOpen = true;
            smartDesignOpen = false;
            lessonBuilderOpen = false;
            mergeEntries = [];
            paletteOpen = false;
            render();
            break;
        case "smart-design":
            if (isExactLegacyCapable(currentSlide())) {
                status("التصميم الذكي لا يغيّر الملف المستورد تلقائيًا. استخدم التحرير المطابق.");
                break;
            }
            smartDesignOpen = true;
            projectHubOpen = false;
            lessonBuilderOpen = false;
            paletteOpen = false;
            render();
            break;
        case "smart-design-close":
            smartDesignOpen = false;
            render();
            break;
        case "legacy-exact-view":
            if (currentSlide()?.source?.preserveOriginalLayout) {
                legacyEditableOverrides.delete(activeSlideId);
                legacyNodeSelection = null;
                clearSelection();
                invalidateLegacyFrame();
                render();
            }
            break;
        case "legacy-edit-view":
            if (currentSlide()?.source?.preserveOriginalLayout) {
                legacyEditableOverrides.add(activeSlideId);
                legacyNodeSelection = null;
                clearSelection();
                if (legacyStates(currentSlide()).length > 1)
                    timelineOpen = true;
                invalidateLegacyFrame();
                render();
                status("تحرير مطابق: الحالات والكليكات والتعديلات فوق الأصل");
            }
            break;
        case "legacy-capture-open":
            startLegacyCapture();
            break;
        case "legacy-capture-close":
            legacyCaptureOpen = false;
            legacyCaptureBodies = [];
            legacyCaptureKinds = [];
            legacyCaptureMedia = [];
            legacyCaptureAtMs = [];
            legacyCaptureKeys = [];
            legacyCaptureLastAcceptedAt = 0;
            legacyCaptureChannel = "";
            render();
            break;
        case "legacy-capture-reset":
            resetLegacyCapture();
            break;
        case "legacy-capture-save":
            saveLegacyCapture();
            break;
        case "legacy-state-prev":
            {
                const slide = currentSlide(), states = legacyStates(slide), i = activeLegacyStateIndex(slide);
                if (states[i - 1]) {
                    legacyActiveStateBySlide.set(slide.id, states[i - 1].id);
                    legacyNodeSelection = null;
                    const state = states[i - 1];
                    if (state.atMs != null)
                        timelinePlayheadMs = state.atMs;
                    render();
                }
            }
            break;
        case "legacy-state-next":
            {
                const slide = currentSlide(), states = legacyStates(slide), i = activeLegacyStateIndex(slide);
                if (states[i + 1]) {
                    legacyActiveStateBySlide.set(slide.id, states[i + 1].id);
                    legacyNodeSelection = null;
                    const state = states[i + 1];
                    if (state.atMs != null)
                        timelinePlayheadMs = state.atMs;
                    render();
                }
            }
            break;
        case "legacy-state-set-playhead":
            {
                const slide = currentSlide(), state = activeLegacyState(slide);
                if (!slide || !state || state.trigger === "initial")
                    break;
                dispatch({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger: state.trigger, delayMs: state.delayMs, atMs: timelinePlayheadMs }, true, "none");
                renderLegacyInspectorOnly();
                refreshTimelinePlayheadUi();
                status(`تم ربط الضغطة عند ${(timelinePlayheadMs / 1000).toFixed(1)} ثانية`);
            }
            break;
        case "legacy-replace-image":
            if (legacyNodeSelection?.tag === "img")
                legacyReplaceImageInput.click();
            break;
        case "legacy-background-image":
            legacyBackgroundImageInput.click();
            break;
        case "legacy-background-clear":
            if (legacyNodeSelection) {
                legacyNodeSelection.backgroundColor = legacyNodeSelection.backgroundColor;
                upsertLegacyPatch("style", "background-image", "none");
                status("تمت إزالة صورة الخلفية من هذه الحالة");
            }
            break;
        case "legacy-replace-media":
            if (legacyNodeSelection && ['audio', 'video'].includes(legacyNodeSelection.tag)) {
                legacyReplaceMediaInput.accept = legacyNodeSelection.tag === 'audio' ? 'audio/*' : 'video/*';
                legacyReplaceMediaInput.click();
            }
            break;
        case "legacy-media-play":
            {
                const media = currentLegacyDomNode();
                if (media) {
                    media.controls = true;
                    if (media.paused)
                        void media.play().catch(() => status('تعذر تشغيل الوسائط'));
                    else
                        media.pause();
                }
            }
            break;
        case "legacy-media-to-track":
            promoteLegacyMediaToTimeline();
            break;
        case "legacy-layer-front":
            setLegacyLayer("front");
            break;
        case "legacy-layer-back":
            setLegacyLayer("back");
            break;
        case "legacy-hide-current":
            hideLegacyCurrentState();
            break;
        case "legacy-delete-visual":
            if (confirm("حذف العنصر من العرض في كل حالات هذه الشريحة؟ الأصل سيظل محفوظًا ويمكن استعادته."))
                deleteLegacyVisual();
            break;
        case "legacy-shadow-toggle":
            toggleLegacyShadow();
            break;
        case "legacy-patch-revert-node":
            if (legacyNodeSelection && confirm("استعادة هذا العنصر إلى حالته الأصلية؟")) {
                invalidateLegacyFrame();
                dispatch({ type: "legacy.patchRemoveNode", slideId: activeSlideId, nodeId: legacyNodeSelection.nodeId });
                legacyNodeSelection = null;
                status("تمت استعادة العنصر الأصلي");
            }
            break;
        case "legacy-patch-clear":
            if (confirm("إلغاء كل تعديلات هذه الشريحة واستعادة الأصل؟")) {
                invalidateLegacyFrame();
                dispatch({ type: "legacy.patchClear", slideId: activeSlideId });
                legacyNodeSelection = null;
                status("تمت استعادة الشريحة الأصلية");
            }
            break;
        case "legacy-select-background":
            selectLegacySlideSurface();
            break;
        case "legacy-select-clear":
            legacyNodeSelection = null;
            {
                const frame = document.querySelector("#exact-legacy-frame");
                try {
                    if (frame?.contentDocument)
                        paintLegacySelection(frame.contentDocument);
                }
                catch { }
            }
            renderLegacyInspectorOnly();
            break;
        case "fidelity-open":
            if (currentSlide()?.source?.fidelity) {
                fidelityOpen = true;
                paletteOpen = false;
                projectHubOpen = false;
                smartDesignOpen = false;
                lessonBuilderOpen = false;
                render();
            }
            break;
        case "fidelity-close":
            fidelityOpen = false;
            render();
            break;
        case "close-project-hub":
            projectHubOpen = false;
            mergeEntries = [];
            render();
            break;
        case "open":
            if (isDesktopRuntime())
                void openProjectNative();
            else
                openInput.click();
            paletteOpen = false;
            break;
        case "package-import":
            if (isDesktopRuntime())
                void importFullPackageNative();
            else
                packageInput.click();
            paletteOpen = false;
            break;
        case "legacy-import":
            if (isDesktopRuntime())
                void importLegacyHtmlNative();
            else
                legacyInput.click();
            paletteOpen = false;
            break;
        case "merge-pick":
            mergeInput.click();
            paletteOpen = false;
            break;
        case "merge-append":
            mergeAppend();
            break;
        case "merge-new":
            mergeNew();
            break;
        case "save-slide":
            void saveCurrentSlideCheckpoint();
            break;
        case "save":
            saveProject();
            break;
        case "publish-show":
            void publishShow();
            break;
        case "open-show":
            void openShow();
            break;
        case "zoom-in":
            zoomBy(.1);
            break;
        case "zoom-out":
            zoomBy(-.1);
            break;
        case "zoom-fit":
            zoomFit();
            break;
        case "group-selection":
            groupSelection();
            break;
        case "ungroup-selection":
            ungroupSelection();
            break;
        case "delete-selection":
            deleteSelection();
            break;
        case "recover-autosave":
            if (recoveryProject) {
                const recovered = recoveryProject;
                recoveryProject = null;
                activeSlideId = recovered.slides[0]?.id ?? "";
                clearSelection();
                projectHubOpen = false;
                replaceProjectState(recovered);
                status("تم استرجاع آخر حفظ آمن");
            }
            break;
        case "dismiss-recovery":
            void dismissNativeRecovery();
            break;
        case "undo":
            undoProject();
            break;
        case "redo":
            redoProject();
            break;
        case "slides-page-prev":
            {
                const index = Math.max(0, currentProject().slides.findIndex(slide => slide.id === activeSlideId));
                const start = Math.max(0, (Math.floor(index / SLIDE_SIDEBAR_WINDOW_SIZE) - 1) * SLIDE_SIDEBAR_WINDOW_SIZE);
                const target = currentProject().slides[start];
                if (target) {
                    activeSlideId = target.id;
                    legacyNodeSelection = null;
                    clearSelection();
                    timelinePlayheadMs = 0;
                    render();
                }
            }
            break;
        case "slides-page-next":
            {
                const index = Math.max(0, currentProject().slides.findIndex(slide => slide.id === activeSlideId));
                const start = Math.min(Math.max(0, currentProject().slides.length - 1), (Math.floor(index / SLIDE_SIDEBAR_WINDOW_SIZE) + 1) * SLIDE_SIDEBAR_WINDOW_SIZE);
                const target = currentProject().slides[start];
                if (target) {
                    activeSlideId = target.id;
                    legacyNodeSelection = null;
                    clearSelection();
                    timelinePlayheadMs = 0;
                    render();
                }
            }
            break;
        case "add-slide":
            addSlide();
            break;
        case "slide-delete":
            deleteSlide();
            break;
        case "copy-slide":
            copySlide();
            break;
        case "paste":
            pasteClipboard();
            break;
        case "slide-duplicate":
            duplicateSlide();
            break;
        case "slide-up":
            moveSlide(-1);
            break;
        case "slide-down":
            moveSlide(1);
            break;
        case "add-text":
            addText();
            break;
        case "add-image":
            if (isDesktopRuntime())
                void addImageNative();
            else
                imageInput.click();
            paletteOpen = false;
            break;
        case "add-video":
            if (isDesktopRuntime())
                void addMediaNative("video");
            else
                videoInput.click();
            paletteOpen = false;
            break;
        case "add-audio":
            if (isDesktopRuntime())
                void addMediaNative("audio");
            else
                audioInput.click();
            paletteOpen = false;
            break;
        case "add-bullets":
            addRichElement("bulletList");
            break;
        case "add-card":
            addRichElement("card");
            break;
        case "add-shape":
            addRichElement("shape");
            break;
        case "add-question":
            addRichElement("question");
            break;
        case "add-note":
            addRichElement("note");
            break;
        case "add-comparison":
            addRichElement("comparison");
            break;
        case "add-reading":
            addRichElement("reading");
            break;
        case "list-add":
            if (element?.type === "bulletList")
                dispatch({ type: "list.addItem", slideId: activeSlideId, elementId: element.id });
            break;
        case "list-explode":
            explodeSelectedBulletList();
            break;
        case "question-add-choice":
            if (element?.type === "question")
                dispatch({ type: "question.addChoice", slideId: activeSlideId, elementId: element.id });
            break;
        case "bg-image":
            if (isDesktopRuntime())
                void setBackgroundNative("image");
            else
                bgImageInput.click();
            break;
        case "bg-video":
            if (isDesktopRuntime())
                void setBackgroundNative("video");
            else
                bgVideoInput.click();
            break;
        case "clear-bg-media":
            dispatch({ type: "slide.setBackground", slideId: activeSlideId, background: { type: "color", value: "#F7F8FC" } });
            status("تمت استعادة الخلفية اللونية");
            break;
        case "voiceover-pick":
            if (isDesktopRuntime())
                void setVoiceOverNative();
            else
                voiceoverInput.click();
            paletteOpen = false;
            break;
        case "voiceover-clear":
            dispatch({ type: "slide.clearVoiceOver", slideId: activeSlideId });
            status("تمت إزالة الـتعليق صوتي");
            break;
        case "preview":
            void startTeacherMode();
            break;
        case "timeline-toggle":
            timelineOpen = !timelineOpen;
            advancedUiOpen = false;
            render();
            break;
        case "advanced-toggle":
            advancedUiOpen = !advancedUiOpen;
            render();
            break;
        case "media-split":
            splitMediaAtPlayhead();
            break;
        case "auto-sequence":
            autoSequence();
            break;
        case "palette":
            paletteOpen = !paletteOpen;
            render();
            break;
        case "close-preview":
            window.clearTimeout(previewEndTimer);
            document.querySelector("#preview-overlay")?.classList.add("hidden");
            break;
        case "animation-enable":
            if (element) {
                const anim = animationOf(element);
                dispatch({ type: "element.setAnimation", slideId: activeSlideId, elementId: element.id, enabled: !anim.enabled, entrance: anim.entrance === "none" ? "fadeIn" : anim.entrance, delayMs: anim.delayMs, durationMs: anim.durationMs, revealOrder: anim.revealOrder || Math.max(1, currentSlide().elements.indexOf(element) + 1) });
                timelineOpen = true;
                status(anim.enabled ? "تم إيقاف الحركة" : "تم تفعيل الحركة");
            }
            break;
        case "copy-element":
            if (element)
                copyElement(element.id);
            break;
        case "delete-element":
            if (element) {
                dispatch({ type: "element.delete", slideId: activeSlideId, elementId: element.id });
                clearSelection();
                status("تم حذف العنصر");
            }
            break;
        case "duplicate-element":
            if (element) {
                const id = makeId(element.type);
                dispatch({ type: "element.duplicate", slideId: activeSlideId, elementId: element.id, newElementId: id });
                setSelection(id);
                status("تم تكرار العنصر");
            }
            break;
        case "lock":
            if (element)
                dispatch({ type: "element.setLocked", slideId: activeSlideId, elementId: element.id, locked: !element.locked });
            break;
        case "front":
            if (element)
                dispatch({ type: "element.setZIndex", slideId: activeSlideId, elementId: element.id, zIndex: Math.max(0, ...currentSlide().elements.map(e => e.zIndex)) + 1 });
            break;
        case "back":
            if (element)
                dispatch({ type: "element.setZIndex", slideId: activeSlideId, elementId: element.id, zIndex: Math.min(0, ...currentSlide().elements.map(e => e.zIndex)) - 1 });
            break;
    }
}
function bindActionButtons(scope = document) {
    scope.querySelectorAll("[data-action]").forEach(el => {
        if (el.dataset.ecsActionBound === "1")
            return;
        el.dataset.ecsActionBound = "1";
        el.addEventListener("click", event => { event.stopPropagation(); handleAction(el.dataset.action); });
    });
}
function applyLegacyPatchLive(kind, property, value) {
    const node = currentLegacyDomNode();
    if (!node)
        return;
    if (kind === "text")
        node.textContent = value ?? "";
    else if (kind === "style" && property)
        node.style.setProperty(property, value ?? "");
    else if (kind === "attribute" && property) {
        if (value == null || value === "")
            node.removeAttribute(property);
        else
            node.setAttribute(property, value);
    }
    else if (kind === "visibility")
        node.style.display = value === "hidden" ? "none" : "";
}
function bindLegacyInspectorControls(scope = document) {
    scope.querySelectorAll("[data-legacy-media-select]").forEach(button => button.addEventListener("click", () => { const frame = document.querySelector("#exact-legacy-frame"), id = button.dataset.legacyMediaSelect; if (!frame?.contentDocument || !id)
        return; const target = findLegacyNodeInDocument(frame.contentDocument, id); if (!target)
        return; legacyNodeSelection = describeLegacyNode(target); paintLegacySelection(frame.contentDocument); renderLegacyInspectorOnly(); }));
    scope.querySelectorAll("[data-legacy-scope]").forEach(button => button.addEventListener("click", () => { legacyPatchScope = button.dataset.legacyScope; renderLegacyInspectorOnly(); }));
    const legacyText = scope.querySelector("#legacy-patch-text");
    legacyText?.addEventListener("change", () => { if (legacyNodeSelection) {
        legacyNodeSelection.text = legacyText.value;
        upsertLegacyPatch("text", undefined, legacyText.value);
    } });
    const bindLegacyLiveColor = (selector, selectionKey, property) => {
        const input = scope.querySelector(selector);
        if (!input)
            return;
        input.addEventListener("input", () => { if (!legacyNodeSelection)
            return; legacyNodeSelection[selectionKey] = input.value; applyLegacyPatchLive("style", property, input.value); });
        input.addEventListener("change", () => { if (!legacyNodeSelection)
            return; legacyNodeSelection[selectionKey] = input.value; upsertLegacyPatch("style", property, input.value); });
    };
    // Color pickers paint live while dragging, then create ONE undoable command on commit.
    bindLegacyLiveColor("#legacy-patch-color", "color", "color");
    bindLegacyLiveColor("#legacy-patch-bg", "backgroundColor", "background-color");
    bindLegacyLiveColor("#legacy-patch-border", "borderColor", "border-color");
    bindLegacyLiveColor("#legacy-patch-fill", "fill", "fill");
    bindLegacyLiveColor("#legacy-patch-stroke", "stroke", "stroke");
    const legacyFontFamily = scope.querySelector("#legacy-patch-font-family");
    legacyFontFamily?.addEventListener("change", () => { if (legacyNodeSelection) {
        legacyNodeSelection.fontFamily = legacyFontFamily.value;
        upsertLegacyPatch("style", "font-family", legacyFontFamily.value);
    } });
    const legacyFontNumber = scope.querySelector("#legacy-patch-font-number");
    legacyFontNumber?.addEventListener("change", () => { if (legacyNodeSelection) {
        const value = `${Math.max(6, Number(legacyFontNumber.value) || 16)}px`;
        legacyNodeSelection.fontSize = value;
        upsertLegacyPatch("style", "font-size", value);
    } });
    scope.querySelectorAll("[data-legacy-font-step]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; const current = Math.max(6, parseFloat(legacyNodeSelection.fontSize) || 16), next = Math.max(6, current + Number(button.dataset.legacyFontStep || 0)); legacyNodeSelection.fontSize = `${next}px`; upsertLegacyPatch("style", "font-size", `${next}px`); }));
    scope.querySelectorAll("[data-legacy-align]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; legacyNodeSelection.textAlign = button.dataset.legacyAlign; upsertLegacyPatch("style", "text-align", button.dataset.legacyAlign); }));
    scope.querySelectorAll("[data-legacy-weight]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; const requested = button.dataset.legacyWeight; const value = requested === "700" && (Number.parseInt(legacyNodeSelection.fontWeight) || 400) >= 600 ? "400" : requested; legacyNodeSelection.fontWeight = value; upsertLegacyPatch("style", "font-weight", value); }));
    scope.querySelectorAll("[data-legacy-font-style]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; const requested = button.dataset.legacyFontStyle; const value = legacyNodeSelection.fontStyle === requested ? "normal" : requested; legacyNodeSelection.fontStyle = value; upsertLegacyPatch("style", "font-style", value); }));
    scope.querySelectorAll("[data-legacy-decoration]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; const requested = button.dataset.legacyDecoration; const value = legacyNodeSelection.textDecoration?.includes(requested) ? "none" : requested; legacyNodeSelection.textDecoration = value; upsertLegacyPatch("style", "text-decoration-line", value); }));
    scope.querySelectorAll("[data-legacy-fit]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; const value = button.dataset.legacyFit; legacyNodeSelection.objectFit = value; upsertLegacyPatch("style", "object-fit", value); }));
    scope.querySelectorAll("[data-legacy-position]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; const value = button.dataset.legacyPosition; legacyNodeSelection.objectPosition = value; upsertLegacyPatch("style", "object-position", value); }));
    scope.querySelectorAll("[data-legacy-rotate]").forEach(button => button.addEventListener("click", () => { if (!legacyNodeSelection)
        return; const current = parseFloat(legacyNodeSelection.rotate) || 0, next = current + Number(button.dataset.legacyRotate || 0); legacyNodeSelection.rotate = `${next}deg`; upsertLegacyPatch("style", "rotate", `${next}deg`); }));
    const legacyOpacity = scope.querySelector("#legacy-patch-opacity");
    legacyOpacity?.addEventListener("input", () => { if (legacyNodeSelection) {
        const value = String(Math.max(0, Math.min(1, Number(legacyOpacity.value) / 100)));
        legacyNodeSelection.opacity = value;
        applyLegacyPatchLive("style", "opacity", value);
        const badge = scope.querySelector("#legacy-opacity-value");
        if (badge)
            badge.textContent = `${Math.round(Number(legacyOpacity.value))}%`;
    } });
    legacyOpacity?.addEventListener("change", () => { if (legacyNodeSelection) {
        const value = String(Math.max(0, Math.min(1, Number(legacyOpacity.value) / 100)));
        legacyNodeSelection.opacity = value;
        upsertLegacyPatch("style", "opacity", value);
    } });
    const legacyWidth = scope.querySelector("#legacy-patch-width");
    legacyWidth?.addEventListener("change", () => { if (legacyNodeSelection) {
        legacyNodeSelection.width = Math.max(8, Number(legacyWidth.value) || 8);
        upsertLegacyPatch("style", "width", `${legacyNodeSelection.width}px`);
    } });
    const legacyHeight = scope.querySelector("#legacy-patch-height");
    legacyHeight?.addEventListener("change", () => { if (legacyNodeSelection) {
        legacyNodeSelection.height = Math.max(8, Number(legacyHeight.value) || 8);
        upsertLegacyPatch("style", "height", `${legacyNodeSelection.height}px`);
    } });
    const legacyBorderWidth = scope.querySelector("#legacy-patch-border-width");
    legacyBorderWidth?.addEventListener("change", () => { if (legacyNodeSelection) {
        const value = `${Math.max(0, Number(legacyBorderWidth.value) || 0)}px`;
        legacyNodeSelection.borderWidth = value;
        upsertLegacyPatch("style", "border-width", value);
    } });
    const legacyRadius = scope.querySelector("#legacy-patch-radius");
    legacyRadius?.addEventListener("change", () => { if (legacyNodeSelection) {
        const value = `${Math.max(0, Number(legacyRadius.value) || 0)}px`;
        legacyNodeSelection.borderRadius = value;
        upsertLegacyPatch("style", "border-radius", value);
    } });
    const legacyVisible = scope.querySelector("#legacy-patch-visible");
    legacyVisible?.addEventListener("change", () => { if (legacyNodeSelection) {
        legacyNodeSelection.visible = legacyVisible.checked;
        upsertLegacyPatch("visibility", undefined, legacyVisible.checked ? "visible" : "hidden");
    } });
    const legacyAppearance = scope.querySelector("#legacy-appearance-step");
    legacyAppearance?.addEventListener("change", () => { const value = Number(legacyAppearance.value); if (value < 0)
        addLegacyRevealStepForSelected();
    else
        setLegacyNodeRevealFrom(Math.max(0, value || 0)); });
    const legacyStateTrigger = scope.querySelector("#legacy-state-trigger");
    legacyStateTrigger?.addEventListener("change", () => { const slide = currentSlide(), state = activeLegacyState(slide); if (!slide || !state || state.trigger === "initial")
        return; const trigger = legacyStateTrigger.value; dispatch({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger, delayMs: trigger === "auto" ? (state.delayMs ?? 1000) : undefined }, true, "none"); renderLegacyInspectorOnly(); status(trigger === "click" ? "الخطوة تنتظر ضغطة" : trigger === "with-previous" ? "الخطوة تعمل مع السابقة" : trigger === "after-previous" ? "الخطوة تعمل بعد السابقة" : "الخطوة أصبحت تلقائية"); });
    const legacyStateDelay = scope.querySelector("#legacy-state-delay");
    legacyStateDelay?.addEventListener("change", () => { const slide = currentSlide(), state = activeLegacyState(slide); if (!slide || !state || state.trigger !== "auto")
        return; dispatch({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger: "auto", delayMs: Math.max(0, (Number(legacyStateDelay.value) || 0) * 1000), atMs: state.atMs }, true, "none"); renderLegacyInspectorOnly(); status("تم تحديث زمن التشغيل التلقائي"); });
    const legacyStateAt = scope.querySelector("#legacy-state-at");
    legacyStateAt?.addEventListener("change", () => { const slide = currentSlide(), state = activeLegacyState(slide); if (!slide || !state || state.trigger === "initial")
        return; const raw = legacyStateAt.value.trim(); const atMs = raw === "" ? null : Math.max(0, (Number(raw) || 0) * 1000); dispatch({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger: state.trigger, delayMs: state.delayMs, atMs }, true, "none"); if (atMs != null)
        timelinePlayheadMs = atMs; renderLegacyInspectorOnly(); refreshTimelinePlayheadUi(); status(atMs == null ? "تم إلغاء علامة الزمن — الضغطة يدوية" : "تم ربط الضغطة بزمن حقيقي"); });
}
function bindSelectionEditorControls(scope = document) {
    scope.querySelectorAll("[data-prop]").forEach((input) => {
        const eventName = input.matches('input[type="range"]') ? "input" : "change";
        input.addEventListener(eventName, () => applyProperty(input.dataset.prop, input));
    });
    scope.querySelectorAll("[data-align]").forEach((button) => button.addEventListener("click", () => setTextAlign(button.dataset.align)));
    scope.querySelectorAll("[data-fit]").forEach((button) => button.addEventListener("click", () => setImageFit(button.dataset.fit)));
    scope.querySelectorAll("[data-media-fit]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "video")
        return; dispatch({ type: "video.setFit", slideId: activeSlideId, elementId: element.id, fit: button.dataset.mediaFit }); }));
    scope.querySelectorAll("[data-quick-font]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (!element || element.type !== "text")
        return; const delta = Number(button.dataset.quickFont); dispatch({ type: "text.setFontSize", slideId: activeSlideId, elementId: element.id, fontSize: element.style.fontSize + delta }); }));
    scope.querySelectorAll("[data-list-index]").forEach((input) => input.addEventListener("change", () => { const element = selectedElement(); if (element?.type !== "bulletList")
        return; dispatch({ type: "list.updateItem", slideId: activeSlideId, elementId: element.id, index: Number(input.dataset.listIndex), text: input.value }); }));
    scope.querySelectorAll("[data-remove-list]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "bulletList")
        return; dispatch({ type: "list.deleteItem", slideId: activeSlideId, elementId: element.id, index: Number(button.dataset.removeList) }); }));
    scope.querySelectorAll("[data-list-style]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "bulletList")
        return; dispatch({ type: "list.setBulletStyle", slideId: activeSlideId, elementId: element.id, bulletStyle: button.dataset.listStyle }); }));
    scope.querySelectorAll("[data-choice-index]").forEach((input) => input.addEventListener("change", () => { const element = selectedElement(); if (element?.type !== "question")
        return; dispatch({ type: "question.updateChoice", slideId: activeSlideId, elementId: element.id, index: Number(input.dataset.choiceIndex), text: input.value }); }));
    scope.querySelectorAll("[data-remove-choice]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "question")
        return; dispatch({ type: "question.deleteChoice", slideId: activeSlideId, elementId: element.id, index: Number(button.dataset.removeChoice) }); }));
    scope.querySelectorAll("[data-correct-choice]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "question")
        return; dispatch({ type: "question.setCorrectIndex", slideId: activeSlideId, elementId: element.id, correctIndex: Number(button.dataset.correctChoice) }); }));
    scope.querySelectorAll("[data-note-variant]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "note")
        return; dispatch({ type: "note.setVariant", slideId: activeSlideId, elementId: element.id, variant: button.dataset.noteVariant }); }));
    scope.querySelectorAll("[data-shape-kind]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "shape")
        return; dispatch({ type: "shape.setKind", slideId: activeSlideId, elementId: element.id, shape: button.dataset.shapeKind }); }));
    scope.querySelectorAll("[data-comparison-title]").forEach((input) => input.addEventListener("change", () => { const element = selectedElement(); if (element?.type !== "comparison")
        return; dispatch({ type: "comparison.setTitle", slideId: activeSlideId, elementId: element.id, side: input.dataset.comparisonTitle, title: input.value }); }));
    scope.querySelectorAll("[data-comparison-item]").forEach((input) => input.addEventListener("change", () => { const element = selectedElement(); if (element?.type !== "comparison")
        return; dispatch({ type: "comparison.updateItem", slideId: activeSlideId, elementId: element.id, side: input.dataset.comparisonItem, index: Number(input.dataset.index), text: input.value }); }));
    scope.querySelectorAll("[data-remove-comparison]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "comparison")
        return; dispatch({ type: "comparison.deleteItem", slideId: activeSlideId, elementId: element.id, side: button.dataset.removeComparison, index: Number(button.dataset.index) }); }));
    scope.querySelectorAll("[data-add-comparison]").forEach((button) => button.addEventListener("click", () => { const element = selectedElement(); if (element?.type !== "comparison")
        return; dispatch({ type: "comparison.addItem", slideId: activeSlideId, elementId: element.id, side: button.dataset.addComparison }); }));
}
function refreshNativeSelectionUi() {
    const slide = currentSlide();
    if (!slide)
        return;
    if (isExactLegacyCapable(slide) && !selectedElement())
        return;
    const canvas = document.querySelector("#canvas");
    if (canvas) {
        canvas.querySelectorAll(".element[data-element-id]").forEach(node => {
            const id = node.dataset.elementId;
            node.classList.toggle("selected", selectedElementIds.has(id));
            node.querySelectorAll(".resize-handle").forEach(handle => handle.remove());
        });
        canvas.querySelectorAll(".selection-toolbar").forEach(node => node.remove());
        if (selectedElementIds.size === 1) {
            const id = selectedElementId ?? selectedElementIds.values().next().value;
            const element = id ? slide.elements.find(e => e.id === id) : undefined;
            const node = id ? canvas.querySelector(`[data-element-id="${CSS.escape(id)}"]`) : null;
            if (element && node && !element.locked)
                node.insertAdjacentHTML("beforeend", `<span class="resize-handle nw" data-corner="nw"></span><span class="resize-handle ne" data-corner="ne"></span><span class="resize-handle sw" data-corner="sw"></span><span class="resize-handle se" data-corner="se"></span>`);
        }
        const toolbar = selectionToolbarHtml(selectedElement());
        if (toolbar)
            canvas.insertAdjacentHTML("beforeend", toolbar);
    }
    const panel = document.querySelector(".props-panel");
    if (panel) {
        const element = selectedElement();
        panel.innerHTML = `<div class="panel-head properties-head"><div><span class="eyebrow">تعديل</span><strong>الخصائص</strong></div>${selectedElementIds.size > 1 ? `<span class="type-badge">${selectedElementIds.size} عناصر</span>` : element ? `<span class="type-badge">${elementTypeLabel(element)}</span>` : ""}</div>${propertiesHtml()}${slide ? layersHtml(slide) : ""}`;
        bindActionButtons(panel);
        bindSelectionEditorControls(panel);
    }
    const contextZone = document.querySelector(".context-zone");
    if (contextZone) {
        contextZone.innerHTML = contextualToolbarHtml();
        bindActionButtons(contextZone);
        bindSelectionEditorControls(contextZone);
    }
    refreshSlideSaveUi();
    window.requestAnimationFrame(updateTextOverflowUi);
}
function bindEvents() {
    bindActionButtons(document);
    const copilotInput = document.querySelector("#copilot-text");
    copilotInput?.addEventListener("input", () => { copilotText = copilotInput.value; copilotResult = null; copilotReview = null; });
    document.querySelectorAll("[data-copilot-scope]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); if (button.hasAttribute("disabled"))
        return; copilotScope = button.dataset.copilotScope; copilotResult = null; copilotReview = null; render(); }));
    document.querySelectorAll("[data-copilot-lock]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const key = button.dataset.copilotLock; copilotLocks = { ...copilotLocks, [key]: !copilotLocks[key] }; copilotResult = null; copilotReview = null; render(); }));
    document.querySelectorAll("[data-copilot-prompt]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); copilotText = button.dataset.copilotPrompt ?? ""; copilotResult = null; copilotReview = null; render(); window.setTimeout(() => document.querySelector("#copilot-text")?.focus(), 0); }));
    document.querySelectorAll("[data-copilot-history]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); copilotText = button.dataset.copilotHistory ?? ""; copilotResult = null; copilotReview = null; render(); }));
    const copilotBackdrop = document.querySelector("#copilot-backdrop");
    copilotBackdrop?.addEventListener("click", event => { if (event.target === copilotBackdrop) {
        copilotOpen = false;
        render();
    } });
    const commandPlanInput = document.querySelector("#command-plan-text");
    commandPlanInput?.addEventListener("input", () => { commandPlanText = commandPlanInput.value; reviewedCommandPlan = null; commandPlanReview = null; });
    const commandApiBackdrop = document.querySelector("#command-api-backdrop");
    commandApiBackdrop?.addEventListener("click", event => { if (event.target === commandApiBackdrop) {
        commandApiOpen = false;
        render();
    } });
    document.querySelectorAll("[data-identity-tab]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); identityTab = button.dataset.identityTab; render(); }));
    document.querySelectorAll("[data-theme-preset]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); applyThemePresetById(button.dataset.themePreset); }));
    document.querySelectorAll("[data-theme-color]").forEach(input => input.addEventListener("change", () => updateThemeToken("color", input.dataset.themeColor, input.value)));
    document.querySelectorAll("[data-theme-font]").forEach(input => input.addEventListener("change", () => updateThemeToken("font", input.dataset.themeFont, input.value)));
    document.querySelectorAll("[data-master-apply]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); dispatch({ type: "slide.setMaster", slideId: activeSlideId, masterId: button.dataset.masterApply, inheritBackground: true }); status("تم تطبيق الـMaster على الشريحة الحالية"); }));
    document.querySelectorAll("[data-master-default]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); dispatch({ type: "master.setDefault", masterId: button.dataset.masterDefault }); status("تم تعيين الـDefault Master"); }));
    document.querySelectorAll("[data-master-delete]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const id = button.dataset.masterDelete; const count = masterUsage(currentProject(), id).length; if (count && !confirm(`الـMaster مستخدم في ${count} شريحة. حذفه سيزيل التعيين منها. متابعة؟`))
        return; dispatch({ type: "master.remove", masterId: id }); status("تم حذف الـMaster"); }));
    const bgToggle = document.querySelector("#master-bg-toggle");
    bgToggle?.addEventListener("change", () => { const slide = currentSlide(); dispatch({ type: "slide.setMaster", slideId: slide.id, masterId: slide.masterId, inheritBackground: bgToggle.checked }); });
    document.querySelectorAll("[data-component-insert]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); insertComponent(button.dataset.componentInsert); }));
    document.querySelectorAll("[data-component-export]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); exportComponent(button.dataset.componentExport); }));
    document.querySelectorAll("[data-component-delete]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const id = button.dataset.componentDelete; dispatch({ type: "component.remove", componentId: id }); status("تم حذف الـComponent من المكتبة"); }));
    const identityBackdrop = document.querySelector("#identity-backdrop");
    identityBackdrop?.addEventListener("click", event => { if (event.target === identityBackdrop) {
        identityCenterOpen = false;
        render();
    } });
    document.querySelectorAll("[data-health-slide]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const slideId = button.dataset.healthSlide; if (currentProject().slides.some(slide => slide.id === slideId)) {
        activeSlideId = slideId;
        clearSelection();
        const elementId = button.dataset.healthElement;
        if (elementId && currentSlide().elements.some(element => element.id === elementId))
            setSelection(elementId);
        healthOpen = false;
        assetManagerOpen = false;
        render();
    } }));
    document.querySelectorAll("[data-align-selection]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); alignSelection(button.dataset.alignSelection); }));
    document.querySelectorAll("[data-distribute-selection]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); distributeSelection(button.dataset.distributeSelection); }));
    document.querySelectorAll("[data-layer-select]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const id = button.dataset.layerSelect; setSelection(id, event.shiftKey || event.ctrlKey || event.metaKey); refreshNativeSelectionUi(); }));
    document.querySelectorAll("[data-layer-visible]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const id = button.dataset.layerVisible; const e = currentSlide().elements.find(x => x.id === id); if (e)
        dispatch({ type: "element.setVisible", slideId: activeSlideId, elementId: id, visible: !e.visible }); }));
    document.querySelectorAll("[data-layer-lock]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const id = button.dataset.layerLock; const e = currentSlide().elements.find(x => x.id === id); if (e)
        dispatch({ type: "element.setLocked", slideId: activeSlideId, elementId: id, locked: !e.locked }); }));
    const layerSearchInput = document.querySelector("#layer-search");
    layerSearchInput?.addEventListener("change", () => { layerSearch = layerSearchInput.value; render(); });
    document.querySelectorAll("[data-legacy-state-toggle]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const slideId = button.dataset.legacyStateToggle; if (legacyExpandedStates.has(slideId))
        legacyExpandedStates.delete(slideId);
    else
        legacyExpandedStates.add(slideId); render(); }));
    document.querySelectorAll("[data-legacy-capture-slide]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const slideId = button.dataset.legacyCaptureSlide; activeSlideId = slideId; legacyNodeSelection = null; clearSelection(); snapGuides = []; render(); startLegacyCapture(); }));
    document.querySelectorAll("[data-legacy-state-id]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const slideId = button.dataset.legacyStateSlide, stateId = button.dataset.legacyStateId; const slide = currentProject().slides.find(item => item.id === slideId), state = slide?.source?.legacyInteraction?.states.find(item => item.id === stateId); activeSlideId = slideId; legacyActiveStateBySlide.set(slideId, stateId); legacyExpandedStates.add(slideId); legacyNodeSelection = null; activeNativeClickOrder = null; clearSelection(); snapGuides = []; if (state?.atMs != null)
        timelinePlayheadMs = state.atMs; render(); }));
    document.querySelectorAll("[data-native-click-order]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); activeNativeClickOrder = Number(button.dataset.nativeClickOrder); timelinePlayheadMs = Math.max(0, Number(button.dataset.nativeClickTime) || 0); refreshTimelinePlayheadUi(); render(); }));
    document.querySelectorAll("[data-click-timing-marker]").forEach(marker => marker.addEventListener("pointerdown", event => {
        if (event.button !== 0)
            return;
        event.preventDefault();
        event.stopPropagation();
        const stateId = marker.dataset.clickTimingMarker, slideId = marker.dataset.legacyStateSlide, slide = currentProject().slides.find(item => item.id === slideId), state = slide?.source?.legacyInteraction?.states.find(item => item.id === stateId), track = marker.parentElement;
        if (!slide || !state || !track)
            return;
        const bounds = track.getBoundingClientRect(), total = slideDuration(slide);
        let nextAt = state.atMs ?? Math.max(0, (event.clientX - bounds.left) / Math.max(1, bounds.width) * total);
        const move = (ev) => { nextAt = Math.max(0, Math.min(total, (ev.clientX - bounds.left) / Math.max(1, bounds.width) * total)); marker.style.left = `${nextAt / Math.max(1, total) * 100}%`; timelinePlayheadMs = nextAt; refreshTimelinePlayheadUi(); };
        const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); dispatch({ type: "legacy.interactionStateUpdate", slideId, stateId, trigger: state.trigger, delayMs: state.delayMs, atMs: Math.round(nextAt) }); timelinePlayheadMs = Math.round(nextAt); status(`تم ضبط الضغطة عند ${(nextAt / 1000).toFixed(1)} ثانية`); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
    }));
    document.querySelectorAll(".slide-card").forEach((card) => {
        card.addEventListener("click", () => { const nextId = card.dataset.slideId; if (nextId === activeSlideId) {
            refreshSlideSaveUi();
            return;
        } activeSlideId = nextId; legacyNodeSelection = null; clearSelection(); snapGuides = []; timelinePlayheadMs = 0; render(); });
        card.addEventListener("dragstart", (event) => { event.dataTransfer?.setData("text/plain", card.dataset.slideId); card.classList.add("dragging"); });
        card.addEventListener("dragend", () => card.classList.remove("dragging"));
        card.addEventListener("dragover", (event) => { event.preventDefault(); card.classList.add("drag-over"); });
        card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
        card.addEventListener("drop", (event) => {
            event.preventDefault();
            card.classList.remove("drag-over");
            const sourceId = event.dataTransfer?.getData("text/plain");
            const targetId = card.dataset.slideId;
            if (!sourceId || sourceId === targetId)
                return;
            const to = currentProject().slides.findIndex(s => s.id === targetId);
            dispatch({ type: "slide.move", slideId: sourceId, toIndex: to });
            activeSlideId = sourceId;
        });
        card.querySelectorAll("[data-card-action]").forEach((button) => button.addEventListener("click", (event) => {
            event.stopPropagation();
            const slideId = card.dataset.slideId;
            if (button.dataset.cardAction === "copy")
                copySlide(slideId);
            else if (button.dataset.cardAction === "duplicate")
                duplicateSlide(slideId);
            else if (button.dataset.cardAction === "delete")
                deleteSlide(slideId);
        }));
    });
    const canvas = document.querySelector("#canvas");
    if (canvas) {
        canvas.addEventListener("pointerdown", onCanvasPointerDown);
        canvas.addEventListener("click", (event) => {
            if (event.target === canvas || event.target.classList.contains("canvas-grid")) {
                clearSelection();
                snapGuides = [];
                contextMenu = null;
                refreshNativeSelectionUi();
            }
        });
        canvas.addEventListener("dblclick", (event) => {
            const node = event.target.closest("[data-element-id]");
            if (!node)
                return;
            selectedElementId = node.dataset.elementId;
            const element = selectedElement();
            if (element?.type === "text") {
                refreshNativeSelectionUi();
                window.setTimeout(() => document.querySelector("#text-content-input")?.focus(), 0);
            }
        });
    }
    bindSelectionEditorControls(document);
    const lessonInput = document.querySelector("#lesson-content-input");
    lessonInput?.addEventListener("input", () => { lessonBuilderText = lessonInput.value; });
    const directorBrief = document.querySelector("#lesson-director-brief");
    directorBrief?.addEventListener("input", () => { lessonDirectorBrief = directorBrief.value; });
    document.querySelectorAll("[data-builder-option]").forEach(select => select.addEventListener("change", () => {
        const key = select.dataset.builderOption;
        if (key === "density")
            lessonBuilderOptions.density = select.value;
        else if (key === "style")
            lessonBuilderOptions.style = select.value;
        else if (key === "sourcePolicy")
            lessonBuilderOptions.sourcePolicy = select.value;
        else if (key === "visualDiversity")
            lessonBuilderOptions.visualDiversity = select.value;
        else if (key === "interactionPreference")
            lessonBuilderOptions.interactionPreference = select.value;
        else
            lessonBuilderOptions.mediaPreference = select.value;
    }));
    document.querySelector("#blueprint-title-input")?.addEventListener("input", event => { if (lessonBlueprint)
        lessonBlueprint.title = event.target.value; });
    document.querySelectorAll("[data-builder-section-title]").forEach(input => input.addEventListener("input", () => { if (!lessonBlueprint)
        return; const section = lessonBlueprint.sections[Number(input.dataset.builderSectionTitle)]; if (section)
        section.title = input.value; }));
    document.querySelectorAll("[data-builder-section-semantic]").forEach(select => select.addEventListener("change", () => { if (!lessonBlueprint)
        return; const section = lessonBlueprint.sections[Number(select.dataset.builderSectionSemantic)]; if (section)
        section.semantic = select.value; }));
    const findBuilderBlock = (id) => lessonBlueprint ? allBlueprintBlocks(lessonBlueprint).find(block => block.id === id) : undefined;
    document.querySelectorAll("[data-builder-block-text]").forEach(input => input.addEventListener("input", () => { const block = findBuilderBlock(input.dataset.builderBlockText); if (block)
        block.text = input.value; }));
    document.querySelectorAll("[data-builder-block-kind]").forEach(select => select.addEventListener("change", () => { const block = findBuilderBlock(select.dataset.builderBlockKind); if (block)
        block.kind = select.value; }));
    document.querySelectorAll("[data-builder-must-keep]").forEach(input => input.addEventListener("change", () => { const block = findBuilderBlock(input.dataset.builderMustKeep); if (block) {
        block.mustKeep = input.checked;
        block.importance = input.checked ? "high" : "normal";
        input.closest(".builder-block")?.classList.toggle("must-keep", input.checked);
    } }));
    document.querySelectorAll("[data-story-type]").forEach(select => select.addEventListener("change", () => { const card = lessonStoryboard?.cards[Number(select.dataset.storyType)]; if (card)
        card.type = select.value; }));
    document.querySelectorAll("[data-story-recipe]").forEach(select => select.addEventListener("change", () => { const card = lessonStoryboard?.cards[Number(select.dataset.storyRecipe)]; if (card?.director) {
        card.director.recipeId = select.value;
        card.director.recipeLabel = recipeLabel(card.director.recipeId);
        render();
    } }));
    document.querySelectorAll("[data-story-action]").forEach(button => button.addEventListener("click", event => {
        event.stopPropagation();
        if (!lessonStoryboard)
            return;
        const card = button.closest("[data-story-index]");
        if (!card)
            return;
        const index = Number(card.dataset.storyIndex);
        const action = button.dataset.storyAction;
        if (action === "up" && index > 0)
            [lessonStoryboard.cards[index - 1], lessonStoryboard.cards[index]] = [lessonStoryboard.cards[index], lessonStoryboard.cards[index - 1]];
        else if (action === "down" && index < lessonStoryboard.cards.length - 1)
            [lessonStoryboard.cards[index + 1], lessonStoryboard.cards[index]] = [lessonStoryboard.cards[index], lessonStoryboard.cards[index + 1]];
        else if (action === "delete" && lessonStoryboard.cards.length > 1)
            lessonStoryboard.cards.splice(index, 1);
        lessonStoryboard.stats.slides = lessonStoryboard.cards.length;
        lessonStoryboard.director.coverage = recomputeCoverage(lessonBlueprint, lessonStoryboard);
        render();
    }));
    document.querySelectorAll(".storyboard-card").forEach(card => {
        card.addEventListener("dragstart", event => { event.dataTransfer?.setData("application/x-ecs-story-index", card.dataset.storyIndex); card.classList.add("dragging"); });
        card.addEventListener("dragend", () => card.classList.remove("dragging"));
        card.addEventListener("dragover", event => { event.preventDefault(); card.classList.add("drag-over"); });
        card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
        card.addEventListener("drop", event => { event.preventDefault(); card.classList.remove("drag-over"); if (!lessonStoryboard)
            return; const from = Number(event.dataTransfer?.getData("application/x-ecs-story-index")); const to = Number(card.dataset.storyIndex); if (!Number.isInteger(from) || from === to)
            return; const [moved] = lessonStoryboard.cards.splice(from, 1); lessonStoryboard.cards.splice(to, 0, moved); lessonStoryboard.director.coverage = recomputeCoverage(lessonBlueprint, lessonStoryboard); render(); });
    });
    const lessonBackdrop = document.querySelector("#lesson-builder-backdrop");
    lessonBackdrop?.addEventListener("click", event => { if (event.target === lessonBackdrop) {
        lessonBuilderOpen = false;
        render();
    } });
    document.querySelectorAll("[data-smart-layout]").forEach((button) => button.addEventListener("click", () => applySmartLayout(button.dataset.smartLayout)));
    document.querySelectorAll("[data-template-id]").forEach((button) => button.addEventListener("click", () => addTemplateSlide(button.dataset.templateId)));
    const smartBackdrop = document.querySelector("#smart-design-backdrop");
    smartBackdrop?.addEventListener("click", (event) => { if (event.target === smartBackdrop) {
        smartDesignOpen = false;
        render();
    } });
    bindLegacyInspectorControls(document);
    document.querySelectorAll(".legacy-state-thumb-frame").forEach(frame => {
        const slide = currentProject().slides.find(item => item.id === frame.dataset.legacyStateThumbSlide);
        const stateId = frame.dataset.legacyStateThumbId;
        if (!slide || !stateId)
            return;
        try {
            frame.srcdoc = legacyStateHtml(slide, stateId, true);
        }
        catch {
            frame.srcdoc = "<p></p>";
        }
    });
    const exactFrame = document.querySelector("#exact-legacy-frame");
    if (exactFrame) {
        const slide = currentSlide();
        if (slide) {
            const key = legacyFrameKey(slide);
            if (exactFrame.dataset.ecsHydratedKey !== key) {
                exactFrame.dataset.ecsHydratedKey = key;
                exactFrame.srcdoc = materializeExactSlideHtml(slide, isLegacyPatchEditMode(slide));
            }
        }
        bindExactEditorFrame(exactFrame);
    }
    const legacyCaptureFrame = document.querySelector("#legacy-capture-frame");
    if (legacyCaptureFrame) {
        const slide = currentProject().slides.find(item => item.id === legacyCaptureSlideId), source = slide?.source?.legacyCaptureSource;
        if (slide && source)
            legacyCaptureFrame.srcdoc = buildLegacyCaptureSandboxHtml(source, currentProject().assets, legacyCaptureChannel, slide.source?.legacyCaptureScreenIndex);
    }
    const legacyCaptureBackdrop = document.querySelector("#legacy-capture-backdrop");
    legacyCaptureBackdrop?.addEventListener("click", event => { if (event.target === legacyCaptureBackdrop) {
        legacyCaptureOpen = false;
        legacyCaptureBodies = [];
        legacyCaptureKinds = [];
        legacyCaptureMedia = [];
        legacyCaptureAtMs = [];
        legacyCaptureKeys = [];
        legacyCaptureLastAcceptedAt = 0;
        legacyCaptureChannel = "";
        render();
    } });
    const fidelityFrame = document.querySelector("#fidelity-reference-frame");
    if (fidelityFrame) {
        const slide = currentSlide(), ref = slide?.source?.fidelity?.reference;
        fidelityFrame.srcdoc = slide && isExactLegacyCapable(slide) ? materializeExactSlideHtml(slide, false) : (ref?.html ?? "<p>لا يوجد مرجع محفوظ.</p>");
    }
    const fidelityEditFrame = document.querySelector("#fidelity-edit-frame");
    if (fidelityEditFrame) {
        const slide = currentSlide();
        if (slide)
            fidelityEditFrame.srcdoc = materializeExactSlideHtml(slide, true);
    }
    const fidelityBackdrop = document.querySelector("#fidelity-backdrop");
    fidelityBackdrop?.addEventListener("click", event => { if (event.target === fidelityBackdrop) {
        fidelityOpen = false;
        render();
    } });
    const hubBackdrop = document.querySelector("#project-hub-backdrop");
    hubBackdrop?.addEventListener("click", (event) => { if (event.target === hubBackdrop) {
        projectHubOpen = false;
        mergeEntries = [];
        render();
    } });
    document.querySelectorAll("[data-recent-open]").forEach(button => button.addEventListener("click", () => {
        const kind = button.dataset.recentKind || "project";
        projectHubOpen = false;
        render();
        if (kind === "show") {
            void openShow();
            return;
        }
        if (isDesktopRuntime())
            void openProjectNative();
        else
            openInput.click();
    }));
    document.querySelectorAll("[data-recent-remove]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); removeRecentWorkspace(button.dataset.recentRemove || ""); render(); }));
    document.querySelectorAll("[data-merge-action]").forEach((button) => button.addEventListener("click", (event) => {
        event.stopPropagation();
        const card = button.closest("[data-merge-index]");
        if (!card)
            return;
        const index = Number(card.dataset.mergeIndex);
        const entry = mergeEntries[index];
        if (!entry)
            return;
        const action = button.dataset.mergeAction;
        if (action === "all")
            entry.selected = new Set(entry.project.slides.map((slide) => slide.id));
        else if (action === "none")
            entry.selected.clear();
        else if (action === "up" && index > 0)
            [mergeEntries[index - 1], mergeEntries[index]] = [mergeEntries[index], mergeEntries[index - 1]];
        else if (action === "down" && index < mergeEntries.length - 1)
            [mergeEntries[index + 1], mergeEntries[index]] = [mergeEntries[index], mergeEntries[index + 1]];
        render();
    }));
    document.querySelectorAll("[data-merge-slide]").forEach((checkbox) => checkbox.addEventListener("change", () => {
        const card = checkbox.closest("[data-merge-index]");
        if (!card)
            return;
        const entry = mergeEntries[Number(card.dataset.mergeIndex)];
        if (!entry)
            return;
        const slideId = checkbox.dataset.mergeSlide;
        if (checkbox.checked)
            entry.selected.add(slideId);
        else
            entry.selected.delete(slideId);
        render();
    }));
    const canvasArea = document.querySelector("#canvas-area");
    canvasArea?.addEventListener("wheel", event => { if (!event.ctrlKey && !event.metaKey)
        return; event.preventDefault(); zoomLevel = Math.max(.35, Math.min(2.5, zoomLevel + (event.deltaY < 0 ? .08 : -.08))); refreshViewportUi(); }, { passive: false });
    canvasArea?.addEventListener("pointerdown", event => {
        if (!(spacePressed || event.button === 1))
            return;
        event.preventDefault();
        const sx = event.clientX, sy = event.clientY, startPanX = panX, startPanY = panY;
        const shell = document.querySelector("#canvas-shell");
        const move = (ev) => { panX = startPanX + (ev.clientX - sx); panY = startPanY + (ev.clientY - sy); if (shell)
            shell.style.transform = `translate(${panX}px,${panY}px) scale(${zoomLevel})`; };
        const up = () => { window.removeEventListener("pointermove", move); refreshViewportUi(); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
    });
    const canvasForMenu = document.querySelector("#canvas");
    canvasForMenu?.addEventListener("contextmenu", event => { event.preventDefault(); const target = event.target.closest("[data-element-id]"); if (target) {
        const id = target.dataset.elementId;
        if (!selectedElementIds.has(id))
            setSelection(id);
    } contextMenu = { x: event.clientX, y: event.clientY, elementId: target?.dataset.elementId }; render(); });
    document.addEventListener("pointerdown", event => { if (contextMenu && !event.target.closest("#context-menu")) {
        contextMenu = null;
    } }, { once: true });
    document.querySelectorAll("[data-timeline-select]").forEach((row) => row.addEventListener("click", () => { legacyNodeSelection = null; setSelection(row.dataset.timelineSelect); refreshNativeSelectionUi(); }));
    document.querySelectorAll('[data-timeline-seek]').forEach(track => track.addEventListener('pointerdown', event => {
        if (event.target.closest('button,.timeline-bar,.trim-handle'))
            return;
        const bounds = track.getBoundingClientRect(), total = slideDuration(currentSlide());
        timelinePlayheadMs = Math.max(0, Math.min(total, (event.clientX - bounds.left) / Math.max(1, bounds.width) * total));
        refreshTimelinePlayheadUi();
    }));
    document.querySelectorAll("[data-trim-element]").forEach((handle) => handle.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const elementId = handle.dataset.trimElement;
        const edge = handle.dataset.trimHandle;
        const element = currentSlide().elements.find(e => e.id === elementId);
        if (!element || (element.type !== "video" && element.type !== "audio"))
            return;
        setSelection(elementId);
        const track = handle.closest(".timeline-track");
        const bounds = track.getBoundingClientRect();
        const total = slideDuration(currentSlide());
        const startX = event.clientX;
        const originalTimeline = element.timelineStartMs ?? 0;
        const originalStart = element.startAt;
        const asset = assetById(element.assetId);
        const inferredEnd = element.endAt ?? (asset?.durationMs != null ? asset.durationMs / 1000 : element.startAt + 5);
        const originalEnd = inferredEnd;
        store.beginContinuous();
        const move = (ev) => {
            const deltaMs = (ev.clientX - startX) / Math.max(1, bounds.width) * total;
            const deltaSec = deltaMs / 1000;
            if (edge === "start") {
                const maxStart = Math.max(0.05, originalEnd - .05);
                const nextStart = Math.max(0, Math.min(maxStart, originalStart + deltaSec));
                const consumedMs = (nextStart - originalStart) * 1000;
                const nextTimeline = Math.max(0, originalTimeline + consumedMs);
                const commands = [
                    element.type === "video" ? { type: "video.setStartAt", slideId: activeSlideId, elementId, startAt: nextStart } : { type: "audio.setStartAt", slideId: activeSlideId, elementId, startAt: nextStart },
                    element.type === "video" ? { type: "video.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: nextTimeline } : { type: "audio.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: nextTimeline }
                ];
                store.dispatchContinuous({ type: "batch", commands });
            }
            else {
                const assetEnd = asset?.durationMs != null ? asset.durationMs / 1000 : Number.POSITIVE_INFINITY;
                const nextEnd = Math.max(element.startAt + .05, Math.min(assetEnd, originalEnd + deltaSec));
                store.dispatchContinuous(element.type === "video" ? { type: "video.setEndAt", slideId: activeSlideId, elementId, endAt: nextEnd } : { type: "audio.setEndAt", slideId: activeSlideId, elementId, endAt: nextEnd });
            }
        };
        const up = () => { window.removeEventListener("pointermove", move); const final = currentSlide().elements.find(e => e.id === elementId); if (final && (final.type === "video" || final.type === "audio")) {
            const commands = [final.type === "video" ? { type: "video.setStartAt", slideId: activeSlideId, elementId, startAt: final.startAt } : { type: "audio.setStartAt", slideId: activeSlideId, elementId, startAt: final.startAt }, final.type === "video" ? { type: "video.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: final.timelineStartMs ?? 0 } : { type: "audio.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: final.timelineStartMs ?? 0 }, final.type === "video" ? { type: "video.setEndAt", slideId: activeSlideId, elementId, endAt: final.endAt } : { type: "audio.setEndAt", slideId: activeSlideId, elementId, endAt: final.endAt }];
            queueRecoveryCommand({ type: "batch", commands });
        } render(); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
    }));
    document.querySelectorAll("[data-voice-trim]").forEach((handle) => handle.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const voice = currentSlide().voiceOver;
        if (!voice)
            return;
        const edge = handle.dataset.voiceTrim;
        const track = handle.closest(".timeline-track");
        const bounds = track.getBoundingClientRect();
        const total = slideDuration(currentSlide());
        const startX = event.clientX;
        const originalTimeline = voice.timelineStartMs ?? 0;
        const originalStart = voice.startAt;
        const asset = assetById(voice.assetId);
        const originalEnd = voice.endAt ?? (asset?.durationMs != null ? asset.durationMs / 1000 : voice.startAt + 5);
        store.beginContinuous();
        const move = (ev) => {
            const deltaMs = (ev.clientX - startX) / Math.max(1, bounds.width) * total;
            const deltaSec = deltaMs / 1000;
            const live = currentSlide().voiceOver;
            if (!live)
                return;
            if (edge === "start") {
                const nextStart = Math.max(0, Math.min(originalEnd - .05, originalStart + deltaSec));
                const next = { ...live, startAt: nextStart, timelineStartMs: Math.max(0, originalTimeline + (nextStart - originalStart) * 1000) };
                store.dispatchContinuous({ type: "slide.setVoiceOver", slideId: activeSlideId, voiceOver: next });
            }
            else {
                const assetEnd = asset?.durationMs != null ? asset.durationMs / 1000 : Number.POSITIVE_INFINITY;
                const nextEnd = Math.max(live.startAt + .05, Math.min(assetEnd, originalEnd + deltaSec));
                store.dispatchContinuous({ type: "slide.setVoiceOver", slideId: activeSlideId, voiceOver: { ...live, endAt: nextEnd } });
            }
        };
        const up = () => { window.removeEventListener("pointermove", move); const final = currentSlide().voiceOver; if (final)
            queueRecoveryCommand({ type: "slide.setVoiceOver", slideId: activeSlideId, voiceOver: structuredClone(final) }); render(); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
    }));
    document.querySelectorAll("[data-timeline-voice]").forEach((bar) => bar.addEventListener("pointerdown", (event) => {
        if (event.target.closest(".trim-handle"))
            return;
        event.preventDefault();
        event.stopPropagation();
        const voice = currentSlide().voiceOver;
        if (!voice)
            return;
        const track = bar.parentElement, bounds = track.getBoundingClientRect(), total = slideDuration(currentSlide());
        const startX = event.clientX, original = voice.timelineStartMs ?? 0;
        store.beginContinuous();
        const move = (ev) => { const delta = (ev.clientX - startX) / Math.max(1, bounds.width) * total; const live = currentSlide().voiceOver; if (live)
            store.dispatchContinuous({ type: "slide.setVoiceOver", slideId: activeSlideId, voiceOver: { ...live, timelineStartMs: Math.max(0, original + delta) } }); };
        const up = () => { window.removeEventListener("pointermove", move); const final = currentSlide().voiceOver; if (final)
            queueRecoveryCommand({ type: "slide.setVoiceOver", slideId: activeSlideId, voiceOver: structuredClone(final) }); render(); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
    }));
    document.querySelectorAll("[data-timeline-element]").forEach((bar) => bar.addEventListener("pointerdown", (event) => {
        if (event.target.closest(".trim-handle"))
            return;
        event.preventDefault();
        event.stopPropagation();
        const elementId = bar.dataset.timelineElement;
        setSelection(elementId);
        const element = currentSlide().elements.find(e => e.id === elementId);
        if (!element)
            return;
        const anim = animationOf(element);
        const track = bar.parentElement;
        const bounds = track.getBoundingClientRect();
        const total = slideDuration(currentSlide());
        const startX = event.clientX;
        const mediaMode = bar.dataset.timelineMode === "media" && (element.type === "video" || element.type === "audio");
        const startDelay = mediaMode ? (element.timelineStartMs ?? 0) : anim.delayMs;
        store.beginContinuous();
        const move = (ev) => { const delta = (ev.clientX - startX) / Math.max(1, bounds.width) * total; const next = Math.max(0, Math.min(total - 80, startDelay + delta)); if (mediaMode) {
            store.dispatchContinuous(element.type === "video" ? { type: "video.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: next } : { type: "audio.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: next });
        }
        else {
            store.dispatchContinuous({ type: "element.setAnimation", slideId: activeSlideId, elementId, enabled: true, entrance: anim.entrance, delayMs: next, durationMs: anim.durationMs, revealOrder: anim.revealOrder });
        } };
        const up = () => { window.removeEventListener("pointermove", move); const final = currentSlide().elements.find(e => e.id === elementId); if (final) {
            if (mediaMode && (final.type === "video" || final.type === "audio"))
                queueRecoveryCommand(final.type === "video" ? { type: "video.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: final.timelineStartMs ?? 0 } : { type: "audio.setTimelineStartMs", slideId: activeSlideId, elementId, timelineStartMs: final.timelineStartMs ?? 0 });
            else
                queueRecoveryCommand({ type: "element.setAnimation", slideId: activeSlideId, elementId, enabled: !!final.animation?.enabled, entrance: final.animation?.entrance ?? "none", delayMs: final.animation?.delayMs ?? 0, durationMs: final.animation?.durationMs ?? 500, revealOrder: final.animation?.revealOrder ?? 0 });
        } render(); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
    }));
    const backdrop = document.querySelector("#palette-backdrop");
    backdrop?.addEventListener("click", (event) => { if (event.target === backdrop) {
        paletteOpen = false;
        render();
    } });
}
function applyProperty(prop, input) {
    const slide = currentSlide();
    const element = selectedElement();
    const field = input;
    const value = field.value;
    const checked = field.checked;
    const n = Number(value);
    if (prop === "slide-name")
        return dispatch({ type: "slide.rename", slideId: slide.id, name: value });
    if (prop === "slide-bg")
        return dispatch({ type: "slide.setBackground", slideId: slide.id, background: { type: "color", value } });
    if (prop === "slide-duration")
        return dispatch({ type: "slide.setDurationMs", slideId: slide.id, durationMs: Math.max(1, n) * 1000 });
    if (prop === "slide-transition")
        return dispatch({ type: "slide.setTransition", slideId: slide.id, transition: { type: value, durationMs: slide.transition?.durationMs ?? 350 } });
    if (prop === "voice-timeline-start" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, timelineStartMs: Math.max(0, n * 1000) } });
    if (prop === "voice-start" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, startAt: Math.max(0, n) } });
    if (prop === "voice-end" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, endAt: value === "" ? undefined : Math.max(0, n) } });
    if (prop === "voice-volume" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, volume: Math.max(0, Math.min(1, n / 100)) } });
    if (prop === "voice-fade-in" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, fadeInMs: Math.max(0, n * 1000) } });
    if (prop === "voice-fade-out" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, fadeOutMs: Math.max(0, n * 1000) } });
    if (prop === "voice-autoplay" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, autoplay: checked } });
    if (prop === "voice-loop" && slide.voiceOver)
        return dispatch({ type: "slide.setVoiceOver", slideId: slide.id, voiceOver: { ...slide.voiceOver, loop: checked } });
    if (!element)
        return;
    if (prop === "x")
        dispatch({ type: "element.move", slideId: slide.id, elementId: element.id, x: n, y: element.rect.y });
    else if (prop === "y")
        dispatch({ type: "element.move", slideId: slide.id, elementId: element.id, x: element.rect.x, y: n });
    else if (prop === "width")
        dispatch({ type: "element.resize", slideId: slide.id, elementId: element.id, width: n, height: element.rect.height });
    else if (prop === "height")
        dispatch({ type: "element.resize", slideId: slide.id, elementId: element.id, width: element.rect.width, height: n });
    else if (prop === "opacity")
        dispatch({ type: "element.setOpacity", slideId: slide.id, elementId: element.id, opacity: n / 100 });
    else if (prop === "anim-enabled" || prop === "anim-entrance" || prop === "anim-delay" || prop === "anim-duration" || prop === "anim-order") {
        const anim = animationOf(element);
        dispatch({ type: "element.setAnimation", slideId: slide.id, elementId: element.id, enabled: prop === "anim-enabled" ? checked : anim.enabled, entrance: prop === "anim-entrance" ? value : anim.entrance, delayMs: prop === "anim-delay" ? Math.max(0, n * 1000) : anim.delayMs, durationMs: prop === "anim-duration" ? Math.max(80, n * 1000) : anim.durationMs, revealOrder: prop === "anim-order" ? Math.max(0, Math.floor(n)) : anim.revealOrder });
    }
    else if (element.type === "text") {
        if (prop === "text")
            dispatch({ type: "text.setContent", slideId: slide.id, elementId: element.id, text: value });
        else if (prop === "font-family")
            dispatch({ type: "text.setFontFamily", slideId: slide.id, elementId: element.id, fontFamily: value });
        else if (prop === "font-size")
            dispatch({ type: "text.setFontSize", slideId: slide.id, elementId: element.id, fontSize: n });
        else if (prop === "font-weight")
            dispatch({ type: "text.setFontWeight", slideId: slide.id, elementId: element.id, fontWeight: n });
        else if (prop === "text-color")
            dispatch({ type: "text.setColor", slideId: slide.id, elementId: element.id, color: value });
        else if (prop === "line-height")
            dispatch({ type: "text.setLineHeight", slideId: slide.id, elementId: element.id, lineHeight: n });
        else if (prop === "text-autofit")
            dispatch({ type: "text.setAutoFit", slideId: slide.id, elementId: element.id, autoFit: checked });
    }
    else if (element.type === "image") {
        if (prop === "radius")
            dispatch({ type: "image.setBorderRadius", slideId: slide.id, elementId: element.id, borderRadius: n });
    }
    else if (element.type === "video") {
        if (prop === "media-timeline-start")
            dispatch({ type: "video.setTimelineStartMs", slideId: slide.id, elementId: element.id, timelineStartMs: Math.max(0, n * 1000) });
        else if (prop === "media-start")
            dispatch({ type: "video.setStartAt", slideId: slide.id, elementId: element.id, startAt: n });
        else if (prop === "media-end")
            dispatch({ type: "video.setEndAt", slideId: slide.id, elementId: element.id, endAt: value === "" ? undefined : n });
        else if (prop === "media-volume")
            dispatch({ type: "video.setVolume", slideId: slide.id, elementId: element.id, volume: n / 100 });
        else if (prop === "media-fade-in")
            dispatch({ type: "video.setFade", slideId: slide.id, elementId: element.id, fadeInMs: Math.max(0, n * 1000), fadeOutMs: element.fadeOutMs });
        else if (prop === "media-fade-out")
            dispatch({ type: "video.setFade", slideId: slide.id, elementId: element.id, fadeInMs: element.fadeInMs, fadeOutMs: Math.max(0, n * 1000) });
        else if (prop === "media-rate")
            dispatch({ type: "video.setPlaybackRate", slideId: slide.id, elementId: element.id, playbackRate: n });
        else if (prop === "media-radius")
            dispatch({ type: "video.setBorderRadius", slideId: slide.id, elementId: element.id, borderRadius: n });
        else if (prop === "media-autoplay")
            dispatch({ type: "video.setAutoplay", slideId: slide.id, elementId: element.id, autoplay: checked });
        else if (prop === "media-muted")
            dispatch({ type: "video.setMuted", slideId: slide.id, elementId: element.id, muted: checked });
        else if (prop === "media-loop")
            dispatch({ type: "video.setLoop", slideId: slide.id, elementId: element.id, loop: checked });
        else if (prop === "media-controls")
            dispatch({ type: "video.setControls", slideId: slide.id, elementId: element.id, controls: checked });
    }
    else if (element.type === "audio") {
        if (prop === "media-timeline-start")
            dispatch({ type: "audio.setTimelineStartMs", slideId: slide.id, elementId: element.id, timelineStartMs: Math.max(0, n * 1000) });
        else if (prop === "media-start")
            dispatch({ type: "audio.setStartAt", slideId: slide.id, elementId: element.id, startAt: n });
        else if (prop === "media-end")
            dispatch({ type: "audio.setEndAt", slideId: slide.id, elementId: element.id, endAt: value === "" ? undefined : n });
        else if (prop === "media-volume")
            dispatch({ type: "audio.setVolume", slideId: slide.id, elementId: element.id, volume: n / 100 });
        else if (prop === "media-fade-in")
            dispatch({ type: "audio.setFade", slideId: slide.id, elementId: element.id, fadeInMs: Math.max(0, n * 1000), fadeOutMs: element.fadeOutMs });
        else if (prop === "media-fade-out")
            dispatch({ type: "audio.setFade", slideId: slide.id, elementId: element.id, fadeInMs: element.fadeInMs, fadeOutMs: Math.max(0, n * 1000) });
        else if (prop === "audio-role")
            dispatch({ type: "audio.setTrackRole", slideId: slide.id, elementId: element.id, trackRole: value });
        else if (prop === "audio-duck")
            dispatch({ type: "audio.setDuckUnderVoiceOver", slideId: slide.id, elementId: element.id, duckUnderVoiceOver: checked });
        else if (prop === "media-autoplay")
            dispatch({ type: "audio.setAutoplay", slideId: slide.id, elementId: element.id, autoplay: checked });
        else if (prop === "media-loop")
            dispatch({ type: "audio.setLoop", slideId: slide.id, elementId: element.id, loop: checked });
        else if (prop === "media-controls")
            dispatch({ type: "audio.setControls", slideId: slide.id, elementId: element.id, controls: checked });
    }
    else if (element.type === "card") {
        if (prop === "card-title")
            dispatch({ type: "card.setTitle", slideId: slide.id, elementId: element.id, title: value });
        else if (prop === "card-body")
            dispatch({ type: "card.setBody", slideId: slide.id, elementId: element.id, body: value });
        else if (prop === "card-bg")
            dispatch({ type: "card.setBackground", slideId: slide.id, elementId: element.id, background: value });
        else if (prop === "card-accent")
            dispatch({ type: "card.setAccentColor", slideId: slide.id, elementId: element.id, accentColor: value });
        else if (prop === "card-radius")
            dispatch({ type: "card.setBorderRadius", slideId: slide.id, elementId: element.id, borderRadius: n });
    }
    else if (element.type === "shape") {
        if (prop === "shape-fill")
            dispatch({ type: "shape.setFill", slideId: slide.id, elementId: element.id, fill: value });
        else if (prop === "shape-border")
            dispatch({ type: "shape.setBorderColor", slideId: slide.id, elementId: element.id, borderColor: value });
        else if (prop === "shape-border-width")
            dispatch({ type: "shape.setBorderWidth", slideId: slide.id, elementId: element.id, borderWidth: n });
        else if (prop === "shape-radius")
            dispatch({ type: "shape.setBorderRadius", slideId: slide.id, elementId: element.id, borderRadius: n });
    }
    else if (element.type === "question") {
        if (prop === "question-text")
            dispatch({ type: "question.setQuestion", slideId: slide.id, elementId: element.id, question: value });
        else if (prop === "question-explanation")
            dispatch({ type: "question.setExplanation", slideId: slide.id, elementId: element.id, explanation: value });
        else if (prop === "question-show-answer")
            dispatch({ type: "question.setShowAnswer", slideId: slide.id, elementId: element.id, showAnswer: checked });
        else if (prop === "question-accent")
            dispatch({ type: "question.setAccentColor", slideId: slide.id, elementId: element.id, accentColor: value });
    }
    else if (element.type === "note") {
        if (prop === "note-text")
            dispatch({ type: "note.setText", slideId: slide.id, elementId: element.id, text: value });
    }
    else if (element.type === "comparison") {
        if (prop === "comparison-accent")
            dispatch({ type: "comparison.setAccentColor", slideId: slide.id, elementId: element.id, accentColor: value });
    }
    else if (element.type === "reading") {
        if (prop === "reading-title")
            dispatch({ type: "reading.setTitle", slideId: slide.id, elementId: element.id, title: value });
        else if (prop === "reading-passage")
            dispatch({ type: "reading.setPassage", slideId: slide.id, elementId: element.id, passage: value });
        else if (prop === "reading-accent")
            dispatch({ type: "reading.setAccentColor", slideId: slide.id, elementId: element.id, accentColor: value });
    }
}
function onCanvasPointerDown(event) {
    const target = event.target;
    if (target.closest(".selection-toolbar"))
        return;
    const elementNode = target.closest("[data-element-id]");
    if (!elementNode)
        return;
    event.preventDefault();
    event.stopPropagation();
    const clickedId = elementNode.dataset.elementId;
    legacyNodeSelection = null;
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    if (additive) {
        setSelection(clickedId, true);
        refreshNativeSelectionUi();
        return;
    }
    if (!selectedElementIds.has(clickedId))
        setSelection(clickedId, false);
    const element = currentSlide().elements.find(e => e.id === clickedId);
    if (!element) {
        refreshNativeSelectionUi();
        return;
    }
    if (element.locked) {
        refreshNativeSelectionUi();
        status("العنصر مقفول");
        return;
    }
    const canvas = document.querySelector("#canvas");
    const bounds = canvas.getBoundingClientRect();
    const corner = target.dataset.corner;
    const moveIds = corner ? [clickedId] : [...selectedElementIds].filter(id => !currentSlide().elements.find(e => e.id === id)?.locked);
    const startRects = new Map(moveIds.map(id => { const e = currentSlide().elements.find(x => x.id === id); return [id, { x: e.rect.x, y: e.rect.y, width: e.rect.width, height: e.rect.height }]; }));
    dragState = { mode: corner ? "resize" : "move", slideId: activeSlideId, elementId: clickedId, elementIds: moveIds, startX: event.clientX, startY: event.clientY, startRect: { x: element.rect.x, y: element.rect.y, width: element.rect.width, height: element.rect.height }, startRects, corner, scaleX: currentProject().canvas.width / bounds.width, scaleY: currentProject().canvas.height / bounds.height, pendingRects: new Map(startRects) };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp, { once: true });
}
function paintTransientRect(id, rect) {
    const node = document.querySelector(`[data-element-id="${CSS.escape(id)}"]`);
    if (!node)
        return;
    node.style.left = `${rect.x / 16}%`;
    node.style.top = `${rect.y / 9}%`;
    node.style.width = `${rect.width / 16}%`;
    node.style.height = `${rect.height / 9}%`;
}
function paintSnapGuidesTransient(guides) {
    const canvas = document.querySelector("#canvas");
    if (!canvas)
        return;
    canvas.querySelectorAll(".snap-guide.transient").forEach(n => n.remove());
    for (const guide of guides) {
        const line = document.createElement("div");
        line.className = `snap-guide transient ${guide.axis === "x" ? "vertical" : "horizontal"} ${guide.kind}`;
        if (guide.axis === "x")
            line.style.left = `${guide.value / 16}%`;
        else
            line.style.top = `${guide.value / 9}%`;
        canvas.appendChild(line);
    }
}
function onPointerMove(event) {
    if (!dragState)
        return;
    const dx = (event.clientX - dragState.startX) * dragState.scaleX;
    const dy = (event.clientY - dragState.startY) * dragState.scaleY;
    const r = dragState.startRect;
    if (dragState.mode === "move") {
        const raw = { x: r.x + dx, y: r.y + dy, width: r.width, height: r.height };
        const moving = new Set(dragState.elementIds);
        const others = currentSlide().elements.filter((element) => !moving.has(element.id));
        const snapped = snapMovingRect(raw, currentProject().canvas, others, event.altKey ? 0 : 10);
        snapGuides = snapped.guides;
        paintSnapGuidesTransient(snapGuides);
        const finalDx = snapped.x - r.x, finalDy = snapped.y - r.y;
        for (const id of dragState.elementIds) {
            const sr = dragState.startRects.get(id);
            if (!sr)
                continue;
            const next = { ...sr, x: sr.x + finalDx, y: sr.y + finalDy };
            dragState.pendingRects.set(id, next);
            paintTransientRect(id, next);
        }
    }
    else {
        snapGuides = [];
        paintSnapGuidesTransient([]);
        let x = r.x, y = r.y, w = r.width, h = r.height;
        if (dragState.corner?.includes("e"))
            w = r.width + dx;
        if (dragState.corner?.includes("s"))
            h = r.height + dy;
        if (dragState.corner?.includes("w")) {
            x = r.x + dx;
            w = r.width - dx;
        }
        if (dragState.corner?.includes("n")) {
            y = r.y + dy;
            h = r.height - dy;
        }
        if (w < 20) {
            w = 20;
            x = r.x + r.width - 20;
        }
        if (h < 20) {
            h = 20;
            y = r.y + r.height - 20;
        }
        const next = { x, y, width: w, height: h };
        dragState.pendingRects.set(dragState.elementId, next);
        paintTransientRect(dragState.elementId, next);
    }
}
function onPointerUp() {
    if (!dragState)
        return;
    const state = dragState;
    dragState = null;
    snapGuides = [];
    window.removeEventListener("pointermove", onPointerMove);
    paintSnapGuidesTransient([]);
    const commands = [];
    for (const [id, next] of state.pendingRects) {
        const before = state.startRects.get(id);
        if (!before)
            continue;
        if (before.x !== next.x || before.y !== next.y)
            commands.push({ type: "element.move", slideId: state.slideId, elementId: id, x: next.x, y: next.y });
        if ((before.width !== next.width || before.height !== next.height) && id === state.elementId)
            commands.push({ type: "element.resize", slideId: state.slideId, elementId: id, width: next.width, height: next.height });
    }
    if (commands.length)
        dispatch({ type: "batch", commands });
    else
        refreshNativeSelectionUi();
}
function nudgeSelected(dx, dy) {
    const elements = selectedElements().filter(e => !e.locked);
    if (!elements.length)
        return;
    dispatch({ type: "batch", commands: elements.map(element => ({ type: "element.move", slideId: activeSlideId, elementId: element.id, x: element.rect.x + dx, y: element.rect.y + dy })) });
}
openInput.addEventListener("change", () => { const file = openInput.files?.[0]; if (file)
    void openProject(file); openInput.value = ""; });
imageInput.addEventListener("change", () => { const file = imageInput.files?.[0]; if (file)
    void addImage(file); imageInput.value = ""; });
videoInput.addEventListener("change", () => { const file = videoInput.files?.[0]; if (file)
    void addMediaAsset(file, "video"); videoInput.value = ""; });
audioInput.addEventListener("change", () => { const file = audioInput.files?.[0]; if (file)
    void addMediaAsset(file, "audio"); audioInput.value = ""; });
bgImageInput.addEventListener("change", () => { const file = bgImageInput.files?.[0]; if (file)
    void setBackgroundMedia(file, "image"); bgImageInput.value = ""; });
bgVideoInput.addEventListener("change", () => { const file = bgVideoInput.files?.[0]; if (file)
    void setBackgroundMedia(file, "video"); bgVideoInput.value = ""; });
voiceoverInput.addEventListener("change", () => { const file = voiceoverInput.files?.[0]; if (file)
    void setVoiceOver(file); voiceoverInput.value = ""; });
mergeInput.addEventListener("change", () => { const files = Array.from(mergeInput.files ?? []); if (files.length)
    void prepareMerge(files); mergeInput.value = ""; });
legacyInput.addEventListener("change", () => { const file = legacyInput.files?.[0]; if (file)
    void importLegacyHtml(file); legacyInput.value = ""; });
packageInput.addEventListener("change", () => { const file = packageInput.files?.[0]; if (file)
    void importFullPackage(file); packageInput.value = ""; });
lessonSourceInput.addEventListener("change", () => { const file = lessonSourceInput.files?.[0]; if (file)
    void (async () => { try {
        const result = await extractSourceDocument(file);
        lessonBuilderText = result.text;
        lessonSourceName = result.fileName;
        lessonSourceWarnings = result.warnings;
        lessonBlueprint = null;
        lessonStoryboard = null;
        lessonBuilderStage = "input";
        status(`تم تحميل ${result.fileName} — راجع النص ثم حلله`);
        render();
    }
    catch (error) {
        status(error instanceof Error ? error.message : String(error));
    }
    finally {
        lessonSourceInput.value = "";
    } })(); });
componentImportInput.addEventListener("change", () => { const file = componentImportInput.files?.[0]; if (file)
    void importComponentFile(file); componentImportInput.value = ""; });
legacyReplaceImageInput.addEventListener("change", () => { const file = legacyReplaceImageInput.files?.[0]; if (file)
    void replaceLegacyImage(file); legacyReplaceImageInput.value = ""; });
legacyReplaceMediaInput.addEventListener("change", () => { const file = legacyReplaceMediaInput.files?.[0]; if (file)
    void replaceLegacyMedia(file); legacyReplaceMediaInput.value = ""; });
legacyBackgroundImageInput.addEventListener("change", () => { const file = legacyBackgroundImageInput.files?.[0]; if (file)
    void replaceLegacyBackgroundImage(file); legacyBackgroundImageInput.value = ""; });
window.addEventListener("keydown", (event) => {
    if (isDesktopRuntime() && !editorUnlocked) {
        event.preventDefault();
        event.stopPropagation();
        return;
    }
    const target = event.target;
    const typing = !!target?.closest("input,textarea,select,[contenteditable=true]");
    const modifier = event.ctrlKey || event.metaKey;
    if (event.key === "Escape" && copilotOpen) {
        event.preventDefault();
        copilotOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && commandApiOpen) {
        event.preventDefault();
        commandApiOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && identityCenterOpen) {
        event.preventDefault();
        identityCenterOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && healthOpen) {
        event.preventDefault();
        healthOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && assetManagerOpen) {
        event.preventDefault();
        assetManagerOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && lessonBuilderOpen) {
        event.preventDefault();
        lessonBuilderOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && fidelityOpen) {
        event.preventDefault();
        fidelityOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && smartDesignOpen) {
        event.preventDefault();
        smartDesignOpen = false;
        render();
        return;
    }
    if (event.key === "Escape" && projectHubOpen) {
        event.preventDefault();
        projectHubOpen = false;
        mergeEntries = [];
        render();
        return;
    }
    if (event.key === "Escape" && paletteOpen) {
        event.preventDefault();
        paletteOpen = false;
        render();
        return;
    }
    if (modifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        paletteOpen = !paletteOpen;
        render();
        return;
    }
    if (modifier && event.key.toLowerCase() === "j") {
        event.preventDefault();
        copilotOpen = !copilotOpen;
        if (copilotOpen) {
            commandApiOpen = false;
            projectHubOpen = false;
            paletteOpen = false;
            copilotScope = (selectedElementIds.size || legacyNodeSelection) ? "selection" : "slide";
        }
        render();
        return;
    }
    if (modifier && event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveCurrentSlideCheckpoint();
        return;
    }
    if (modifier && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveProject();
        return;
    }
    if (modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey)
            redoProject();
        else
            undoProject();
        return;
    }
    if (modifier && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redoProject();
        return;
    }
    if (!typing && modifier && event.key.toLowerCase() === "c") {
        event.preventDefault();
        copySelected();
        return;
    }
    if (!typing && modifier && event.key.toLowerCase() === "v") {
        event.preventDefault();
        pasteClipboard();
        return;
    }
    if (!typing && modifier && event.key.toLowerCase() === "a") {
        event.preventDefault();
        selectedElementIds = new Set(currentSlide().elements.map(e => e.id));
        selectedElementId = currentSlide().elements.at(-1)?.id ?? null;
        render();
        return;
    }
    if (!typing && modifier && event.key.toLowerCase() === "g") {
        event.preventDefault();
        if (event.shiftKey)
            ungroupSelection();
        else
            groupSelection();
        return;
    }
    if (!typing && event.key === " ") {
        spacePressed = true;
        event.preventDefault();
        return;
    }
    if (typing)
        return;
    if (!modifier && event.key.toLowerCase() === "b") {
        event.preventDefault();
        lessonBuilderOpen = true;
        projectHubOpen = false;
        smartDesignOpen = false;
        paletteOpen = false;
        render();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "m") {
        event.preventDefault();
        projectHubOpen = true;
        smartDesignOpen = false;
        mergeEntries = [];
        render();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "d") {
        event.preventDefault();
        smartDesignOpen = true;
        projectHubOpen = false;
        render();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "s") {
        event.preventDefault();
        addSlide();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "t") {
        event.preventDefault();
        addText();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "i") {
        event.preventDefault();
        if (isDesktopRuntime())
            void addImageNative();
        else
            imageInput.click();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "v") {
        event.preventDefault();
        if (isDesktopRuntime())
            void addMediaNative("video");
        else
            videoInput.click();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "a") {
        event.preventDefault();
        if (isDesktopRuntime())
            void addMediaNative("audio");
        else
            audioInput.click();
        return;
    }
    if (!modifier && event.key.toLowerCase() === "p") {
        event.preventDefault();
        void startTeacherMode();
        return;
    }
    if (event.key === "Delete" && selectedElementIds.size) {
        event.preventDefault();
        deleteSelection();
        return;
    }
    const step = event.shiftKey ? 10 : 1;
    if (event.key === "ArrowLeft") {
        event.preventDefault();
        nudgeSelected(-step, 0);
    }
    else if (event.key === "ArrowRight") {
        event.preventDefault();
        nudgeSelected(step, 0);
    }
    else if (event.key === "ArrowUp") {
        event.preventDefault();
        nudgeSelected(0, -step);
    }
    else if (event.key === "ArrowDown") {
        event.preventDefault();
        nudgeSelected(0, step);
    }
});
window.addEventListener("keyup", event => { if (event.key === " ")
    spacePressed = false; });
window.addEventListener("blur", () => { spacePressed = false; });
resetSlideCheckpoints(currentProject());
store.subscribe(() => {
    pruneTransientAssetUrls(new Set(currentProject().assets.map(asset => asset.id)));
    if (!editorUnlocked && isDesktopRuntime())
        return;
    if (suppressNextStoreRender) {
        suppressNextStoreRender = false;
        refreshSlideSaveUi();
        return;
    }
    scheduleRender();
});
function clearSensitiveEditorStateForSecurityLock() {
    editorUnlocked = false;
    clearTransientAssetUrls();
    teacherRuntimeController?.destroy();
    teacherRuntimeController = null;
    nativeProjectGrantId = null;
    recoveryChecked = false;
    nativeRecoveryReady = false;
    recoveryCommandBuffer = [];
    webRecoveryCommandBuffer = [];
    legacyCaptureOpen = false;
    legacyCaptureBodies = [];
    legacyCaptureMedia = [];
    legacyCaptureKeys = [];
    legacyNodeSelection = null;
    selectedElementId = null;
    selectedElementIds.clear();
    store.replace(makeProject("جلسة مقفلة"), true);
    root.replaceChildren();
}
window.addEventListener("ecs:security-lock", () => clearSensitiveEditorStateForSecurityLock());
window.addEventListener("ecs:security-session", () => {
    if (isDesktopRuntime() && !editorUnlocked) {
        editorUnlocked = true;
        activeSlideId = currentProject().slides[0]?.id ?? "";
        resetSlideCheckpoints(currentProject());
        render();
    }
    recoveryChecked = false;
    void loadNativeRecoveryCandidate();
});
async function bootstrapEditor() {
    if (!isDesktopRuntime()) {
        editorUnlocked = true;
        render();
        void loadWebRecoveryCandidate();
        return;
    }
    try {
        const info = await probeDesktopRuntime();
        if (!info)
            throw new Error("تعذر الاتصال بمحرك سطح المكتب الآمن");
        document.documentElement.dataset.runtime = "desktop";
        document.documentElement.dataset.nativeCore = info.nativeCoreVersion;
        await initializeDesktopSecurityGate();
        editorUnlocked = true;
        render();
        status("تم التحقق من الترخيص والاتصال بمحرك سطح المكتب");
        recoveryChecked = false;
        void loadNativeRecoveryCandidate();
    }
    catch (error) {
        editorUnlocked = false;
        console.error("Secure desktop bootstrap failed", error);
    }
}
void bootstrapEditor();
