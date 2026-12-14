import { makeAudioElement, makeId, makeImageElement, makeProject, makeVideoElement } from "../core/factory.js";
import { legacyRuntimeSignals } from "../core/legacyCapture.js";
import { extractHistorySteps, groupHistorySteps, importLegacyStandaloneHtml } from "./legacyStandalone.js";
import { buildRevealInteractionFromReference } from "../core/legacyInteractions.js";
import { fidelityGrade } from "./fidelity.js";
import { buildExactHistoryInteractionTemplate, buildExactHistoryPackageReference, buildLegacyCaptureReference, hydrateExactStandaloneReference, snapshotFromExactLegacyStep } from "./exactLegacy.js";
import { basename, dirname, normalizeZipPath, resolveZipPath, ZipArchive } from "./zipReader.js";
import { createTransientAssetUrlFromBytes } from "../core/runtimeAssetUrls.js";
const extMime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/x-m4v", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", aac: "audio/aac", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", eot: "application/vnd.ms-fontobject" };
const WEB_PACKAGE_ASSET_MAX_BYTES = 64 * 1024 * 1024;
const WEB_PACKAGE_EMBEDDED_TOTAL_BYTES = 256 * 1024 * 1024;
const WEB_PACKAGE_HTML_MAX_BYTES = 24 * 1024 * 1024;
const browserEmbeddedBytes = new WeakMap();
function ext(path) { return basename(path).split(".").pop()?.toLowerCase() ?? ""; }
function kindOf(path) { const m = extMime[ext(path)] ?? ""; return m.startsWith("image/") ? "image" : m.startsWith("video/") ? "video" : m.startsWith("audio/") ? "audio" : "other"; }
async function dataUrl(bytes, mime) {
    if (typeof FileReader !== "undefined") {
        return await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(reader.error ?? new Error("تعذر تحويل الـAsset إلى Data URL")); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(new Blob([bytes], { type: mime })); });
    }
    let binary = "";
    const block = 0x8000;
    for (let i = 0; i < bytes.length; i += block)
        binary += String.fromCharCode(...bytes.subarray(i, i + block));
    return `data:${mime};base64,${btoa(binary)}`;
}
function cleanName(name) { return name.replace(/^\d+[_\-\s]*/, "").replace(/[_\-]+/g, " ").replace(/\.html?$/i, "").trim(); }
function orderNumber(path) { const m = /\/(\d+)[_\-]/.exec(`/${path}`); return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER; }
function moduleHtml(entries) { return entries.filter(e => /(?:^|\/)modules\/[^/]+\/index\.html?$/i.test(e.name)).sort((a, b) => orderNumber(a.name) - orderNumber(b.name) || a.name.localeCompare(b.name, "ar")); }
function rootHtml(entries) { return entries.filter(e => /(?:^|\/)index\.html?$/i.test(e.name) && !/(?:^|\/)modules\//i.test(e.name)).sort((a, b) => a.name.split("/").length - b.name.split("/").length)[0]; }
function assertWebHtmlBudget(archive, entry) {
    if (archive.runtimeUrl)
        return;
    if (entry.uncompressedSize > WEB_PACKAGE_HTML_MAX_BYTES)
        throw new Error(`HTML داخل ZIP أكبر من حد Web Preview الآمن (24MB): ${entry.name}. استخدم Desktop Import.`);
}
function selectedHistorySteps(steps) {
    if (!steps.some(s => Number.isFinite(s._slide)))
        return steps;
    const order = [], groups = new Map();
    steps.forEach((step, index) => { const key = Number.isFinite(step._slide) ? Number(step._slide) : index; if (!groups.has(key)) {
        groups.set(key, []);
        order.push(key);
    } groups.get(key).push(step); });
    return order.map(key => groups.get(key).at(-1));
}
function mediaMaps(html, modulePath) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const byScene = new Map(), byLayer = new Map(), byId = new Map(), generic = [];
    doc.querySelectorAll("img[src],video[src],audio[src]").forEach(node => {
        const src = node.getAttribute("src");
        if (!src || src.startsWith("data:"))
            return;
        const path = resolveZipPath(modulePath, src);
        const kind = node.tagName === "VIDEO" ? "video" : node.tagName === "AUDIO" ? "audio" : "image";
        const scene = node.getAttribute("data-scene"), layer = node.getAttribute("data-layer"), id = node.id;
        const d = { key: scene || layer || id || basename(path), path, kind, role: scene ? "scene" : layer ? "layer" : "media" };
        if (scene)
            byScene.set(scene, d);
        if (layer)
            byLayer.set(layer, d);
        if (id)
            byId.set(id, d);
        if (!scene && !layer && node.tagName === "IMG")
            generic.push(d);
    });
    return { byScene, byLayer, byId, generic, doc };
}
function findAssetByStem(entries, stem, preferredDir) {
    const needle = stem.toLowerCase();
    const candidates = entries.filter(e => !e.isDirectory && kindOf(e.name) !== "other" && basename(e.name).replace(/\.[^.]+$/, "").toLowerCase() === needle);
    return candidates.sort((a, b) => Number(!a.name.startsWith(preferredDir)) - Number(!b.name.startsWith(preferredDir)))[0]?.name;
}
async function addAsset(archive, project, path, cache, report) {
    const normalized = normalizeZipPath(path);
    if (cache.has(normalized))
        return cache.get(normalized);
    if (!archive.has(normalized)) {
        if (!report.unresolvedReferences.includes(normalized))
            report.unresolvedReferences.push(normalized);
        return null;
    }
    const k = kindOf(normalized);
    const mime = extMime[ext(normalized)] ?? "application/octet-stream";
    let asset;
    if (archive.runtimeUrl) {
        const native = await archive.runtimeUrl(normalized);
        asset = { id: makeId("package-asset"), kind: k, fileName: basename(normalized), mimeType: mime, sourcePath: normalized, embedded: false, runtimeUrl: native.url, nativeCachePath: native.nativePath };
    }
    else {
        const entry = archive.list().find(item => normalizeZipPath(item.name) === normalized);
        const announced = entry?.uncompressedSize ?? 0;
        if (announced > WEB_PACKAGE_ASSET_MAX_BYTES)
            throw new Error(`Asset أكبر من حد Web Preview الآمن (64MB): ${basename(normalized)}. استخدم Desktop Import للميديا الكبيرة.`);
        const used = browserEmbeddedBytes.get(report) ?? 0;
        if (used + announced > WEB_PACKAGE_EMBEDDED_TOTAL_BYTES)
            throw new Error("إجمالي Assets المضمنة في Web Preview تجاوز 256MB. استخدم Desktop Import لتجنب نفاد الذاكرة.");
        const bytes = await archive.read(normalized);
        if (bytes.byteLength > WEB_PACKAGE_ASSET_MAX_BYTES)
            throw new Error(`Asset أكبر من حد Web Preview الآمن بعد القراءة: ${basename(normalized)}`);
        browserEmbeddedBytes.set(report, used + bytes.byteLength);
        const id = makeId("package-asset");
        asset = { id, kind: k, fileName: basename(normalized), mimeType: mime, sourcePath: normalized, embedded: true, dataUrl: await dataUrl(bytes, mime), runtimeUrl: createTransientAssetUrlFromBytes(id, bytes, mime) };
    }
    project.assets.push(asset);
    cache.set(normalized, asset.id);
    report.assetsLinked++;
    if (k === "image")
        report.imageAssets++;
    else if (k === "video")
        report.videoAssets++;
    else if (k === "audio")
        report.audioAssets++;
    return asset.id;
}
function placePrimary(slide, element) {
    element.rect = { x: 985, y: 150, width: 500, height: 325, rotation: 0 };
    element.zIndex = Math.max(1, ...slide.elements.map(e => e.zIndex)) + 1;
    const explanation = slide.elements.find(e => e.type === "card" && e.name === "الشرح");
    if (explanation) {
        explanation.rect = { x: 985, y: 500, width: 500, height: 175, rotation: 0 };
    }
    const question = slide.elements.find(e => e.type === "note" && e.name === "سؤال");
    if (question) {
        question.rect = { x: 985, y: 700, width: 500, height: 120, rotation: 0 };
    }
    slide.elements.push(element);
}
function placeOverlay(slide, element, index) { element.rect = { x: 985, y: 150, width: 500, height: 325, rotation: 0 }; element.zIndex = Math.max(1, ...slide.elements.map(e => e.zIndex)) + 1 + index; slide.elements.push(element); }
async function enrichModule(archive, allEntries, project, moduleProject, moduleHtmlText, modulePath, cache, report, rootShell) {
    const raw = extractHistorySteps(moduleHtmlText);
    if (!raw?.length)
        return;
    const groups = groupHistorySteps(raw), maps = mediaMaps(moduleHtmlText, modulePath), moduleDir = dirname(modulePath);
    for (let i = 0; i < Math.min(groups.length, moduleProject.slides.length); i++) {
        const group = groups[i], step = group[0], slide = moduleProject.slides[i];
        let primary;
        if (step.image)
            primary = { key: step.image, path: resolveZipPath(modulePath, `assets/${step.image}`), kind: "image", role: "scene" };
        else if (step.scene)
            primary = maps.byScene.get(step.scene) || maps.byId.get(step.scene) || maps.byId.get(`${step.scene}Img`);
        if (!primary && step.scene) {
            const found = findAssetByStem(allEntries, step.scene, moduleDir);
            if (found)
                primary = { key: step.scene, path: found, kind: kindOf(found), role: "scene" };
        }
        if (!primary)
            primary = maps.generic.find(d => /base|bg|background/i.test(d.path)) || maps.generic[0];
        if (primary) {
            const id = await addAsset(archive, project, primary.path, cache, report);
            if (id) {
                if (primary.kind === "video")
                    placePrimary(slide, makeVideoElement(id, 500, 325));
                else if (primary.kind === "image")
                    placePrimary(slide, makeImageElement(id, 500, 325));
            }
        }
        const active = Array.isArray(step.active) ? step.active : (step.active && step.active !== "all" ? [step.active] : []);
        const visible = [...(step.visible ?? []), ...active].filter((v, i, a) => a.indexOf(v) === i).slice(-4);
        for (let v = 0; v < visible.length; v++) {
            const key = visible[v];
            let descriptor = maps.byLayer.get(key) || maps.byId.get(key);
            if (!descriptor) {
                const found = findAssetByStem(allEntries, key, moduleDir);
                if (found)
                    descriptor = { key, path: found, kind: kindOf(found), role: "layer" };
            }
            if (!descriptor || descriptor.kind !== "image")
                continue;
            const id = await addAsset(archive, project, descriptor.path, cache, report);
            if (id) {
                const overlay = makeImageElement(id, 500, 325);
                overlay.name = `Overlay · ${key}`;
                overlay.fit = "contain";
                placeOverlay(slide, overlay, v);
            }
        }
        if (step.source) {
            const sourcePath = findAssetByStem(allEntries, `page-${step.source}`, dirname(modulePath)) || findAssetByStem(allEntries, `page_${step.source}`, dirname(modulePath));
            if (sourcePath) {
                const id = await addAsset(archive, project, sourcePath, cache, report);
                if (id) {
                    const source = makeImageElement(id, 245, 155);
                    source.name = `Source page ${step.source}`;
                    source.rect = { x: 1225, y: 670, width: 245, height: 155, rotation: 0 };
                    source.zIndex = Math.max(1, ...slide.elements.map(e => e.zIndex)) + 2;
                    slide.elements.push(source);
                }
            }
        }
        rewardLinkedFidelity(slide);
        try {
            const shell = rootShell ? { ...rootShell, slideIndex: i, slideCount: moduleProject.slides.length } : undefined;
            const template = await buildExactHistoryInteractionTemplate(archive, moduleHtmlText, modulePath, step.title ?? slide.name, shell);
            for (const path of template.diagnostics.requiredPaths)
                await addAsset(archive, project, path, cache, report);
            const states = [];
            for (let stateIndex = 0; stateIndex < group.length; stateIndex++) {
                const rawState = group[stateIndex];
                let sourceAssetToken;
                if (rawState.source) {
                    const sourcePath = findAssetByStem(allEntries, `page-${rawState.source}`, dirname(modulePath)) || findAssetByStem(allEntries, `page_${rawState.source}`, dirname(modulePath));
                    if (sourcePath) {
                        await addAsset(archive, project, sourcePath, cache, report);
                        sourceAssetToken = `ecs-asset://${encodeURIComponent(normalizeZipPath(sourcePath))}`;
                    }
                }
                states.push({
                    id: `${slide.id}-state-${stateIndex}`,
                    label: stateIndex === 0 ? "الحالة الأساسية" : `بعد الضغطة ${stateIndex}`,
                    order: stateIndex,
                    trigger: stateIndex === 0 ? "initial" : "click",
                    snapshot: snapshotFromExactLegacyStep(rawState, sourceAssetToken),
                });
            }
            const exact = await buildExactHistoryPackageReference(archive, moduleHtmlText, modulePath, group[0], i, shell);
            for (const path of exact.diagnostics.requiredPaths)
                await addAsset(archive, project, path, cache, report);
            if (slide.source) {
                slide.source.preserveOriginalLayout = true;
                slide.source.legacyInteraction = { version: 1, template: template.reference, initialStateId: states[0].id, states };
                if (slide.source.fidelity) {
                    slide.source.fidelity.reference = exact.reference;
                    slide.source.fidelity.score = template.reference.exact && exact.reference.exact ? 100 : 96;
                    slide.source.fidelity.grade = "HIGH";
                    slide.source.fidelity.matchedSignals = [...new Set([...slide.source.fidelity.matchedSignals, "original DOM/CSS", "package assets resolved", "exact interactive states", `${states.length} interaction states`])];
                    const unresolved = [...new Set([...template.diagnostics.unresolved, ...exact.diagnostics.unresolved])];
                    slide.source.fidelity.warnings = unresolved.length ? [`Exact interaction view: ${unresolved.length} مورد لم يتم حله داخل الباكدج.`] : [];
                }
            }
            report.exactReferences++;
            for (const missing of [...template.diagnostics.unresolved, ...exact.diagnostics.unresolved])
                if (!report.unresolvedReferences.includes(missing))
                    report.unresolvedReferences.push(missing);
        }
        catch (error) {
            report.exactReferenceFailures++;
            report.warnings.push(`تعذر بناء Exact Interaction View للشريحة ${i + 1} داخل ${modulePath}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    // Keep one ambient/audio file editable if the module explicitly references it.
    const audio = Array.from(maps.doc.querySelectorAll("audio[src]")).find(node => !node.getAttribute("src")?.startsWith("data:"));
    if (audio && moduleProject.slides[0]) {
        const path = resolveZipPath(modulePath, audio.getAttribute("src"));
        const id = await addAsset(archive, project, path, cache, report);
        if (id) {
            const el = makeAudioElement(id);
            el.name = "Legacy ambient audio";
            el.rect = { x: 1020, y: 760, width: 430, height: 80, rotation: 0 };
            moduleProject.slides[0].elements.push(el);
        }
    }
}
async function enrichStandalone(archive, project, part, html, htmlPath, cache, report) {
    const doc = new DOMParser().parseFromString(html, "text/html"), screens = Array.from(doc.querySelectorAll(".screen"));
    if (!screens.length && part.slides[0]) {
        const slide = part.slides[0], reference = slide.source?.fidelity?.reference;
        if (reference) {
            try {
                const exact = await hydrateExactStandaloneReference(archive, reference, htmlPath);
                for (const path of exact.requiredPaths)
                    await addAsset(archive, project, path, cache, report);
                if (slide.source)
                    slide.source.preserveOriginalLayout = true;
                const runtimeSignals = legacyRuntimeSignals(html);
                if (runtimeSignals.interactive && slide.source) {
                    const capture = await buildLegacyCaptureReference(archive, html, htmlPath, `Capture · ${slide.name}`);
                    for (const path of capture.diagnostics.requiredPaths)
                        await addAsset(archive, project, path, cache, report);
                    slide.source.legacyCaptureSource = capture.reference;
                    if (slide.source.fidelity)
                        slide.source.fidelity.matchedSignals = [...new Set([...slide.source.fidelity.matchedSignals, `sandbox capture available (${runtimeSignals.scripts} scripts, ${runtimeSignals.inlineHandlers} handlers)`])];
                }
                if (slide.source?.fidelity) {
                    slide.source.fidelity.score = exact.unresolved.length ? 96 : 100;
                    slide.source.fidelity.grade = "HIGH";
                    slide.source.fidelity.warnings = exact.unresolved.length ? [`Exact view: ${exact.unresolved.length} مورد لم يتم حله داخل الباكدج.`] : slide.source.fidelity.warnings;
                }
                report.exactReferences++;
                for (const missing of exact.unresolved)
                    if (!report.unresolvedReferences.includes(missing))
                        report.unresolvedReferences.push(missing);
            }
            catch (error) {
                report.exactReferenceFailures++;
                report.warnings.push(`تعذر بناء Generic Exact View لـ ${htmlPath}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        return;
    }
    const runtimeSignals = legacyRuntimeSignals(html);
    let packageCaptureReference;
    if (runtimeSignals.interactive) {
        try {
            const capture = await buildLegacyCaptureReference(archive, html, htmlPath, `Capture · ${basename(htmlPath)}`);
            for (const path of capture.diagnostics.requiredPaths)
                await addAsset(archive, project, path, cache, report);
            packageCaptureReference = capture.reference;
        }
        catch (error) {
            report.warnings.push(`تعذر تجهيز Runtime الالتقاط الآمن لـ ${htmlPath}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    for (let i = 0; i < Math.min(screens.length, part.slides.length); i++) {
        const slide = part.slides[i], nodes = Array.from(screens[i].querySelectorAll("img[src]:not([src^='data:']),video[src],audio[src]")).slice(0, 6);
        if (slide.source && packageCaptureReference) {
            slide.source.legacyCaptureSource = packageCaptureReference;
            slide.source.legacyCaptureScreenIndex = i;
        }
        let mediaIndex = 0;
        for (const node of nodes) {
            const src = node.getAttribute("src");
            if (!src)
                continue;
            const path = resolveZipPath(htmlPath, src), assetId = await addAsset(archive, project, path, cache, report);
            if (!assetId)
                continue;
            if (node.tagName === "AUDIO" && !slide.voiceOver) {
                const audio = node;
                const volumeAttr = Number(node.getAttribute("volume"));
                slide.voiceOver = { assetId, autoplay: node.hasAttribute("autoplay") || audio.autoplay, loop: node.hasAttribute("loop") || audio.loop, startAt: 0, timelineStartMs: 0, volume: Number.isFinite(volumeAttr) ? Math.max(0, Math.min(1, volumeAttr)) : 1, fadeInMs: 0, fadeOutMs: 0 };
                continue;
            }
            let element;
            if (node.tagName === "VIDEO")
                element = makeVideoElement(assetId, 520, 300);
            else if (node.tagName === "AUDIO")
                element = makeAudioElement(assetId);
            else
                element = makeImageElement(assetId, 520, 300);
            element.name = `Imported media · ${basename(path)}`;
            if (element.type === "audio")
                element.rect = { x: 920, y: 700, width: 520, height: 90, rotation: 0 };
            else
                element.rect = { x: 930 + (mediaIndex % 2) * 20, y: 180 + (mediaIndex % 3) * 90, width: 520, height: 300, rotation: 0 };
            element.zIndex = Math.max(1, ...slide.elements.map(e => e.zIndex)) + 1;
            slide.elements.push(element);
            mediaIndex++;
        }
        hydrateReferenceAssets(slide, htmlPath, project);
        rewardLinkedFidelity(slide);
        try {
            const reference = slide.source?.fidelity?.reference;
            if (reference) {
                const exact = await hydrateExactStandaloneReference(archive, reference, htmlPath);
                for (const path of exact.requiredPaths)
                    await addAsset(archive, project, path, cache, report);
                if (slide.source) {
                    slide.source.preserveOriginalLayout = true;
                    if (slide.source.legacyInteraction) {
                        const rebuilt = buildRevealInteractionFromReference(reference, slide.id);
                        if (rebuilt)
                            slide.source.legacyInteraction = rebuilt;
                    }
                }
                if (slide.source?.fidelity) {
                    slide.source.fidelity.score = exact.unresolved.length ? 96 : 100;
                    slide.source.fidelity.grade = "HIGH";
                    slide.source.fidelity.warnings = exact.unresolved.length ? [`Exact view: ${exact.unresolved.length} مورد ظاهر لم يتم حله.`] : [];
                }
                report.exactReferences++;
                for (const missing of exact.unresolved)
                    if (!report.unresolvedReferences.includes(missing))
                        report.unresolvedReferences.push(missing);
            }
        }
        catch (error) {
            report.exactReferenceFailures++;
            report.warnings.push(`تعذر بناء Exact View للشاشة ${i + 1}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}
function hydrateReferenceAssets(slide, htmlPath, project) {
    const fidelity = slide.source?.fidelity, reference = fidelity?.reference;
    if (!fidelity || !reference || reference.kind !== "html")
        return;
    const doc = new DOMParser().parseFromString(reference.html, "text/html");
    let replaced = 0;
    doc.querySelectorAll("[src]").forEach(node => {
        const src = node.getAttribute("src");
        if (!src || src.startsWith("data:") || /^(https?:|blob:|ecs-asset:|ecs-project-asset:)/i.test(src))
            return;
        const resolved = resolveZipPath(htmlPath, src), asset = project.assets.find(a => a.sourcePath === resolved);
        if (asset) {
            node.setAttribute("src", `ecs-asset://${encodeURIComponent(normalizeZipPath(resolved))}`);
            replaced++;
        }
    });
    doc.querySelectorAll("style").forEach(style => {
        const css = style.textContent ?? "";
        style.textContent = css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (full, _q, raw) => {
            const value = String(raw).trim();
            if (value.startsWith("data:") || /^(https?:|blob:|#|ecs-asset:|ecs-project-asset:)/i.test(value))
                return full;
            const resolved = resolveZipPath(htmlPath, value), asset = project.assets.find(a => a.sourcePath === resolved);
            if (!asset)
                return full;
            replaced++;
            return `url("ecs-asset://${encodeURIComponent(normalizeZipPath(resolved))}")`;
        });
    });
    if (replaced) {
        reference.html = '<!doctype html>' + doc.documentElement.outerHTML;
        if (!fidelity.matchedSignals.includes("reference media tokenized"))
            fidelity.matchedSignals.push("reference media tokenized");
        fidelity.score = Math.min(100, fidelity.score + 5);
        fidelity.grade = fidelityGrade(fidelity.score);
        fidelity.warnings = fidelity.warnings.filter(w => !w.includes("Media خارجية"));
    }
}
function rewardLinkedFidelity(slide) {
    const fidelity = slide.source?.fidelity;
    if (!fidelity)
        return;
    const linked = slide.elements.some(e => e.type === "image" || e.type === "video" || e.type === "audio");
    if (linked && !fidelity.matchedSignals.includes("package media linked")) {
        fidelity.matchedSignals.push("package media linked");
        const ceiling = fidelity.reference?.kind === "dna-reconstruction" ? 79 : 100;
        fidelity.score = Math.min(ceiling, fidelity.score + 5);
        fidelity.grade = fidelityGrade(fidelity.score);
    }
}
function mergeImported(base, part, sectionName) {
    const ids = [];
    part.slides.forEach(slide => { base.slides.push(slide); ids.push(slide.id); });
    base.sections.push({ id: makeId("section"), name: sectionName, slideIds: ids });
}
export async function importPackageArchive(archive, packageName) {
    const entries = archive.list(), modules = moduleHtml(entries), root = rootHtml(entries);
    const files = entries.filter(e => !e.isDirectory);
    const report = { packageName, profile: modules.length ? "modular-history-package" : "standalone-package", filesScanned: files.length, htmlFiles: files.filter(e => /\.html?$/i.test(e.name)).length, modulesImported: 0, slidesImported: 0, assetsLinked: 0, imageAssets: 0, videoAssets: 0, audioAssets: 0, unresolvedReferences: [], warnings: [], exactReferences: 0, exactReferenceFailures: 0, diagnostics: { centralDirectoryEntries: entries.length, filesIndexed: files.length, totalUncompressedMB: Number((files.reduce((n, e) => n + e.uncompressedSize, 0) / 1024 / 1024).toFixed(2)), compressionMethods: [...new Set(files.map(e => e.compressionMethod))].sort((a, b) => a - b), encryptedEntries: files.filter(e => (e.flags & 1) !== 0).length, utf8UnflaggedNames: files.filter(e => e.nameEncoding === "utf8-unflagged").length } };
    if (root)
        assertWebHtmlBudget(archive, root);
    const rootText = root ? await archive.text(root.name) : "";
    let title = packageName.replace(/\.zip$/i, "");
    if (rootText) {
        const doc = new DOMParser().parseFromString(rootText, "text/html");
        title = doc.title?.trim() || title;
    }
    const project = makeProject(title);
    project.slides = [];
    project.sections = [];
    project.assets = [];
    project.metadata.importedFrom = [packageName];
    const cache = new Map();
    if (modules.length) {
        for (let moduleIndex = 0; moduleIndex < modules.length; moduleIndex++) {
            const entry = modules[moduleIndex];
            try {
                assertWebHtmlBudget(archive, entry);
                const html = await archive.text(entry.name), imported = importLegacyStandaloneHtml(html, entry.name), part = imported.project;
                if (imported.report.profile === "history-module-v1")
                    await enrichModule(archive, entries, project, part, html, entry.name, cache, report, root && rootText ? { html: rootText, rootPath: root.name, moduleIndex, moduleCount: modules.length } : undefined);
                else
                    await enrichStandalone(archive, project, part, html, entry.name, cache, report);
                mergeImported(project, part, cleanName(dirname(entry.name).split("/").at(-1) ?? entry.name));
                report.modulesImported++;
            }
            catch (error) {
                report.warnings.push(`تعذر استيراد Module ${entry.name}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
    }
    else if (root) {
        const { project: part } = importLegacyStandaloneHtml(rootText, root.name);
        // Copy already embedded data-url assets.
        for (const asset of part.assets) {
            project.assets.push(asset);
            report.assetsLinked++;
            if (asset.kind === "image")
                report.imageAssets++;
            else if (asset.kind === "video")
                report.videoAssets++;
            else if (asset.kind === "audio")
                report.audioAssets++;
        }
        await enrichStandalone(archive, project, part, rootText, root.name, cache, report);
        mergeImported(project, part, "المحتوى المستورد");
        report.modulesImported = 1;
    }
    else
        throw new Error("لم يتم العثور على index.html أو Modules مدعومة داخل الـZIP.");
    report.slidesImported = project.slides.length;
    if (!project.slides.length)
        throw new Error("تم فتح الـZIP لكن لم يتم التعرف على أي شرائح قابلة للاستيراد.");
    if (report.unresolvedReferences.length)
        report.warnings.push(`${report.unresolvedReferences.length} مرجع Media لم يتم العثور عليه داخل الباكدج.`);
    if (report.exactReferenceFailures)
        report.warnings.push(`${report.exactReferenceFailures} شريحة لم يتمكن Exact Runtime من تثبيت مرجعها الأصلي.`);
    report.warnings.push("Phase 18 يحافظ على الشريحة Legacy كـOriginal DOM/CSS + حالات Click داخلية + Patches غير مدمرة، ولا يطبق Smart Layout تلقائيًا على الملفات المستوردة.");
    project.metadata.updatedAt = new Date().toISOString();
    return { project, report };
}
export async function importPackageZip(file) {
    if (file.size > 192 * 1024 * 1024)
        throw new Error("ZIP أكبر من حد Web Preview المستقر (192MB). استخدم Desktop Import للباكدج الكبير.");
    const archive = ZipArchive.fromArrayBuffer(await file.arrayBuffer());
    return importPackageArchive(archive, file.name);
}
