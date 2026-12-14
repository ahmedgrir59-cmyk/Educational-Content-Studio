import { makeId } from "./factory.js";
import { resolveMasterForSlide } from "./themeSystem.js";
function clone(value) { return structuredClone(value); }
function legacyTokenRefs(html) {
    const ids = new Set(), paths = new Set();
    if (!html)
        return { ids, paths };
    html.replace(/ecs-project-asset:\/\/([^"'()\s<>]+)/g, (_m, encoded) => { try {
        ids.add(decodeURIComponent(String(encoded)));
    }
    catch { } return _m; });
    html.replace(/ecs-asset:\/\/([^"'()\s<>]+)/g, (_m, encoded) => { try {
        paths.add(decodeURIComponent(String(encoded)).replace(/\\/g, "/"));
    }
    catch { } return _m; });
    return { ids, paths };
}
function remapProjectAssetTokens(html, assetMap) {
    return html.replace(/ecs-project-asset:\/\/([^"'()\s<>]+)/g, (full, encoded) => { try {
        const oldId = decodeURIComponent(String(encoded)), next = assetMap.get(oldId);
        return next ? `ecs-project-asset://${encodeURIComponent(next)}` : full;
    }
    catch {
        return full;
    } });
}
function elementAssetId(element) {
    return element.type === "image" || element.type === "video" || element.type === "audio" ? element.assetId : null;
}
export function assetIdsForSlide(slide) {
    const ids = new Set();
    for (const element of slide.elements) {
        const id = elementAssetId(element);
        if (id)
            ids.add(id);
    }
    if (slide.background.type === "image" || slide.background.type === "video")
        ids.add(slide.background.assetId);
    if (slide.voiceOver?.assetId)
        ids.add(slide.voiceOver.assetId);
    for (const patch of slide.source?.legacyPatches ?? [])
        if (patch.assetId)
            ids.add(patch.assetId);
    const interaction = slide.source?.legacyInteraction;
    if (interaction) {
        const refs = legacyTokenRefs(interaction.template.html);
        for (const id of refs.ids)
            ids.add(id);
        for (const state of interaction.states) {
            const token = state.snapshot.sourceAssetToken;
            if (token?.startsWith("ecs-project-asset://")) {
                try {
                    ids.add(decodeURIComponent(token.slice("ecs-project-asset://".length)));
                }
                catch { }
            }
            for (const capturedHtml of [state.snapshot.capturedTargetHtml, state.snapshot.capturedBodyHtml])
                if (capturedHtml) {
                    const captured = legacyTokenRefs(capturedHtml);
                    for (const id of captured.ids)
                        ids.add(id);
                }
        }
    }
    const captureRefs = legacyTokenRefs(slide.source?.legacyCaptureSource?.html);
    for (const id of captureRefs.ids)
        ids.add(id);
    return ids;
}
export function portableSlide(project, slideId) {
    const slide = project.slides.find((item) => item.id === slideId);
    if (!slide)
        throw new Error(`Slide not found: ${slideId}`);
    const ids = assetIdsForSlide(slide);
    const interactionRefs = legacyTokenRefs(slide.source?.legacyInteraction?.template.html);
    for (const path of interactionRefs.paths) {
        const asset = project.assets.find(item => item.sourcePath?.replace(/\\/g, "/") === path);
        if (asset)
            ids.add(asset.id);
    }
    for (const state of slide.source?.legacyInteraction?.states ?? []) {
        const token = state.snapshot.sourceAssetToken;
        if (token?.startsWith("ecs-asset://")) {
            try {
                const path = decodeURIComponent(token.slice("ecs-asset://".length)).replace(/\\/g, "/");
                const asset = project.assets.find(item => item.sourcePath?.replace(/\\/g, "/") === path);
                if (asset)
                    ids.add(asset.id);
            }
            catch { }
        }
        for (const capturedHtml of [state.snapshot.capturedTargetHtml, state.snapshot.capturedBodyHtml])
            if (capturedHtml) {
                const refs = legacyTokenRefs(capturedHtml);
                for (const path of refs.paths) {
                    const asset = project.assets.find(item => item.sourcePath?.replace(/\\/g, "/") === path);
                    if (asset)
                        ids.add(asset.id);
                }
            }
    }
    const captureRefs = legacyTokenRefs(slide.source?.legacyCaptureSource?.html);
    for (const path of captureRefs.paths) {
        const asset = project.assets.find(item => item.sourcePath?.replace(/\\/g, "/") === path);
        if (asset)
            ids.add(asset.id);
    }
    const master = resolveMasterForSlide(project, slide);
    if (master) {
        for (const element of master.elements) {
            const id = elementAssetId(element);
            if (id)
                ids.add(id);
        }
        if (master.background?.type === "image" || master.background?.type === "video")
            ids.add(master.background.assetId);
    }
    return { slide: clone(slide), assets: project.assets.filter((asset) => ids.has(asset.id)).map(clone), master: master ? clone(master) : undefined };
}
export function portableElement(project, slideId, elementId) {
    const slide = project.slides.find((item) => item.id === slideId);
    const element = slide?.elements.find((item) => item.id === elementId);
    if (!element)
        throw new Error(`Element not found: ${elementId}`);
    const id = elementAssetId(element);
    return { element: clone(element), assets: id ? project.assets.filter((asset) => asset.id === id).map(clone) : [] };
}
export function materializePortableSlide(payload) {
    const slide = clone(payload.slide);
    const assetMap = new Map();
    const assets = payload.assets.map((asset) => {
        const next = clone(asset);
        const id = makeId("asset");
        assetMap.set(asset.id, id);
        next.id = id;
        return next;
    });
    slide.id = makeId("slide");
    slide.name = `${slide.name} — نسخة`;
    slide.source = slide.source ? { ...slide.source, kind: "merged" } : { kind: "merged" };
    slide.elements = slide.elements.map((element) => {
        const next = clone(element);
        next.id = makeId(element.type);
        const assetId = elementAssetId(next);
        if (assetId && assetMap.has(assetId))
            next.assetId = assetMap.get(assetId);
        return next;
    });
    if ((slide.background.type === "image" || slide.background.type === "video") && assetMap.has(slide.background.assetId)) {
        slide.background.assetId = assetMap.get(slide.background.assetId);
    }
    if (slide.voiceOver?.assetId && assetMap.has(slide.voiceOver.assetId))
        slide.voiceOver.assetId = assetMap.get(slide.voiceOver.assetId);
    if (slide.source?.legacyPatches)
        slide.source.legacyPatches = slide.source.legacyPatches.map(patch => patch.assetId && assetMap.has(patch.assetId) ? { ...patch, assetId: assetMap.get(patch.assetId), value: patch.kind === "attribute" && patch.property === "src" ? `ecs-project-asset://${assetMap.get(patch.assetId)}` : patch.value } : patch);
    if (slide.source?.legacyInteraction) {
        slide.source.legacyInteraction.template.html = remapProjectAssetTokens(slide.source.legacyInteraction.template.html, assetMap);
        slide.source.legacyInteraction.states = slide.source.legacyInteraction.states.map(state => {
            let snapshot = { ...state.snapshot };
            const token = snapshot.sourceAssetToken;
            if (token?.startsWith("ecs-project-asset://")) {
                try {
                    const oldId = decodeURIComponent(token.slice("ecs-project-asset://".length)), next = assetMap.get(oldId);
                    if (next)
                        snapshot.sourceAssetToken = `ecs-project-asset://${next}`;
                }
                catch { }
            }
            if (snapshot.capturedBodyHtml)
                snapshot.capturedBodyHtml = remapProjectAssetTokens(snapshot.capturedBodyHtml, assetMap);
            if (snapshot.capturedTargetHtml)
                snapshot.capturedTargetHtml = remapProjectAssetTokens(snapshot.capturedTargetHtml, assetMap);
            return { ...state, snapshot };
        });
    }
    if (slide.source?.legacyCaptureSource)
        slide.source.legacyCaptureSource.html = remapProjectAssetTokens(slide.source.legacyCaptureSource.html, assetMap);
    let master;
    if (payload.master) {
        master = clone(payload.master);
        master.id = makeId("master");
        master.name = `${master.name} — نسخة`;
        master.createdAt = new Date().toISOString();
        master.updatedAt = master.createdAt;
        master.elements = master.elements.map(element => { const next = clone(element); next.id = makeId(`master-${element.type}`); const oldAsset = elementAssetId(next); if (oldAsset && assetMap.has(oldAsset))
            next.assetId = assetMap.get(oldAsset); return next; });
        if ((master.background?.type === "image" || master.background?.type === "video") && assetMap.has(master.background.assetId))
            master.background.assetId = assetMap.get(master.background.assetId);
        slide.masterId = master.id;
    }
    else
        delete slide.masterId;
    return { slide, assets, master };
}
export function materializePortableElement(payload) {
    const element = clone(payload.element);
    const assetMap = new Map();
    const assets = payload.assets.map((asset) => {
        const next = clone(asset);
        const id = makeId("asset");
        assetMap.set(asset.id, id);
        next.id = id;
        return next;
    });
    element.id = makeId(element.type);
    element.name = `${element.name} — نسخة`;
    element.rect.x += 26;
    element.rect.y += 26;
    element.zIndex += 1;
    const assetId = elementAssetId(element);
    if (assetId && assetMap.has(assetId))
        element.assetId = assetMap.get(assetId);
    return { element, assets };
}
export function appendSelectedSlides(base, sources) {
    const result = clone(base);
    for (const source of sources) {
        for (const slideId of source.slideIds) {
            const materialized = materializePortableSlide(portableSlide(source.project, slideId));
            result.assets.push(...materialized.assets);
            if (materialized.master)
                result.masters.push(materialized.master);
            result.slides.push(materialized.slide);
        }
        const origin = source.project.title || source.project.id;
        result.metadata.importedFrom = Array.from(new Set([...(result.metadata.importedFrom ?? []), origin]));
    }
    result.metadata.updatedAt = new Date().toISOString();
    return result;
}
export function mergeProjectsAsNew(sources, title = "مشروع مدمج") {
    if (!sources.length)
        throw new Error("No projects to merge");
    const first = clone(sources[0].project);
    first.id = makeId("project");
    first.title = title;
    first.slides = [];
    first.assets = [];
    first.sections = [];
    first.masters = [];
    first.components = [];
    delete first.defaultMasterId;
    first.metadata.createdAt = new Date().toISOString();
    first.metadata.updatedAt = first.metadata.createdAt;
    first.metadata.importedFrom = [];
    return appendSelectedSlides(first, sources);
}
