import { applyCommandInPlace } from "./reducer.js";
function clone(value) { return structuredClone(value); }
const HISTORY_MAX_ENTRIES = 50;
const HISTORY_MAX_BYTES = 48 * 1024 * 1024;
function approximateBytes(value) {
    const seen = new WeakSet();
    let total = 0;
    const stack = [value];
    while (stack.length) {
        const item = stack.pop();
        if (item == null)
            continue;
        if (typeof item === "string") {
            total += item.length * 2;
            continue;
        }
        if (typeof item === "number" || typeof item === "boolean" || typeof item === "bigint") {
            total += 8;
            continue;
        }
        if (typeof item !== "object")
            continue;
        const obj = item;
        if (seen.has(obj))
            continue;
        seen.add(obj);
        if (obj instanceof Map) {
            total += 32;
            for (const [k, v] of obj) {
                stack.push(k, v);
            }
            continue;
        }
        if (obj instanceof Set) {
            total += 24;
            for (const v of obj)
                stack.push(v);
            continue;
        }
        if (ArrayBuffer.isView(obj)) {
            total += obj.byteLength;
            continue;
        }
        if (obj instanceof ArrayBuffer) {
            total += obj.byteLength;
            continue;
        }
        total += 32;
        for (const [key, v] of Object.entries(obj)) {
            total += key.length * 2;
            stack.push(v);
        }
    }
    return total;
}
function atomicCommands(command) { return command.type === "batch" ? command.commands : [command]; }
function blankScope() { return { slides: new Map(), interactionStateIds: new Map(), slideOrder: false, assets: new Set(), assetOrder: false, title: false, metadataImportedFrom: false, theme: false, sections: false, masters: false, defaultMasterId: false, components: false }; }
function addSlideMode(scope, slideId, mode) {
    const set = scope.slides.get(slideId) ?? new Set();
    if (mode === "full") {
        set.clear();
        set.add("full");
        scope.interactionStateIds.delete(slideId);
    }
    else if (!set.has("full")) {
        set.add(mode);
        if (mode === "interaction")
            scope.interactionStateIds.delete(slideId);
    }
    scope.slides.set(slideId, set);
}
function addInteractionState(scope, slideId, stateId) {
    const slideModes = scope.slides.get(slideId);
    if (slideModes?.has("full") || slideModes?.has("interaction"))
        return;
    const ids = scope.interactionStateIds.get(slideId) ?? new Set();
    ids.add(stateId);
    scope.interactionStateIds.set(slideId, ids);
}
function isElementCommand(type) { return /^(?:element|text|image|video|audio|list|card|shape|question|note|comparison|reading)\./.test(type); }
function addAtomicScope(scope, command, project) {
    const type = command.type;
    if (isElementCommand(type)) {
        addSlideMode(scope, command.slideId, "elements");
        return;
    }
    switch (type) {
        case "slide.rename":
        case "slide.setBackground":
        case "slide.setDurationMs":
        case "slide.setTransition":
        case "slide.setVoiceOver":
        case "slide.clearVoiceOver":
        case "slide.setMaster":
            addSlideMode(scope, command.slideId, "meta");
            return;
        case "legacy.patchUpsert":
        case "legacy.patchRemove":
        case "legacy.patchRemoveNode":
        case "legacy.patchClear":
            addSlideMode(scope, command.slideId, "patches");
            return;
        case "legacy.interactionStateUpdate":
            addInteractionState(scope, command.slideId, command.stateId);
            return;
        case "legacy.interactionReplace":
            addSlideMode(scope, command.slideId, "interaction");
            return;
        case "slide.add":
            addSlideMode(scope, command.slide.id, "full");
            scope.slideOrder = true;
            return;
        case "slide.delete":
            addSlideMode(scope, command.slideId, "full");
            scope.slideOrder = true;
            scope.sections = true;
            return;
        case "slide.replace":
            addSlideMode(scope, command.slideId, "full");
            return;
        case "slide.duplicate":
            addSlideMode(scope, command.newSlideId, "full");
            scope.slideOrder = true;
            return;
        case "slide.move":
            scope.slideOrder = true;
            return;
        case "asset.add":
            scope.assets.add(command.asset.id);
            scope.assetOrder = true;
            return;
        case "asset.remove":
            scope.assets.add(command.assetId);
            scope.assetOrder = true;
            return;
        case "project.rename":
            scope.title = true;
            return;
        case "project.addImportedFrom":
            scope.metadataImportedFrom = true;
            return;
        case "project.addSection":
            scope.sections = true;
            return;
        case "project.setTheme":
            scope.theme = true;
            if (command.restyle) {
                for (const slide of project.slides)
                    addSlideMode(scope, slide.id, "full");
                scope.masters = true;
            }
            return;
        case "master.add":
            scope.masters = true;
            return;
        case "master.remove":
            scope.masters = true;
            scope.defaultMasterId = true;
            scope.sections = true;
            for (const slide of project.slides)
                addSlideMode(scope, slide.id, "meta");
            return;
        case "master.setDefault":
            scope.defaultMasterId = true;
            return;
        case "section.setMaster":
            scope.sections = true;
            return;
        case "component.add":
        case "component.remove":
        case "component.rename":
            scope.components = true;
            return;
    }
}
function scopeFor(command, project) { const scope = blankScope(); for (const item of atomicCommands(command))
    addAtomicScope(scope, item, project); return scope; }
