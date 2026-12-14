import { makeId } from "./factory.js";
function clone(value) { return structuredClone(value); }
function elementAssetId(element) { return element.type === "image" || element.type === "video" || element.type === "audio" ? element.assetId : undefined; }
export function createReusableComponent(project, slideId, elementIds, name = "مكوّن جديد", category = "custom") {
    const slide = project.slides.find(item => item.id === slideId);
    if (!slide)
        throw new Error(`Slide not found: ${slideId}`);
    const selected = slide.elements.filter(element => elementIds.includes(element.id));
    if (!selected.length)
        throw new Error("اختر عنصرًا واحدًا على الأقل");
    const minX = Math.min(...selected.map(e => e.rect.x)), minY = Math.min(...selected.map(e => e.rect.y));
    const maxX = Math.max(...selected.map(e => e.rect.x + e.rect.width)), maxY = Math.max(...selected.map(e => e.rect.y + e.rect.height));
    const assetIds = new Set(selected.map(elementAssetId).filter(Boolean));
    const now = new Date().toISOString();
    return {
        id: makeId("component"), name, category,
        elements: selected.map(element => { const next = clone(element); next.rect.x -= minX; next.rect.y -= minY; return next; }),
        assets: project.assets.filter(asset => assetIds.has(asset.id)).map(clone),
        bounds: { width: maxX - minX, height: maxY - minY }, createdAt: now, updatedAt: now,
    };
}
function sameAsset(a, b) {
    if (a.dataUrl && b.dataUrl)
        return a.dataUrl === b.dataUrl;
    return a.fileName === b.fileName && a.kind === b.kind && a.sourcePath === b.sourcePath;
}
export function instantiateComponentCommands(project, slideId, component, x = 180, y = 180) {
    const assetMap = new Map();
    const commands = [];
    for (const source of component.assets) {
        const existing = project.assets.find(asset => sameAsset(asset, source));
        if (existing) {
            assetMap.set(source.id, existing.id);
            continue;
        }
        const asset = clone(source);
        asset.id = makeId("asset");
        assetMap.set(source.id, asset.id);
        commands.push({ type: "asset.add", asset });
    }
    const groupId = component.elements.length > 1 ? makeId("group") : undefined;
    let top = 0;
    for (const source of component.elements) {
        const element = clone(source);
        element.id = makeId(element.type);
        element.rect.x = x + source.rect.x;
        element.rect.y = y + source.rect.y;
        element.zIndex = 100 + top++;
        if (groupId)
            element.groupId = groupId;
        const oldAsset = elementAssetId(element);
        if (oldAsset && assetMap.has(oldAsset))
            element.assetId = assetMap.get(oldAsset);
        commands.push({ type: "element.add", slideId, element });
    }
    return commands;
}
export function componentPortableJson(component) { return JSON.stringify({ format: "ecs-component", version: 1, component }, null, 2); }
export function parsePortableComponent(text) {
    let data;
    try {
        data = JSON.parse(text);
    }
    catch {
        throw new Error("ملف Component ليس JSON صالحًا");
    }
    if (data?.format !== "ecs-component" || data?.version !== 1 || !data?.component || !Array.isArray(data.component.elements))
        throw new Error("صيغة Component غير مدعومة");
    const component = clone(data.component);
    component.id = makeId("component");
    component.updatedAt = new Date().toISOString();
    return component;
}
