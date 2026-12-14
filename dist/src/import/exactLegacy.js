import { normalizeZipPath, resolveZipPath } from "./zipReader.js";
import { prepareLegacyReferenceHtml } from "../core/legacyPatches.js";
function isExternal(value) { return /^(?:data:|blob:|https?:|mailto:|tel:|#)/i.test(value.trim()); }
function tokenFor(path) { return `ecs-asset://${encodeURIComponent(normalizeZipPath(path))}`; }
function registerPath(ctx, path) {
    const normalized = normalizeZipPath(path);
    if (!ctx.archive.has(normalized)) {
        if (!ctx.diagnostics.unresolved.includes(normalized))
            ctx.diagnostics.unresolved.push(normalized);
        return null;
    }
    if (!ctx.required.has(normalized)) {
        ctx.required.add(normalized);
        ctx.diagnostics.resolved++;
    }
    return tokenFor(normalized);
}
async function rewriteCss(css, ctx, baseFile) {
    return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (full, _q, raw) => {
        const value = String(raw ?? "").trim();
        if (!value || isExternal(value)) {
            if (/^https?:/i.test(value))
                ctx.diagnostics.externalUrls++;
            return full;
        }
        const token = registerPath(ctx, resolveZipPath(baseFile, value));
        return token ? `url("${token}")` : full;
    });
}
function makeLine(doc, text, active, oldMode) {
    const d = doc.createElement("div");
    d.className = oldMode ? `line ${active ? "active" : "old"}` : `line${active ? " active" : ""}`;
    d.textContent = text;
    return d;
}
function applyHistoryState(doc, step, slideIndex) {
    const title = doc.querySelector("#title");
    if (title)
        title.textContent = step.title ?? title.textContent ?? "";
    const lines = (step.main_lines ?? step.bullets ?? []).filter(Boolean);
    const linesRoot = doc.querySelector("#definitionLines,#lines");
    if (linesRoot) {
        linesRoot.innerHTML = "";
        const oldMode = linesRoot.id === "lines";
        const focusWord = step.focus?.split(" ")[0] ?? "";
        lines.forEach((line, i) => {
            const active = oldMode ? i === lines.length - 1 : !!focusWord && line.includes(focusWord);
            linesRoot.appendChild(makeLine(doc, line, active, oldMode));
        });
    }
    const explain = doc.querySelector("#explain");
    if (explain)
        explain.textContent = step.explain ?? step.lead ?? "";
    const qText = doc.querySelector("#questionText");
    if (qText)
        qText.textContent = step.question ?? "";
    const qBlock = doc.querySelector("#questionBlock,#question");
    if (qBlock)
        qBlock.classList.toggle("hide", !step.question);
    const teacher = doc.querySelector("#teacherText");
    if (teacher)
        teacher.textContent = step.note ?? step.teacher ?? "";
    const world = doc.querySelector("#world,.world");
    if (world && step.camera)
        world.style.transform = `scale(${step.camera.scale ?? 1}) translate(${step.camera.x ?? 0}%,${step.camera.y ?? 0}%)`;
    const visibleIds = new Set(step.visible ?? []);
    const active = Array.isArray(step.active) ? step.active : (step.active && step.active !== "all" ? [step.active] : []);
    active.forEach(v => visibleIds.add(v));
    doc.querySelectorAll(".layer[id]").forEach(el => {
        if (el.classList.contains("base") || el.classList.contains("foreground"))
            return;
        el.classList.toggle("visible", visibleIds.has(el.id));
    });
    doc.querySelectorAll("[data-layer]").forEach(el => el.classList.toggle("show", visibleIds.has(el.getAttribute("data-layer") ?? "")));
    doc.querySelectorAll("[data-scene]").forEach(el => el.classList.toggle("show", el.getAttribute("data-scene") === step.scene));
    const sourceCard = doc.querySelector("#sourceCard,.source-card");
    const sourceImg = doc.querySelector("#sourceImg");
    if (sourceCard)
        sourceCard.classList.toggle("show", !!step.source);
    if (step.source && sourceImg)
        sourceImg.setAttribute("src", `../../source/page-${step.source}.png`);
    const sourceTag = doc.querySelector(".source-tag");
    if (sourceTag && step.source)
        sourceTag.textContent = `من الكتاب · ص${step.source}`;
    const dots = Array.from(doc.querySelectorAll(".dot"));
    if (dots.length)
        dots.forEach((d, i) => d.classList.toggle("on", i === slideIndex));
    const counter = doc.querySelector("#counter");
    if (counter && dots.length)
        counter.textContent = `${Math.min(slideIndex + 1, dots.length)}/${dots.length}`;
    // Exact edit reference starts from the student-facing state. Teacher controls do not belong to the slide artwork.
    doc.querySelector("#app")?.classList.add("student-mode");
    doc.querySelectorAll("#hint,#storyStatus,.auto-progress,.controls,.teacher-note").forEach(el => { el.style.display = "none"; });
}
function stripRuntimeScripts(doc) {
    doc.querySelectorAll("script").forEach(s => s.remove());
    doc.querySelectorAll("*").forEach(el => {
        for (const a of Array.from(el.attributes))
            if (/^on/i.test(a.name))
                el.removeAttribute(a.name);
    });
}
function mediaLooksVisible(el) {
    if (el.matches(".base,.foreground,.visible,.show"))
        return true;
    if (el.closest(".source-card.show"))
        return true;
    if (!el.matches(".scene,.layer"))
        return true;
    return false;
}
async function hydrateDocumentToTokens(doc, ctx, depth = 0) {
    // Preserve linked stylesheets by inlining their text, but keep binary assets as project-level tokens.
    for (const link of Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]'))) {
        const href = link.getAttribute("href") ?? "";
        if (!href || isExternal(href))
            continue;
        const cssPath = resolveZipPath(ctx.basePath, href);
        if (!ctx.archive.has(cssPath)) {
            if (!ctx.diagnostics.unresolved.includes(cssPath))
                ctx.diagnostics.unresolved.push(cssPath);
            continue;
        }
        const css = await ctx.archive.text(cssPath);
        const style = doc.createElement("style");
        style.textContent = await rewriteCss(css, ctx, cssPath);
        link.replaceWith(style);
    }
    if (ctx.preserveScripts) {
        for (const script of Array.from(doc.querySelectorAll("script[src]"))) {
            const src = script.getAttribute("src") ?? "";
            if (!src || isExternal(src)) {
                if (/^https?:/i.test(src))
                    ctx.diagnostics.externalUrls++;
                script.remove();
                continue;
            }
            const scriptPath = resolveZipPath(ctx.basePath, src);
            if (!ctx.archive.has(scriptPath)) {
                if (!ctx.diagnostics.unresolved.includes(scriptPath))
                    ctx.diagnostics.unresolved.push(scriptPath);
                script.remove();
                continue;
            }
            try {
                script.textContent = await ctx.archive.text(scriptPath);
                script.removeAttribute("src");
                script.setAttribute("data-ecs-capture-source", scriptPath);
            }
            catch {
                script.remove();
            }
        }
    }
    if (ctx.preserveScripts) {
        // JavaScript-created media (for example new Audio("audio/story.mp3")) never
        // appears as an <audio src> node during static import. Tokenize quoted local
        // media paths inside capture-only scripts so the isolated runtime can play
        // and report them without network/file-system access.
        const assetLiteral = /(["'`])([^"'`\n\r]+\.(?:png|jpe?g|webp|gif|svg|mp3|m4a|wav|ogg|aac|mp4|webm|mov|m4v))(?:[?#][^"'`\n\r]*)?\1/gi;
        for (const script of Array.from(doc.querySelectorAll("script:not([src])"))) {
            const raw = script.textContent ?? "";
            script.textContent = raw.replace(assetLiteral, (full, quote, value) => {
                if (isExternal(value) || /^data:|^blob:|^ecs-asset:/i.test(value))
                    return full;
                const resolved = resolveZipPath(ctx.basePath, value);
                if (!ctx.archive.has(resolved))
                    return full;
                const token = registerPath(ctx, resolved);
                return token ? `${quote}${token}${quote}` : full;
            });
        }
    }
    for (const style of Array.from(doc.querySelectorAll("style")))
        style.textContent = await rewriteCss(style.textContent ?? "", ctx, ctx.basePath);
    for (const el of Array.from(doc.querySelectorAll("[style]"))) {
        const v = el.getAttribute("style");
        if (v)
            el.setAttribute("style", await rewriteCss(v, ctx, ctx.basePath));
    }
    for (const el of Array.from(doc.querySelectorAll("img[src],video[src],audio[src],source[src],input[src]"))) {
        const src = el.getAttribute("src") ?? "";
        if (!src || isExternal(src))
            continue;
        if (!ctx.keepAllMedia && !mediaLooksVisible(el)) {
            el.removeAttribute("src");
            ctx.diagnostics.strippedInactiveMedia++;
            continue;
        }
        const token = registerPath(ctx, resolveZipPath(ctx.basePath, src));
        if (token)
            el.setAttribute("src", token);
    }
    for (const el of Array.from(doc.querySelectorAll("video[poster]"))) {
        const poster = el.getAttribute("poster") ?? "";
        if (!poster || isExternal(poster))
            continue;
        const token = registerPath(ctx, resolveZipPath(ctx.basePath, poster));
        if (token)
            el.setAttribute("poster", token);
    }
    // Preserve local iframe shells from legacy packages. Instead of leaving a
    // broken relative URL inside srcdoc, recursively inline the referenced HTML.
    if (depth < 3) {
        for (const frame of Array.from(doc.querySelectorAll("iframe[src]"))) {
            const src = frame.getAttribute("src") ?? "";
            if (!src || isExternal(src))
                continue;
            const framePath = resolveZipPath(ctx.basePath, src);
            if (!ctx.archive.has(framePath)) {
                if (!ctx.diagnostics.unresolved.includes(framePath))
                    ctx.diagnostics.unresolved.push(framePath);
                continue;
            }
            try {
                const nested = new DOMParser().parseFromString(await ctx.archive.text(framePath), "text/html");
                if (!ctx.preserveScripts)
                    stripRuntimeScripts(nested);
                const nestedCtx = { archive: ctx.archive, basePath: framePath, diagnostics: ctx.diagnostics, required: ctx.required, keepAllMedia: ctx.keepAllMedia, preserveScripts: ctx.preserveScripts };
                await hydrateDocumentToTokens(nested, nestedCtx, depth + 1);
                frame.removeAttribute("src");
                frame.setAttribute("srcdoc", "<!doctype html>" + nested.documentElement.outerHTML);
            }
            catch {
                if (!ctx.diagnostics.unresolved.includes(framePath))
                    ctx.diagnostics.unresolved.push(framePath);
            }
        }
    }
    ctx.diagnostics.requiredPaths = [...ctx.required];
}
async function wrapInOriginalRootShell(moduleDoc, shell, archive, diagnostics, keepAllMedia = false) {
    const rootDoc = new DOMParser().parseFromString(shell.html, "text/html");
    stripRuntimeScripts(rootDoc);
    rootDoc.querySelector("#start")?.style.setProperty("display", "none");
    rootDoc.querySelector("#drawer")?.classList.remove("open");
    rootDoc.querySelector("#backdrop")?.classList.remove("show");
    rootDoc.querySelector("#toast")?.classList.remove("show");
    const progress = rootDoc.querySelector("#progress");
    if (progress) {
        const modulePart = shell.moduleIndex / Math.max(1, shell.moduleCount);
        const slidePart = (shell.slideIndex / Math.max(1, shell.slideCount)) / Math.max(1, shell.moduleCount);
        progress.style.width = `${Math.min(100, (modulePart + slidePart) * 100)}%`;
    }
    const frame = rootDoc.querySelector("#frame");
    if (frame) {
        frame.removeAttribute("src");
        frame.setAttribute("srcdoc", "<!doctype html>" + moduleDoc.documentElement.outerHTML);
    }
    const ctx = { archive, basePath: shell.rootPath, diagnostics, required: new Set(diagnostics.requiredPaths), keepAllMedia };
    await hydrateDocumentToTokens(rootDoc, ctx);
    diagnostics.requiredPaths = [...ctx.required];
    return rootDoc;
}
export async function buildExactHistoryPackageReference(archive, html, htmlPath, step, slideIndex, shell) {
    const diagnostics = { resolved: 0, unresolved: [], strippedInactiveMedia: 0, externalUrls: 0, requiredPaths: [] };
    const doc = new DOMParser().parseFromString(html, "text/html");
    applyHistoryState(doc, step, slideIndex);
    stripRuntimeScripts(doc);
    const ctx = { archive, basePath: htmlPath, diagnostics, required: new Set() };
    await hydrateDocumentToTokens(doc, ctx);
    const outputDoc = shell ? await wrapInOriginalRootShell(doc, shell, archive, diagnostics, false) : doc;
    const reference = {
        kind: "exact-html",
        label: step.title ?? `Legacy ${slideIndex + 1}`,
        html: "<!doctype html>" + outputDoc.documentElement.outerHTML,
        exact: diagnostics.unresolved.length === 0,
        sourcePath: htmlPath,
    };
    return { reference, diagnostics };
}
export function snapshotFromExactLegacyStep(step, sourceAssetToken) {
    return {
        title: step.title, section: step.section, mainLines: step.main_lines ? structuredClone(step.main_lines) : undefined, bullets: step.bullets ? structuredClone(step.bullets) : undefined,
        lead: step.lead, explain: step.explain, question: step.question, note: step.note, teacher: step.teacher, focus: step.focus, scene: step.scene,
        visible: step.visible ? structuredClone(step.visible) : undefined, active: Array.isArray(step.active) ? structuredClone(step.active) : step.active, source: step.source,
        sourceAssetToken, image: step.image, video: step.video, camera: step.camera ? structuredClone(step.camera) : undefined,
    };
}
/**
 * Builds one static source template per slide. Unlike the old final-state reference,
 * the template keeps every local media node so click states can be materialized later
 * without duplicating full HTML per state.
 */
export async function buildExactHistoryInteractionTemplate(archive, html, htmlPath, label, shell) {
    const diagnostics = { resolved: 0, unresolved: [], strippedInactiveMedia: 0, externalUrls: 0, requiredPaths: [] };
    const doc = new DOMParser().parseFromString(html, "text/html");
    stripRuntimeScripts(doc);
    const ctx = { archive, basePath: htmlPath, diagnostics, required: new Set(), keepAllMedia: true };
    await hydrateDocumentToTokens(doc, ctx);
    const outputDoc = shell ? await wrapInOriginalRootShell(doc, shell, archive, diagnostics, true) : doc;
    const reference = { kind: "exact-html", label, html: "<!doctype html>" + outputDoc.documentElement.outerHTML, exact: diagnostics.unresolved.length === 0, sourcePath: htmlPath };
    return { reference, diagnostics };
}
/** Build an authoring-only runtime source for isolated interaction capture. Local scripts are inlined, external scripts are removed, and binary media remains tokenized. */
export async function buildLegacyCaptureReference(archive, html, htmlPath, label) {
    const diagnostics = { resolved: 0, unresolved: [], strippedInactiveMedia: 0, externalUrls: 0, requiredPaths: [] };
    const doc = new DOMParser().parseFromString(html, "text/html");
    const ctx = { archive, basePath: htmlPath, diagnostics, required: new Set(), keepAllMedia: true, preserveScripts: true };
    await hydrateDocumentToTokens(doc, ctx);
    const reference = { kind: "html", label, html: "<!doctype html>" + doc.documentElement.outerHTML, exact: false, sourcePath: htmlPath };
    return { reference, diagnostics };
}
export async function hydrateExactStandaloneReference(archive, reference, htmlPath) {
    const diagnostics = { resolved: 0, unresolved: [], strippedInactiveMedia: 0, externalUrls: 0, requiredPaths: [] };
    const doc = new DOMParser().parseFromString(reference.html, "text/html");
    const ctx = { archive, basePath: htmlPath, diagnostics, required: new Set() };
    await hydrateDocumentToTokens(doc, ctx);
    reference.kind = "exact-html";
    reference.exact = diagnostics.unresolved.length === 0;
    reference.sourcePath = htmlPath;
    reference.html = "<!doctype html>" + doc.documentElement.outerHTML;
    return diagnostics;
}
/** Materializes only the currently viewed exact reference. Binary media stays deduplicated in project.assets. */
export function materializeExactReferenceHtml(reference, project, patches = [], applyPatches = true) {
    return prepareLegacyReferenceHtml(reference, project, patches, applyPatches);
}
