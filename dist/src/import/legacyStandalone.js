import { makeBulletListElement, makeCardElement, makeComparisonElement, makeId, makeImageElement, makeNoteElement, makeProject, makeQuestionElement, makeReadingElement, makeSlide, makeTextElement } from "../core/factory.js";
import { legacyRuntimeSignals } from "../core/legacyCapture.js";
import { buildRevealInteractionFromReference } from "../core/legacyInteractions.js";
import { buildExactDocumentReference, buildExactStandaloneScreenReference, buildHistoryReference, makeFidelity } from "./fidelity.js";
import { resolveLegacyDna } from "./hybridDna.js";
const themeColors = {
    blue: "#1D4ED8", red: "#B42345", purple: "#6D28D9", teal: "#0F766E",
    navy: "#15345B", gold: "#A96714", green: "#166534", burgundy: "#8C244A",
};
function textOf(node) { return (node?.textContent ?? "").replace(/\s+/g, " ").trim(); }
function norm(value) { return value.replace(/[\s\u064B-\u065F\u0670]+/g, "").replace(/[()\[\]{}:،,.!?؟ـ-]/g, "").toLowerCase(); }
function cleanChoice(value) { return value.replace(/^\s*(?:[أبجدهـويزحطكلمنسعفصقرشتثخذضظغ]|[A-Da-d]|\d+)\s*[)\.\-:–—]\s*/u, "").trim(); }
function addText(slide, text, opts) {
    if (!text)
        return;
    const e = makeTextElement(text);
    e.id = makeId("legacy-text");
    e.name = opts.name ?? "Legacy text";
    e.rect = { x: opts.x ?? 120, y: opts.y ?? 100, width: opts.width ?? 1360, height: opts.height ?? 110, rotation: opts.rotation ?? 0 };
    e.style.fontSize = opts.fontSize ?? 32;
    e.style.fontWeight = opts.fontWeight ?? 600;
    e.style.color = opts.color ?? "#172033";
    e.style.align = opts.align ?? "right";
    e.style.lineHeight = 1.5;
    slide.elements.push(e);
}
function uniqueBlocks(screen, selectors) {
    const candidates = Array.from(screen.querySelectorAll(selectors.join(",")));
    return candidates.filter((node) => !candidates.some((other) => other !== node && other.contains(node)));
}
function addDataImage(project, slide, img, index) {
    const src = img.getAttribute("src") ?? "";
    if (!src.startsWith("data:image/"))
        return false;
    const mime = /^data:([^;,]+)/.exec(src)?.[1] ?? "image/png";
    const asset = { id: makeId("legacy-asset"), kind: "image", fileName: `legacy-image-${index + 1}.${mime.split("/")[1]?.replace("jpeg", "jpg") || "png"}`, mimeType: mime, embedded: true, dataUrl: src };
    project.assets.push(asset);
    const e = makeImageElement(asset.id, 580, 360);
    e.id = makeId("legacy-image");
    e.name = "Legacy image";
    e.rect = { x: 900, y: 250, width: 560, height: 360, rotation: 0 };
    slide.elements.push(e);
    return true;
}
function importQuestionScreen(screen, slide, accent) {
    const question = screen.querySelector(".question");
    if (!question)
        return false;
    const q = makeQuestionElement();
    q.id = makeId("legacy-question");
    q.name = "Imported question";
    q.accentColor = accent;
    q.question = textOf(question);
    q.choices = Array.from(screen.querySelectorAll(".choice")).slice(0, 8).map(c => cleanChoice(textOf(c))).filter(Boolean);
    if (!q.choices.length)
        q.choices = ["الاختيار الأول", "الاختيار الثاني"];
    const answer = textOf(screen.querySelector(".answer"));
    const an = norm(answer.replace(/^الإجابة\s*[:：]?\s*/u, ""));
    const exact = q.choices.findIndex(choice => { const cn = norm(choice); return !!an && (an.includes(cn) || cn.includes(an)); });
    q.correctIndex = exact >= 0 ? exact : 0;
    q.explanation = textOf(screen.querySelector(".reason"));
    q.showAnswer = !!answer || !!q.explanation;
    const reference = textOf(screen.querySelector(".reference-text-card"));
    if (reference) {
        const r = makeReadingElement();
        r.id = makeId("legacy-reading-ref");
        r.title = "النص المرجعي";
        r.passage = reference.replace(/^النص\s*المرجعي\s*[:：]?\s*/u, "");
        r.accentColor = accent;
        r.rect = { x: 120, y: 75, width: 1360, height: 185, rotation: 0 };
        slide.elements.push(r);
        q.rect = { x: 120, y: 285, width: 1360, height: 520, rotation: 0 };
    }
    else
        q.rect = { x: 120, y: 120, width: 1360, height: 650, rotation: 0 };
    slide.elements.push(q);
    return true;
}
function importReadingScreen(screen, slide, accent) {
    const passage = screen.querySelector(".passage-text");
    if (!passage)
        return false;
    const r = makeReadingElement();
    r.id = makeId("legacy-reading");
    r.title = textOf(screen.querySelector(".passage-label")) || "قطعة قراءة";
    r.passage = textOf(passage);
    r.accentColor = accent;
    r.rect = { x: 130, y: 140, width: 1340, height: 600, rotation: 0 };
    slide.elements.push(r);
    return true;
}
function importComparisonScreen(screen, slide, accent) {
    const panels = Array.from(screen.querySelectorAll(".method-panel,.content-panel"));
    if (panels.length !== 2)
        return false;
    const titleFor = (p) => textOf(p.querySelector(".method-name,.panel-title")) || "جانب";
    const itemsFor = (p) => {
        const items = Array.from(p.querySelectorAll(".topic,.summary-line,.method-value span,.panel-text")).map(textOf).filter(Boolean);
        if (items.length)
            return items;
        const body = textOf(p);
        const title = titleFor(p);
        return body && body !== title ? [body.replace(title, "").trim()].filter(Boolean) : [];
    };
    const c = makeComparisonElement();
    c.id = makeId("legacy-comparison");
    c.leftTitle = titleFor(panels[0]);
    c.rightTitle = titleFor(panels[1]);
    c.leftItems = itemsFor(panels[0]);
    c.rightItems = itemsFor(panels[1]);
    c.accentColor = accent;
    c.rect = { x: 120, y: 170, width: 1360, height: 590, rotation: 0 };
    const heading = textOf(screen.querySelector(".content-heading,.structure-lead"));
    if (heading)
        addText(slide, heading, { x: 120, y: 65, width: 1360, height: 85, fontSize: 42, fontWeight: 800, color: accent, name: "Heading" });
    slide.elements.push(c);
    return true;
}
function importFocusScreen(screen, slide, accent) {
    const items = Array.from(screen.querySelectorAll(".focus-item,.final-skill")).map(textOf).filter(Boolean);
    if (items.length < 2)
        return false;
    const heading = textOf(screen.querySelector(".focus-heading,.final-summary-title"));
    if (heading)
        addText(slide, heading, { x: 130, y: 65, width: 1340, height: 95, fontSize: 44, fontWeight: 800, color: accent, name: "Heading" });
    const list = makeBulletListElement();
    list.id = makeId("legacy-list");
    list.items = items;
    list.bulletStyle = "check";
    list.rect = { x: 190, y: 190, width: 1220, height: 570, rotation: 0 };
    list.style.fontSize = 30;
    slide.elements.push(list);
    return true;
}
export function extractHistorySteps(html) {
    const match = /(?:const|let)\s+(?:rawSteps|steps)\s*=\s*(\[[\s\S]*?\]);/.exec(html);
    if (!match)
        return null;
    try {
        const value = JSON.parse(match[1]);
        return Array.isArray(value) ? value : null;
    }
    catch {
        return null;
    }
}
export function groupHistorySteps(steps) {
    if (!steps.some(step => Number.isFinite(step._slide)))
        return steps.map(step => [step]);
    const order = [], groups = new Map();
    steps.forEach((step, index) => { const id = Number.isFinite(step._slide) ? Number(step._slide) : index; if (!groups.has(id)) {
        groups.set(id, []);
        order.push(id);
    } groups.get(id).push(step); });
    return order.map(id => groups.get(id));
}
function importHistoryModuleHtml(html, fileName, steps) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const title = doc.title?.trim() || steps[0]?.title || fileName.replace(/\.html?$/i, "");
    const project = makeProject(title);
    project.slides = [];
    project.assets = [];
    project.sections = [];
    project.metadata.importedFrom = [fileName];
    const groups = groupHistorySteps(steps);
    groups.forEach((group, index) => {
        const step = group[0];
        const slide = makeSlide((step.title || `خطوة ${index + 1}`).slice(0, 80));
        slide.source = { kind: "legacy-html", origin: fileName, legacyScreenId: String(step._slide ?? index), fidelity: makeFidelity({ structured: true, hasTitle: !!step.title, hasTheme: true, hasMedia: !!(step.scene || step.image || step.visible?.length), hasKnownLayout: true, dynamicState: true }, buildHistoryReference(step, step.title || `خطوة ${index + 1}`), ["الحالة الأصلية لهذا الـHistory Module تُبنى ديناميكيًا من steps/rawSteps؛ المرجع المعروض DNA reconstruction وليس Screenshot من المتصفح."], ["steps/rawSteps", "history structure", "dark historical theme", ...(step.scene || step.image ? ["media identity"] : [])]) };
        slide.background = { type: "color", value: "#08131E" };
        slide.notes = step.note || step.teacher || undefined;
        const heading = makeTextElement(step.title || `خطوة ${index + 1}`);
        heading.name = "عنوان المشهد";
        heading.rect = { x: 120, y: 65, width: 1360, height: 100, rotation: 0 };
        heading.style.fontSize = 46;
        heading.style.fontWeight = 800;
        heading.style.color = "#EFC36F";
        slide.elements.push(heading);
        if (step.section) {
            const section = makeTextElement(step.section);
            section.name = "القسم";
            section.rect = { x: 120, y: 155, width: 820, height: 55, rotation: 0 };
            section.style.fontSize = 20;
            section.style.fontWeight = 700;
            section.style.color = "#8FB4D1";
            slide.elements.push(section);
        }
        let lines = (step.main_lines ?? step.bullets ?? []).filter(Boolean);
        let htmlText = "";
        if (step.html) {
            const fragment = new DOMParser().parseFromString(`<body>${step.html}</body>`, "text/html");
            const htmlItems = Array.from(fragment.querySelectorAll("li")).map(textOf).filter(Boolean);
            if (!lines.length && htmlItems.length)
                lines = htmlItems;
            htmlText = textOf(fragment.body);
        }
        if (step.lead && !lines.includes(step.lead))
            lines = [step.lead, ...lines];
        if (lines.length) {
            const list = makeBulletListElement();
            list.id = makeId("legacy-history-list");
            list.name = "محتوى الدرس";
            list.items = lines;
            list.bulletStyle = "check";
            list.rect = { x: 120, y: 220, width: 830, height: 500, rotation: 0 };
            list.style.fontSize = 28;
            list.style.color = "#EAF1F7";
            slide.elements.push(list);
        }
        const explanation = step.explain || (!lines.length ? step.lead : "") || (!lines.length ? htmlText : "");
        if (explanation) {
            const card = makeCardElement();
            card.id = makeId("legacy-history-explain");
            card.name = "الشرح";
            card.title = "الشرح";
            card.body = explanation;
            card.rect = { x: 1000, y: 220, width: 470, height: 300, rotation: 0 };
            card.background = "#102235";
            card.borderColor = "#29445F";
            card.accentColor = "#EFC36F";
            card.titleColor = "#F3D9A0";
            card.bodyColor = "#D9E5EE";
            slide.elements.push(card);
        }
        if (step.question) {
            const note = makeNoteElement();
            note.id = makeId("legacy-history-question");
            note.name = "سؤال";
            note.text = step.question;
            note.variant = "accent";
            note.rect = { x: 1000, y: 550, width: 470, height: 165, rotation: 0 };
            slide.elements.push(note);
        }
        slide.elements.forEach((e, z) => e.zIndex = z + 1);
        project.slides.push(slide);
    });
    project.metadata.updatedAt = new Date().toISOString();
    return { project, report: { profile: "history-module-v1", slidesImported: project.slides.length, elementsImported: project.slides.reduce((n, s) => n + s.elements.length, 0), structuredQuestions: 0, structuredReadings: 0, structuredComparisons: 0, embeddedImages: 0, warnings: ["تم استيراد DNA التعليمي من steps/rawSteps مباشرة. Full Package Import يحافظ على كل حالات الضغط داخل نفس الشريحة بدل إسقاطها."], resolverTier: "fast", resolverConfidence: 96, resolverSignals: ["steps/rawSteps"] } };
}
export function importLegacyStandaloneHtml(html, fileName = "legacy.html") {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const resolution = resolveLegacyDna(html);
    const screens = Array.from(doc.querySelectorAll(resolution.screenSelector ?? ".screen"));
    if (!screens.length) {
        const historySteps = extractHistorySteps(html);
        if (historySteps?.length)
            return importHistoryModuleHtml(html, fileName, historySteps);
        // Generic exact fallback: DNA recognition improves editable mapping, but is
        // never a prerequisite for opening a legacy HTML document.
        const title = doc.title?.trim() || fileName.replace(/\.html?$/i, "") || "Legacy HTML";
        const project = makeProject(title);
        project.slides = [];
        project.assets = [];
        project.sections = [];
        project.metadata.importedFrom = [fileName];
        const slide = makeSlide(title.slice(0, 80));
        const bodyText = textOf(doc.body).slice(0, 2200);
        if (bodyText)
            addText(slide, bodyText, { x: 100, y: 100, width: 1400, height: 700, fontSize: 26, fontWeight: 500, color: "#263449", name: "Legacy fallback content" });
        slide.source = { kind: "legacy-html", origin: fileName, legacyScreenId: "document", preserveOriginalLayout: true, fidelity: { score: 100, grade: "HIGH", matchedSignals: ["original document DOM/CSS", "generic exact fallback"], warnings: ["لم يتم التعرف على DNA تحريري معروف؛ العرض الأصلي محفوظ كما هو، والتحرير الحالي يستخدم fallback blocks فقط."], reference: buildExactDocumentReference(html, title) } };
        if (legacyRuntimeSignals(html).interactive)
            slide.source.legacyCaptureSource = { kind: "html", label: `Capture · ${title}`, html, exact: false, sourcePath: fileName };
        slide.elements.forEach((e, z) => e.zIndex = z + 1);
        project.slides.push(slide);
        project.metadata.updatedAt = new Date().toISOString();
        return { project, report: { profile: "unknown", slidesImported: 1, elementsImported: slide.elements.length, structuredQuestions: 0, structuredReadings: 0, structuredComparisons: 0, embeddedImages: 0, warnings: ["التحليل السريع والموسع لم يحددا DNA معروفًا؛ تم التحويل تلقائيًا إلى التحليل العميق/Exact Runtime بدل رفض الملف."], resolverTier: resolution.tier, resolverConfidence: resolution.confidence, resolverSignals: resolution.signals } };
    }
    const title = doc.title?.trim() || fileName.replace(/\.html?$/i, "");
    const project = makeProject(title);
    project.slides = [];
    project.assets = [];
    project.sections = [];
    project.metadata.importedFrom = [fileName];
    const warnings = [];
    let elementsImported = 0, structuredQuestions = 0, structuredReadings = 0, structuredComparisons = 0, embeddedImages = 0;
    const runtimeSignals = legacyRuntimeSignals(html);
    const rawCaptureReference = { kind: "html", label: `Capture · ${title}`, html, exact: false, sourcePath: fileName };
    screens.forEach((screen, index) => {
        const accent = themeColors[screen.getAttribute("data-theme") ?? "blue"] ?? themeColors.blue;
        if (index === 0)
            project.theme.colors.primary = accent;
        const titleNode = screen.querySelector(".title > span:last-child,.big-title,.welcome-greeting,.transition-text,.final-summary-title,.closing-main,.opening-name,.passage-label");
        const slideName = textOf(titleNode) || `Legacy ${index + 1}`;
        const slide = makeSlide(slideName.slice(0, 80));
        slide.source = { kind: "legacy-html", origin: fileName, legacyScreenId: screen.getAttribute("data-screen") ?? String(index), preserveOriginalLayout: true };
        slide.background = { type: "color", value: "#F7F8FC" };
        if (runtimeSignals.interactive) {
            slide.source.legacyCaptureSource = rawCaptureReference;
            slide.source.legacyCaptureScreenIndex = index;
        }
        if (importQuestionScreen(screen, slide, accent))
            structuredQuestions++;
        else if (importReadingScreen(screen, slide, accent))
            structuredReadings++;
        else if (importComparisonScreen(screen, slide, accent))
            structuredComparisons++;
        else if (!importFocusScreen(screen, slide, accent)) {
            let y = 80;
            const blocks = uniqueBlocks(screen, [".big-title", ".sub", ".card", ".pill", ".note", ".welcome-kicker", ".welcome-greeting", ".welcome-name", ".welcome-role", ".opening-present", ".opening-name", ".opening-role", ".opening-sub", ".structure-lead", ".metric-card", ".panel-title", ".panel-text", ".focus-heading", ".transition-text", ".passage-label", ".reference-text-card", ".closing-main", ".closing-sign", ".closing-role", ".mechanics-note", ".verbal-note"]);
            const seen = new Set();
            for (const block of blocks) {
                const text = textOf(block);
                if (!text || seen.has(text))
                    continue;
                seen.add(text);
                const cls = block.getAttribute("class") ?? "";
                const headline = /big-title|welcome-greeting|opening-name|transition-text|closing-main|focus-heading/.test(cls);
                const compact = /pill|metric-card/.test(cls);
                const fs = headline ? 48 : compact ? 25 : 30;
                const h = headline ? 120 : compact ? 80 : text.length > 180 ? 150 : 105;
                addText(slide, text, { x: 120, y, width: 1360, height: h, fontSize: fs, fontWeight: headline ? 800 : 650, color: headline ? accent : "#263449", align: headline ? "center" : "right", name: headline ? "Headline" : "Content" });
                y += h + 18;
                if (y > 805)
                    break;
            }
            if (!slide.elements.length) {
                const fallback = textOf(screen).slice(0, 1400);
                if (fallback)
                    addText(slide, fallback, { x: 120, y: 130, width: 1360, height: 620, fontSize: 30, fontWeight: 600, color: "#263449", name: "Imported content" });
            }
        }
        Array.from(screen.querySelectorAll("img[src^='data:image/']")).slice(0, 4).forEach((img, imgIndex) => { if (addDataImage(project, slide, img, imgIndex))
            embeddedImages++; });
        const exactReference = buildExactStandaloneScreenReference(doc, index, slideName);
        const legacyRevealCount = screen.querySelectorAll(".reveal").length;
        if (legacyRevealCount) {
            slide.elements.forEach((element, revealIndex) => { element.animation = { enabled: true, entrance: revealIndex === 0 ? "fadeIn" : "slideUp", delayMs: revealIndex * 420, durationMs: 360, revealOrder: revealIndex + 1 }; });
            slide.durationMs = Math.max(10000, slide.elements.length * 420 + 1400);
            const interaction = buildRevealInteractionFromReference(exactReference, slide.id);
            if (interaction)
                slide.source.legacyInteraction = interaction;
        }
        const structured = slide.elements.some(element => ["question", "reading", "comparison", "bulletList"].includes(element.type));
        const knownLayout = !!screen.querySelector(".question,.passage-card,.method-panel,.content-panel,.focus-item,.final-skill,.big-title,.welcome-card,.transition-panel,.closing-card");
        const hasMedia = !!screen.querySelector("img,video,audio") || slide.elements.some(element => ["image", "video", "audio"].includes(element.type));
        const fidelityWarnings = [];
        if (!knownLayout)
            fidelityWarnings.push("هذه الشاشة لا تطابق Layout معروف بالكامل؛ تم استخدام heuristics قابلة للتعديل.");
        if (screen.querySelector("img[src]:not([src^='data:']),video[src],audio[src]"))
            fidelityWarnings.push("بعض الـMedia خارجية وسيتم تحسين مرجعها عند Full Package Import إذا وُجدت داخل الـZIP.");
        if (legacyRevealCount > slide.elements.length)
            fidelityWarnings.push(`النسخة الأصلية تحتوي ${legacyRevealCount} Reveal steps؛ تم تجميع بعضها داخل ${slide.elements.length} Objects قابلة للتعديل.`);
        slide.source.fidelity = makeFidelity({ structured, hasTitle: !!titleNode, hasTheme: !!screen.getAttribute("data-theme"), hasMedia, hasKnownLayout: knownLayout }, exactReference, fidelityWarnings, [structured ? "structured educational component" : "editable content blocks", titleNode ? "title identity" : "", screen.getAttribute("data-theme") ? `theme:${screen.getAttribute("data-theme")}` : "", hasMedia ? "media presence" : "", knownLayout ? "known layout DNA" : "", legacyRevealCount ? `reveal sequence:${legacyRevealCount}` : "", legacyRevealCount ? `${legacyRevealCount + 1} internal interaction states` : ""].filter(Boolean));
        slide.elements.forEach((element, z) => element.zIndex = z + 1);
        elementsImported += slide.elements.length;
        project.slides.push(slide);
    });
    if (doc.querySelector("img[src]:not([src^='data:'])"))
        warnings.push("بعض الصور مرتبطة بملفات خارج الـHTML؛ تحتاج اختيار الملف الأصلي أو إعادة ربطها يدويًا.");
    if (doc.querySelector("video,audio"))
        warnings.push("تم الحفاظ على المحتوى التعليمي، لكن Media داخل Legacy HTML غير المضمنة كـdata URL قد تحتاج إعادة ربط.");
    warnings.push("Importer يحول الأسئلة والقراءة والمقارنات المعروفة إلى عناصر Structured Editable؛ الشاشات غير المعروفة تستخدم Layout heuristics قابلة للتعديل بعد الاستيراد.");
    project.metadata.updatedAt = new Date().toISOString();
    return { project, report: { profile: "verbal-screen-v1", slidesImported: project.slides.length, elementsImported, structuredQuestions, structuredReadings, structuredComparisons, embeddedImages, warnings, resolverTier: resolution.tier, resolverConfidence: resolution.confidence, resolverSignals: resolution.signals } };
}