function snapshotSlideMeta(slide) {
    return { name: slide.name, background: clone(slide.background), durationMs: slide.durationMs, transition: slide.transition ? clone(slide.transition) : undefined, notes: slide.notes, voiceOver: slide.voiceOver ? clone(slide.voiceOver) : undefined, masterId: slide.masterId, inheritMasterBackground: slide.inheritMasterBackground, contentLink: slide.contentLink ? clone(slide.contentLink) : undefined };
}
function captureSnapshot(project, scope) {
    const slides = new Map();
    for (const [slideId, modes] of scope.slides) {
        const slide = project.slides.find(item => item.id === slideId);
        const part = {};
        if (modes.has("full")) {
            part.full = slide ? clone(slide) : null;
            slides.set(slideId, part);
            continue;
        }
        if (!slide) {
            part.full = null;
            slides.set(slideId, part);
            continue;
        }
        if (modes.has("elements"))
            part.elements = clone(slide.elements);
        if (modes.has("meta"))
            part.meta = snapshotSlideMeta(slide);
        if (modes.has("patches")) {
            part.patchesCaptured = true;
            part.patches = slide.source?.legacyPatches ? clone(slide.source.legacyPatches) : undefined;
        }
        if (modes.has("interaction")) {
            part.interactionCaptured = true;
            part.interaction = slide.source?.legacyInteraction ? clone(slide.source.legacyInteraction) : undefined;
        }
        slides.set(slideId, part);
    }
    for (const [slideId, stateIds] of scope.interactionStateIds) {
        const slide = project.slides.find(item => item.id === slideId);
        if (!slide)
            continue;
        const part = slides.get(slideId) ?? {};
        const sequence = slide.source?.legacyInteraction;
        const entries = new Map();
        for (const stateId of stateIds) {
            const state = sequence?.states.find(item => item.id === stateId);
            entries.set(stateId, state ? clone(state) : null);
        }
        part.interactionStateEntries = entries;
        slides.set(slideId, part);
    }
    const assets = new Map();
    for (const assetId of scope.assets) {
        const asset = project.assets.find(item => item.id === assetId);
        assets.set(assetId, asset ? clone(asset) : null);
    }
    return {
        slides,
        slideOrder: scope.slideOrder ? project.slides.map(slide => slide.id) : undefined,
        assets,
        assetOrder: scope.assetOrder ? project.assets.map(asset => asset.id) : undefined,
        title: scope.title ? project.title : undefined,
        metadataImportedFromCaptured: scope.metadataImportedFrom || undefined,
        metadataImportedFrom: scope.metadataImportedFrom && project.metadata.importedFrom ? clone(project.metadata.importedFrom) : undefined,
        theme: scope.theme ? clone(project.theme) : undefined,
        sections: scope.sections ? clone(project.sections) : undefined,
        masters: scope.masters ? clone(project.masters) : undefined,
        defaultMasterCaptured: scope.defaultMasterId || undefined,
        defaultMasterId: scope.defaultMasterId ? project.defaultMasterId : undefined,
        components: scope.components ? clone(project.components) : undefined,
        updatedAt: project.metadata.updatedAt,
    };
}
function restoreSlideMeta(slide, meta) {
    slide.name = meta.name;
    slide.background = clone(meta.background);
    slide.durationMs = meta.durationMs;
    slide.transition = meta.transition ? clone(meta.transition) : undefined;
    slide.notes = meta.notes;
    slide.voiceOver = meta.voiceOver ? clone(meta.voiceOver) : undefined;
    slide.masterId = meta.masterId;
    slide.inheritMasterBackground = meta.inheritMasterBackground;
    slide.contentLink = meta.contentLink ? clone(meta.contentLink) : undefined;
}
function restoreSnapshot(project, snapshot) {
    for (const [slideId, part] of snapshot.slides) {
        if ("full" in part) {
            const index = project.slides.findIndex(item => item.id === slideId);
            if (part.full == null) {
                if (index >= 0)
                    project.slides.splice(index, 1);
            }
            else if (index >= 0)
                project.slides[index] = clone(part.full);
            else
                project.slides.push(clone(part.full));
            continue;
        }
        const slide = project.slides.find(item => item.id === slideId);
        if (!slide)
            continue;
        if (part.elements)
            slide.elements = clone(part.elements);
        if (part.meta)
            restoreSlideMeta(slide, part.meta);
        if (part.patchesCaptured) {
            slide.source ??= { kind: "legacy-html" };
            if (part.patches)
                slide.source.legacyPatches = clone(part.patches);
            else
                delete slide.source.legacyPatches;
        }
        if (part.interactionCaptured) {
            slide.source ??= { kind: "legacy-html" };
            if (part.interaction)
                slide.source.legacyInteraction = clone(part.interaction);
            else
                delete slide.source.legacyInteraction;
        }
        if (part.interactionStateEntries && slide.source?.legacyInteraction) {
            for (const [stateId, value] of part.interactionStateEntries) {
                const index = slide.source.legacyInteraction.states.findIndex(item => item.id === stateId);
                if (value == null) {
                    if (index >= 0)
                        slide.source.legacyInteraction.states.splice(index, 1);
                }
                else if (index >= 0)
                    slide.source.legacyInteraction.states[index] = clone(value);
                else
                    slide.source.legacyInteraction.states.push(clone(value));
            }
            slide.source.legacyInteraction.states.sort((a, b) => a.order - b.order);
        }
    }
    if (snapshot.slideOrder) {
        const rank = new Map(snapshot.slideOrder.map((id, index) => [id, index]));
        project.slides.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    }
    for (const [assetId, value] of snapshot.assets) {
        const index = project.assets.findIndex(item => item.id === assetId);
        if (value == null) {
            if (index >= 0)
                project.assets.splice(index, 1);
        }
        else if (index >= 0)
            project.assets[index] = clone(value);
        else
            project.assets.push(clone(value));
    }
    if (snapshot.assetOrder) {
        const rank = new Map(snapshot.assetOrder.map((id, index) => [id, index]));
        project.assets.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    }
    if (snapshot.title !== undefined)
        project.title = snapshot.title;
    if (snapshot.metadataImportedFromCaptured) {
        if (snapshot.metadataImportedFrom)
            project.metadata.importedFrom = clone(snapshot.metadataImportedFrom);
        else
            delete project.metadata.importedFrom;
    }
    if (snapshot.theme)
        project.theme = clone(snapshot.theme);
    if (snapshot.sections)
        project.sections = clone(snapshot.sections);
    if (snapshot.masters)
        project.masters = clone(snapshot.masters);
    if (snapshot.defaultMasterCaptured) {
        if (snapshot.defaultMasterId)
            project.defaultMasterId = snapshot.defaultMasterId;
        else
            delete project.defaultMasterId;
    }
    if (snapshot.components)
        project.components = clone(snapshot.components);
    project.metadata.updatedAt = snapshot.updatedAt;
}
function affectedSlideIds(command, project) {
    const ids = new Set();
    for (const item of atomicCommands(command)) {
        if ("slideId" in item && typeof item.slideId === "string")
            ids.add(item.slideId);
        if (item.type === "slide.add")
            ids.add(item.slide.id);
        if (item.type === "slide.duplicate") {
            ids.add(item.slideId);
            ids.add(item.newSlideId);
        }
        if (item.type === "project.setTheme" && item.restyle)
            project.slides.forEach(slide => ids.add(slide.id));
        if (item.type === "master.add" || item.type === "master.remove" || item.type === "master.setDefault" || item.type === "section.setMaster" || item.type === "asset.remove")
            project.slides.forEach(slide => ids.add(slide.id));
    }
    return ids;
}
export class ProjectStore {
    project;
    undoStack = [];
    redoStack = [];
    undoBytes = 0;
    redoBytes = 0;
    listeners = new Set();
    slideRevisions = new Map();
    revisionCounter = 0;
    continuousActive = false;
    continuousHistoryCaptured = false;
    constructor(initial) { this.project = clone(initial); this.initializeRevisions(); }
    initializeRevisions() { this.slideRevisions.clear(); for (const slide of this.project.slides)
        this.slideRevisions.set(slide.id, 0); this.revisionCounter = 0; }
    makeHistoryEntry(scope) { const snapshot = captureSnapshot(this.project, scope); return { scope, snapshot, slideRevisions: new Map(this.slideRevisions), revisionCounter: this.revisionCounter, weightBytes: approximateBytes(snapshot) + this.slideRevisions.size * 24 }; }
    restore(entry) { restoreSnapshot(this.project, entry.snapshot); this.slideRevisions = new Map(entry.slideRevisions); this.revisionCounter = entry.revisionCounter; this.continuousActive = false; this.continuousHistoryCaptured = false; }
    pushUndo(entry) {
        if (entry.weightBytes > HISTORY_MAX_BYTES) {
            this.undoStack = [];
            this.undoBytes = 0;
            return;
        }
        this.undoStack.push(entry);
        this.undoBytes += entry.weightBytes;
        while (this.undoStack.length && (this.undoStack.length > HISTORY_MAX_ENTRIES || this.undoBytes > HISTORY_MAX_BYTES)) {
            const dropped = this.undoStack.shift();
            this.undoBytes -= dropped.weightBytes;
        }
    }
    clearRedo() { this.redoStack = []; this.redoBytes = 0; }
    pushRedo(entry) { if (entry.weightBytes > HISTORY_MAX_BYTES) {
        this.redoStack = [];
        this.redoBytes = 0;
        return;
    } this.redoStack.push(entry); this.redoBytes += entry.weightBytes; while (this.redoStack.length && (this.redoStack.length > HISTORY_MAX_ENTRIES || this.redoBytes > HISTORY_MAX_BYTES)) {
        const dropped = this.redoStack.shift();
        this.redoBytes -= dropped.weightBytes;
    } }
    markAffected(command, before) { const ids = affectedSlideIds(command, before); if (!ids.size)
        return; const next = ++this.revisionCounter; for (const id of ids) {
        if (this.project.slides.some(slide => slide.id === id))
            this.slideRevisions.set(id, next);
        else
            this.slideRevisions.delete(id);
    } }
    get() { return this.project; }
    getSlideRevision(slideId) { return this.slideRevisions.get(slideId) ?? 0; }
    getRevisionCounter() { return this.revisionCounter; }
    replace(project, clearHistory = true) { this.project = clone(project); this.initializeRevisions(); if (clearHistory) {
        this.undoStack = [];
        this.redoStack = [];
        this.undoBytes = 0;
        this.redoBytes = 0;
    } this.continuousActive = false; this.continuousHistoryCaptured = false; this.emit(); }
    dispatch(command, options = {}) {
        const history = options.history ?? true;
        const before = this.project;
        if (history) {
            const scope = scopeFor(command, this.project);
            this.pushUndo(this.makeHistoryEntry(scope));
            this.clearRedo();
        }
        applyCommandInPlace(this.project, command);
        this.markAffected(command, before);
        this.continuousActive = false;
        this.continuousHistoryCaptured = false;
        this.emit();
    }
    beginContinuous() { this.continuousActive = true; this.continuousHistoryCaptured = false; this.clearRedo(); }
    dispatchContinuous(command) {
        if (!this.continuousActive) {
            this.continuousActive = true;
            this.continuousHistoryCaptured = false;
            this.clearRedo();
        }
        if (!this.continuousHistoryCaptured) {
            const scope = scopeFor(command, this.project);
            this.pushUndo(this.makeHistoryEntry(scope));
            this.continuousHistoryCaptured = true;
        }
        const before = this.project;
        applyCommandInPlace(this.project, command);
        this.markAffected(command, before);
        this.emit();
    }
    endContinuous() { this.continuousActive = false; this.continuousHistoryCaptured = false; }
    undo() { const previous = this.undoStack.pop(); if (!previous)
        return; this.undoBytes -= previous.weightBytes; const redo = this.makeHistoryEntry(previous.scope); this.pushRedo(redo); this.restore(previous); this.emit(); }
    redo() { const next = this.redoStack.pop(); if (!next)
        return; this.redoBytes -= next.weightBytes; const undo = this.makeHistoryEntry(next.scope); this.pushUndo(undo); this.restore(next); this.emit(); }
    canUndo() { return this.undoStack.length > 0; }
    canRedo() { return this.redoStack.length > 0; }
    getHistoryDiagnostics() { return { undoEntries: this.undoStack.length, redoEntries: this.redoStack.length, undoBytes: Math.max(0, this.undoBytes), redoBytes: Math.max(0, this.redoBytes) }; }
    subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
    emit() { for (const listener of this.listeners)
        listener(this.project); }
}
