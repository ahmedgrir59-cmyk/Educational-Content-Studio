function assetIdOf(element) {
    return element.type === "image" || element.type === "video" || element.type === "audio" ? element.assetId : undefined;
}
export function assetUsages(project) {
    const map = new Map();
    const add = (usage) => map.set(usage.assetId, [...(map.get(usage.assetId) ?? []), usage]);
    for (const slide of project.slides) {
        for (const element of slide.elements) {
            const assetId = assetIdOf(element);
            if (assetId)
                add({ assetId, slideId: slide.id, slideName: slide.name, role: "element", elementId: element.id, elementName: element.name });
        }
        if (slide.background.type === "image" || slide.background.type === "video")
            add({ assetId: slide.background.assetId, slideId: slide.id, slideName: slide.name, role: "background" });
        if (slide.voiceOver?.assetId)
            add({ assetId: slide.voiceOver.assetId, slideId: slide.id, slideName: slide.name, role: "voiceOver" });
        for (const patch of slide.source?.legacyPatches ?? [])
            if (patch.assetId)
                add({ assetId: patch.assetId, slideId: slide.id, slideName: slide.name, role: "legacyPatch" });
        const interaction = slide.source?.legacyInteraction;
        if (interaction) {
            const tokens = [interaction.template.html, ...interaction.states.map(state => [state.snapshot.sourceAssetToken ?? "", state.snapshot.capturedTargetHtml ?? "", state.snapshot.capturedBodyHtml ?? ""].join("\n"))].join("\n");
            tokens.replace(/ecs-project-asset:\/\/([^"'()\s<>]+)/g, (_full, encoded) => { try {
                add({ assetId: decodeURIComponent(String(encoded)), slideId: slide.id, slideName: slide.name, role: "legacyInteraction" });
            }
            catch { } return _full; });
            tokens.replace(/ecs-asset:\/\/([^"'()\s<>]+)/g, (_full, encoded) => { try {
                const path = decodeURIComponent(String(encoded)).replace(/\\/g, "/");
                const asset = project.assets.find(item => item.sourcePath?.replace(/\\/g, "/") === path);
                if (asset)
                    add({ assetId: asset.id, slideId: slide.id, slideName: slide.name, role: "legacyInteraction" });
            }
            catch { } return _full; });
        }
        const captureSource = slide.source?.legacyCaptureSource;
        if (captureSource) {
            const tokens = captureSource.html;
            tokens.replace(/ecs-project-asset:\/\/([^"'()\s<>]+)/g, (_full, encoded) => { try {
                add({ assetId: decodeURIComponent(String(encoded)), slideId: slide.id, slideName: slide.name, role: "legacyInteraction" });
            }
            catch { } return _full; });
            tokens.replace(/ecs-asset:\/\/([^"'()\s<>]+)/g, (_full, encoded) => { try {
                const path = decodeURIComponent(String(encoded)).replace(/\\/g, "/");
                const asset = project.assets.find(item => item.sourcePath?.replace(/\\/g, "/") === path);
                if (asset)
                    add({ assetId: asset.id, slideId: slide.id, slideName: slide.name, role: "legacyInteraction" });
            }
            catch { } return _full; });
        }
    }
    for (const master of project.masters) {
        for (const element of master.elements) {
            const assetId = assetIdOf(element);
            if (assetId)
                add({ assetId, slideId: `master:${master.id}`, slideName: `Master: ${master.name}`, role: "master", elementId: element.id, elementName: element.name });
        }
        if (master.background?.type === "image" || master.background?.type === "video")
            add({ assetId: master.background.assetId, slideId: `master:${master.id}`, slideName: `Master: ${master.name}`, role: "master" });
    }
    return map;
}
function approximateDataUrlBytes(dataUrl) {
    if (!dataUrl)
        return 0;
    const comma = dataUrl.indexOf(",");
    if (comma < 0)
        return dataUrl.length;
    const payload = dataUrl.slice(comma + 1);
    return dataUrl.includes(";base64,") ? Math.floor(payload.length * 0.75) : payload.length;
}
function duplicateKey(asset) {
    if (asset.dataUrl)
        return `data:${asset.kind}:${asset.dataUrl}`;
    if (asset.sourcePath)
        return `path:${asset.kind}:${asset.sourcePath.toLowerCase()}`;
    return `name:${asset.kind}:${asset.fileName.toLowerCase()}:${asset.mimeType ?? ""}`;
}
export function analyzeAssets(project) {
    const usages = assetUsages(project);
    const known = new Set(project.assets.map(asset => asset.id));
    const missingReferences = [];
    for (const [assetId, refs] of usages)
        if (!known.has(assetId))
            for (const ref of refs)
                missingReferences.push({ assetId, slideId: ref.slideId, role: ref.role });
    const unused = project.assets.filter(asset => !(usages.get(asset.id)?.length));
    const buckets = new Map();
    for (const asset of project.assets)
        buckets.set(duplicateKey(asset), [...(buckets.get(duplicateKey(asset)) ?? []), asset]);
    const duplicateGroups = [...buckets.values()].filter(group => group.length > 1);
    return {
        total: project.assets.length,
        used: project.assets.length - unused.length,
        unused,
        missingReferences,
        duplicateGroups,
        embeddedBytesApprox: project.assets.reduce((sum, asset) => sum + approximateDataUrlBytes(asset.dataUrl), 0),
        usages,
    };
}
export function removeUnusedAssetCommands(project) {
    return analyzeAssets(project).unused.map(asset => ({ type: "asset.remove", assetId: asset.id }));
}
export function assetKindLabel(kind) {
    return { image: "صورة", video: "فيديو", audio: "صوت", other: "ملف" }[kind];
}
