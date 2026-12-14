import { createCommandPlan } from "./commandApi.js";
import { alignCommands, distributeCommands } from "./editorOps.js";
import { makeComparisonElement, makeId, makeShapeElement, makeSlide, makeTextElement } from "./factory.js";
import { buildSmartLayoutCommands } from "./layouts.js";
import { legacyPatchId } from "./legacyPatches.js";
import { applyThemeToElement, applyThemeToSlide, cloneTheme, themePresets } from "./themeSystem.js";
export const COPILOT_PROTOCOL = "ecs-copilot";
export const COPILOT_PROTOCOL_VERSION = 1;
function normalizeArabic(value) {
    return value
        .toLowerCase()
        .replace(/[\u064b-\u065f\u0670]/g, "")
        .replace(/[أإآ]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ؤ/g, "و")
        .replace(/ئ/g, "ي")
        .replace(/\s+/g, " ")
        .trim();
}
function activeSlide(project, id) {
    return project.slides.find((slide) => slide.id === id) ?? project.slides[0];
}
function selectedElements(project, request) {
    const slide = activeSlide(project, request.activeSlideId);
    const ids = new Set(request.selectedElementIds ?? []);
    return slide ? slide.elements.filter((element) => ids.has(element.id)) : [];
}
function titleElement(project, request) {
    const slide = activeSlide(project, request.activeSlideId);
    if (!slide)
        return undefined;
    return slide.elements
        .filter((element) => element.type === "text" && element.visible)
        .sort((a, b) => b.style.fontSize - a.style.fontSize || a.rect.y - b.rect.y)[0];
}
function quotedText(raw) {
    const match = raw.match(/["“”«»']([^"“”«»']{1,240})["“”«»']/);
    return match?.[1]?.trim();
}
function afterMarker(raw, markers) {
    for (const marker of markers) {
        const match = raw.match(marker);
        if (match?.[1]?.trim())
            return match[1].trim().replace(/[.،]+$/g, "");
    }
    return undefined;
}
const namedColors = {
    "احمر": "#B42318",
    "ازرق": "#1D4ED8",
    "اخضر": "#0F766E",
    "اسود": "#111827",
    "ابيض": "#FFFFFF",
    "ذهبي": "#B7791F",
    "برتقالي": "#EA580C",
    "بنفسجي": "#7C3AED",
    "رمادي": "#667085",
    "كحلي": "#0F2747",
    "اصفر": "#F4C430",
    "أصفر": "#F4C430",
    "بيج": "#E8D8B8",
    "سماوي": "#38BDF8",
    "وردي": "#EC4899",
};
function colorFromPrompt(raw, normalized) {
    const hex = raw.match(/#[0-9a-fA-F]{6}\b/)?.[0];
    if (hex)
        return hex.toUpperCase();
    for (const [name, value] of Object.entries(namedColors))
        if (normalized.includes(name))
            return value;
    return undefined;
}
function colorAfterMarker(raw, markers) {
    for (const marker of markers) {
        const match = marker.exec(raw);
        if (!match)
            continue;
        const tail = raw.slice(match.index + match[0].length);
        const hex = tail.match(/#[0-9a-fA-F]{6}\b/)?.[0];
        if (hex)
            return hex.toUpperCase();
        const normalizedTail = normalizeArabic(tail);
        let best;
        for (const [name, value] of Object.entries(namedColors)) {
            const i = normalizedTail.indexOf(normalizeArabic(name));
            if (i >= 0 && (!best || i < best.index))
                best = { index: i, value };
        }
        if (best)
            return best.value;
    }
    return undefined;
}
function elementText(element) {
    if (element.type === "text")
        return [element.text];
    if (element.type === "bulletList")
        return element.items;
    if (element.type === "card")
        return [element.title, element.body];
    if (element.type === "note")
        return [element.text];
    if (element.type === "question")
        return [element.question, ...element.choices];
    if (element.type === "reading")
        return [element.title, element.passage];
    if (element.type === "comparison")
        return [element.leftTitle, ...element.leftItems, element.rightTitle, ...element.rightItems];
    return [element.name];
}
function layoutFromPrompt(normalized) {
    if (/عمودين|عمودين|تقسيم/.test(normalized))
        return "split";
    if (/ميديا|الصوره|الصورة|الفيديو/.test(normalized) && /ركز|تركيز|كبر/.test(normalized))
        return "media-focus";
    if (/عنوان.*محتوي|عنوان.*محتوى/.test(normalized))
        return "title-content";
    if (/راسي|رأسي|عمودي/.test(normalized))
        return "vertical";
    if (/رتب|نظم|وازن|توازن/.test(normalized))
        return "balanced";
    return undefined;
}
function themeFromPrompt(normalized) {
    if (/تاريخ|رملي|sandstone/.test(normalized))
        return themePresets.find((preset) => preset.id === "sandstone-history");
    if (/داكن|ليلي|midnight/.test(normalized))
        return themePresets.find((preset) => preset.id === "midnight-academic");
    if (/اخضر|emerald/.test(normalized))
        return themePresets.find((preset) => preset.id === "emerald-classroom");
    if (/ازرق|blue|dna/.test(normalized))
        return themePresets.find((preset) => preset.id === "dna-blue-light");
    return undefined;
}
function commandForTextSize(element, slideId, normalized, raw) {
    const explicit = raw.match(/(?:حجم|مقاس|font\s*size|الى|إلى)\s*(\d{1,3})/i)?.[1];
    if (explicit) {
        const size = Math.max(8, Math.min(180, Number(explicit)));
        return { type: "text.setFontSize", slideId, elementId: element.id, fontSize: size };
    }
    if (/كبر|كبّر|اكبر/.test(normalized))
        return { type: "text.setFontSize", slideId, elementId: element.id, fontSize: Math.min(180, Math.round(element.style.fontSize * 1.18)) };
    if (/صغر|صغّر|اصغر/.test(normalized))
        return { type: "text.setFontSize", slideId, elementId: element.id, fontSize: Math.max(8, Math.round(element.style.fontSize * 0.84)) };
    return undefined;
}
function footerMaster(project, content) {
    const footer = makeTextElement(content);
    applyThemeToElement(footer, project.theme);
    footer.name = "Footer";
    footer.rect = { x: 90, y: project.canvas.height - 58, width: project.canvas.width - 180, height: 38, rotation: 0 };
    footer.style.fontSize = 18;
    footer.style.fontWeight = 600;
    footer.style.align = "center";
    footer.opacity = 0.84;
    const now = new Date().toISOString();
    return { id: makeId("master"), name: `Footer · ${content.slice(0, 32)}`, elements: [footer], createdAt: now, updatedAt: now };
}
function comparisonFromSelection(project, request) {
    const slide = activeSlide(project, request.activeSlideId);
    const picked = selectedElements(project, request);
    if (!slide || picked.length < 2)
        return undefined;
    const comparison = makeComparisonElement();
    applyThemeToElement(comparison, project.theme);
    const first = elementText(picked[0]).filter(Boolean);
    const second = elementText(picked[1]).filter(Boolean);
    comparison.leftTitle = picked[0].name || "الجانب الأول";
    comparison.rightTitle = picked[1].name || "الجانب الثاني";
    comparison.leftItems = first.length > 1 ? first : [first[0] || "نقطة أولى"];
    comparison.rightItems = second.length > 1 ? second : [second[0] || "نقطة أولى"];
    const left = Math.min(...picked.map((e) => e.rect.x));
    const top = Math.min(...picked.map((e) => e.rect.y));
    const right = Math.max(...picked.map((e) => e.rect.x + e.rect.width));
    const bottom = Math.max(...picked.map((e) => e.rect.y + e.rect.height));
    comparison.rect = {
        x: Math.max(60, left),
        y: Math.max(70, top),
        width: Math.min(project.canvas.width - Math.max(60, left) - 60, Math.max(700, right - left)),
        height: Math.min(project.canvas.height - Math.max(70, top) - 60, Math.max(360, bottom - top)),
        rotation: 0,
    };
    const commands = [{ type: "element.add", slideId: slide.id, element: comparison }];
    for (const element of picked)
        commands.push({ type: "element.delete", slideId: slide.id, elementId: element.id });
    return commands;
}
function textTargets(project, request, normalized) {
    const slide = activeSlide(project, request.activeSlideId);
    if (!slide)
        return [];
    if (/العنوان|عنوان/.test(normalized)) {
        const title = titleElement(project, request);
        return title ? [title] : [];
    }
    const selected = selectedElements(project, request).filter((element) => element.type === "text");
    if (selected.length)
        return selected;
    if (request.scope === "slide")
        return slide.elements.filter((element) => element.type === "text");
    return [];
}
const DEFAULT_COPILOT_LOCKS = { content: false, design: false, media: false, interactions: false, timing: false };
function resolvedLocks(request) { return { ...DEFAULT_COPILOT_LOCKS, ...(request.locks ?? {}) }; }
const arabicOrdinals = {
    "الاولى": 1, "الاول": 1, "الأولى": 1, "الأول": 1, "اولي": 1, "أولى": 1,
    "الثانيه": 2, "الثانية": 2, "الثاني": 2, "الثالثه": 3, "الثالثة": 3, "الثالث": 3,
    "الرابعه": 4, "الرابعة": 4, "الرابع": 4, "الخامسه": 5, "الخامسة": 5, "الخامس": 5,
    "السادسه": 6, "السادسة": 6, "السادس": 6, "السابعه": 7, "السابعة": 7, "السابع": 7,
    "الثامنه": 8, "الثامنة": 8, "الثامن": 8, "التاسعه": 9, "التاسعة": 9, "التاسع": 9,
    "العاشره": 10, "العاشرة": 10, "العاشر": 10,
};
function clickNumberFromText(raw, normalized) {
    const numeric = normalized.match(/(?:الضغطه|الضغطة|click)\s*(?:رقم\s*)?(\d{1,2})/)?.[1] ?? normalized.match(/(?:بعد|عند)\s*(\d{1,2})\s*(?:ضغطه|ضغطة|click)/)?.[1];
    if (numeric)
        return Math.max(1, Math.min(99, Number(numeric)));
    for (const [word, value] of Object.entries(arabicOrdinals))
        if (normalized.includes(`الضغطه ${normalizeArabic(word)}`) || normalized.includes(`الضغطة ${normalizeArabic(word)}`))
            return value;
    const explicit = raw.match(/(?:Click|click)\s*(\d{1,2})/)?.[1];
    return explicit ? Number(explicit) : undefined;
}
function numberAfter(raw, markers) {
    for (const marker of markers) {
        const re = new RegExp(`(?:${marker})\\s*(?:=|:|الى|إلى)?\\s*(\\d+(?:\\.\\d+)?)`, `i`);
        const m = raw.match(re);
        if (m)
            return Number(m[1]);
    }
    return undefined;
}
function currentSectionSlideIds(project, slideId) {
    const section = project.sections.find(item => item.slideIds.includes(slideId));
    return section?.slideIds.filter(id => project.slides.some(slide => slide.id === id)) ?? [slideId];
}
function scopeSlides(project, request, slide) {
    if (request.scope === "project")
        return project.slides;
    if (request.scope === "section") {
        const ids = new Set(currentSectionSlideIds(project, slide.id));
        return project.slides.filter(item => ids.has(item.id));
    }
    return [slide];
}
function makeLegacyPatchCommand(slideId, nodeId, kind, property, value, stateId) {
    const patch = { id: legacyPatchId(nodeId, kind, property ?? "", stateId ?? ""), nodeId, kind, property, value, stateId };
    return { type: "legacy.patchUpsert", slideId, patch };
}
function legacyRevealCommands(slide, nodeId, index) {
    const states = [...(slide.source?.legacyInteraction?.states ?? [])].sort((a, b) => a.order - b.order);
    const commands = [];
    if (!states.length)
        return commands;
    for (let i = 0; i < states.length; i++)
        commands.push(makeLegacyPatchCommand(slide.id, nodeId, "visibility", undefined, i < index ? "hidden" : "visible", states[i].id));
    return commands;
}
function nativeRevealCommand(slideId, element, index) {
    if (index <= 0)
        return { type: "element.setAnimation", slideId, elementId: element.id, enabled: false, entrance: "none", delayMs: 0, durationMs: 420, revealOrder: 0 };
    return { type: "element.setAnimation", slideId, elementId: element.id, enabled: true, entrance: "fadeIn", delayMs: 0, durationMs: 520, revealOrder: index };
}
function titleForSlide(slide) {
    return slide.elements.filter((element) => element.type === "text" && element.visible).sort((a, b) => b.style.fontSize - a.style.fontSize || a.rect.y - b.rect.y)[0];
}
function pointNumberFromText(normalized) {
    const numeric = normalized.match(/(?:النقطه|النقطة)\s*(\d{1,2})/)?.[1];
    if (numeric)
        return Number(numeric);
    for (const [word, value] of Object.entries(arabicOrdinals))
        if (normalized.includes(`النقطه ${normalizeArabic(word)}`) || normalized.includes(`النقطة ${normalizeArabic(word)}`))
            return value;
    return undefined;
}
function sceneTargetElements(slide, request, normalizedClause) {
    const selectedIds = new Set(request.selectedElementIds ?? []);
    const selected = slide.elements.filter(element => selectedIds.has(element.id));
    if (/العنوان|عنوان/.test(normalizedClause)) {
        const title = titleForSlide(slide);
        return title ? [title] : [];
    }
    const point = pointNumberFromText(normalizedClause);
    if (point) {
        const title = titleForSlide(slide);
        const bodyTexts = slide.elements.filter((element) => element.type === "text" && element.id !== title?.id && element.visible).sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
        return bodyTexts[point - 1] ? [bodyTexts[point - 1]] : [];
    }
    if (/الصوره|الصورة|image/.test(normalizedClause)) {
        const picked = selected.filter(element => element.type === "image");
        return picked.length ? picked : slide.elements.filter(element => element.type === "image");
    }
    if (/الفيديو|video/.test(normalizedClause)) {
        const picked = selected.filter(element => element.type === "video");
        return picked.length ? picked : slide.elements.filter(element => element.type === "video");
    }
    if (/الفويس|الصوت|voice|audio/.test(normalizedClause)) {
        const picked = selected.filter(element => element.type === "audio");
        return picked.length ? picked : slide.elements.filter(element => element.type === "audio");
    }
    if (/التحديد|العنصر|الحاجه دي|الحاجة دي/.test(normalizedClause) && selected.length)
        return selected;
    return selected.length ? selected : [];
}
function lineContentValue(rawClause) {
    const quoted = quotedText(rawClause);
    if (quoted)
        return quoted;
    const m = rawClause.match(/(?:العنوان|النص|النقطه(?:\s+(?:الاولى|الثانيه|الثالثه|الرابعه|الخامسه))?|النقطة(?:\s+(?:الأولى|الثانية|الثالثة|الرابعة|الخامسة))?)\s*(?:هو|يبقى|يكون|:|=)\s*([^،;\n]+?)(?=\s+(?:بحجم|حجم|بلون|لون|في المنتصف|يمين|يسار|شمال|يظهر|تظهر|خلفيته)|$)/i);
    return m?.[1]?.trim();
}
function appendSceneScenarioCommands(project, request, slide, commands, understood, unsupported, notes) {
    const locks = resolvedLocks(request);
    const raw = request.text;
    const normalized = normalizeArabic(raw);
    const clauses = raw.split(/\n+|[؛;]/).map(item => item.trim()).filter(Boolean);
    const exactNode = request.legacyNodeId?.trim();
    const relevant = /العنوان|النص|الصوره|الصورة|الفيديو|الفويس|الصوت|الخلفيه|الخلفية|الحاله|الحالة|الضغطه|الضغطة|من البدايه|من البداية|مع السابق|بعد السابق|عند الضغط|بالضغط|تلقائي|تلقايي|المنتصف|يمين|يسار|شمال|حجم|لون|شفافيه|شفافية/.test(normalized);
    if (!relevant)
        return;
    for (const rawClause of clauses) {
        const clause = normalizeArabic(rawClause);
        const targets = sceneTargetElements(slide, request, clause);
        const click = clickNumberFromText(rawClause, clause);
        const fromStart = /من البدايه|من البداية|قبل اي ضغطه|قبل أي ضغطة|ظاهر من البدايه|ظاهر من البداية/.test(clause);
        const size = numberAfter(rawClause, ["حجم", "مقاس", "font\\s*size"]);
        const backgroundColor = colorAfterMarker(rawClause, [/خلفيته(?:\s+بلون)?/i, /خلفية العنصر(?:\s+بلون)?/i]);
        const textColor = colorAfterMarker(rawClause, [/لون النص(?:\s*[:=])?/i, /النص\s+(?:بلون|لونه)/i, /لونه(?:\s+بلون)?/i, /بلون/i]) ?? (backgroundColor ? undefined : colorFromPrompt(rawClause, clause));
        const color = textColor ?? backgroundColor ?? colorFromPrompt(rawClause, clause);
        const content = lineContentValue(rawClause);
        if (/الخلفيه|الخلفية|background/.test(clause) && color && !locks.design) {
            for (const targetSlide of scopeSlides(project, request, slide))
                commands.push({ type: "slide.setBackground", slideId: targetSlide.id, background: { type: "color", value: color } });
            understood.push(`الخلفية ${color}${request.scope === "section" ? " على القسم" : request.scope === "project" ? " على المشروع" : ""}`);
            continue;
        }
        const pointIndex = pointNumberFromText(clause);
        if (backgroundColor && !locks.design && !exactNode && /العنوان|عنوان/.test(clause)) {
            const title = titleForSlide(slide);
            if (title) {
                const shape = makeShapeElement();
                shape.name = "خلفية العنوان";
                shape.fill = backgroundColor;
                shape.borderColor = backgroundColor;
                shape.borderWidth = 0;
                shape.borderRadius = 18;
                shape.rect = {
                    x: Math.max(16, title.rect.x - 24),
                    y: Math.max(16, title.rect.y - 16),
                    width: Math.min(project.canvas.width - Math.max(16, title.rect.x - 24) - 16, title.rect.width + 48),
                    height: Math.min(project.canvas.height - Math.max(16, title.rect.y - 16) - 16, title.rect.height + 32),
                    rotation: title.rect.rotation,
                };
                shape.zIndex = Math.max(0, title.zIndex - 1);
                commands.push({ type: "element.add", slideId: slide.id, element: shape });
                understood.push(`إضافة خلفية ${backgroundColor} خلف العنوان`);
            }
        }
        if (pointIndex && content && !locks.content && !exactNode) {
            const list = slide.elements.find(element => element.type === "bulletList");
            if (list && pointIndex <= list.items.length) {
                commands.push({ type: "list.updateItem", slideId: slide.id, elementId: list.id, index: pointIndex - 1, text: content });
                understood.push(`تحديث النقطة ${pointIndex} داخل قائمة النقاط`);
            }
            if (list && (color || size || click != null || fromStart))
                unsupported.push(`النقطة ${pointIndex} جزء من Bullet List واحدة؛ التلوين/الحجم/الكليك المستقل لكل Item يحتاج Item-level styling في نموذج المحتوى القادم.`);
        }
        if (exactNode && slide.source?.legacyInteraction) {
            const stateId = request.scope === "state" ? request.activeStateId : undefined;
            if (content && !locks.content) {
                commands.push(makeLegacyPatchCommand(slide.id, exactNode, "text", undefined, content, stateId));
                understood.push(`تغيير نص العنصر المحدد إلى «${content}»`);
            }
            if (size && !locks.design) {
                commands.push(makeLegacyPatchCommand(slide.id, exactNode, "style", "font-size", `${Math.max(6, Math.min(240, size))}px`, stateId));
                understood.push(`حجم العنصر المحدد ${size}`);
            }
            if (backgroundColor && !locks.design) {
                commands.push(makeLegacyPatchCommand(slide.id, exactNode, "style", "background-color", backgroundColor, stateId));
                understood.push(`خلفية العنصر المحدد ${backgroundColor}`);
            }
            if (textColor && !locks.design) {
                commands.push(makeLegacyPatchCommand(slide.id, exactNode, "style", "color", textColor, stateId));
                understood.push(`لون نص العنصر المحدد ${textColor}`);
            }
            if (!locks.design && /في المنتصف|في النص|محاذاه وسط|محاذاة وسط/.test(clause)) {
                commands.push(makeLegacyPatchCommand(slide.id, exactNode, "style", "text-align", "center", stateId));
                understood.push("توسيط محتوى العنصر المحدد");
            }
            if (!locks.interactions && (fromStart || click != null)) {
                commands.push(...legacyRevealCommands(slide, exactNode, fromStart ? 0 : click));
                understood.push(fromStart ? "العنصر المحدد ظاهر من البداية" : `العنصر المحدد يبدأ عند الضغطة ${click}`);
            }
            continue;
        }
        if (targets.length) {
            for (const element of targets) {
                if (content && !locks.content && element.type === "text")
                    commands.push({ type: "text.setContent", slideId: slide.id, elementId: element.id, text: content });
                if (size && !locks.design && element.type === "text")
                    commands.push({ type: "text.setFontSize", slideId: slide.id, elementId: element.id, fontSize: Math.max(6, Math.min(240, size)) });
                if (textColor && !locks.design && element.type === "text")
                    commands.push({ type: "text.setColor", slideId: slide.id, elementId: element.id, color: textColor });
                if (!locks.design && element.type === "text" && /في المنتصف|في النص|محاذاه وسط|محاذاة وسط/.test(clause)) {
                    commands.push({ type: "text.setAlign", slideId: slide.id, elementId: element.id, align: "center" }, { type: "element.move", slideId: slide.id, elementId: element.id, x: Math.round((project.canvas.width - element.rect.width) / 2), y: element.rect.y });
                }
                else if (!locks.design && /يمين/.test(clause))
                    commands.push({ type: "element.move", slideId: slide.id, elementId: element.id, x: Math.max(40, project.canvas.width - element.rect.width - 90), y: element.rect.y });
                else if (!locks.design && /يسار|شمال/.test(clause))
                    commands.push({ type: "element.move", slideId: slide.id, elementId: element.id, x: 90, y: element.rect.y });
                if (!locks.design && element.type === "image" && /كبر|كبّر|اكبر|أكبر/.test(clause))
                    commands.push({ type: "element.resize", slideId: slide.id, elementId: element.id, width: Math.min(project.canvas.width - 80, Math.round(element.rect.width * 1.18)), height: Math.min(project.canvas.height - 80, Math.round(element.rect.height * 1.18)) });
                if (!locks.interactions && (fromStart || click != null))
                    commands.push(nativeRevealCommand(slide.id, element, fromStart ? 0 : click));
                else if (!locks.interactions && /مع السابق/.test(clause)) {
                    const current = element.animation?.revealOrder ?? 0;
                    const max = Math.max(1, ...slide.elements.map(item => item.animation?.enabled ? (item.animation.revealOrder ?? 0) : 0));
                    commands.push(nativeRevealCommand(slide.id, element, current > 1 ? current - 1 : max));
                }
                else if (!locks.interactions && /بعد السابق/.test(clause)) {
                    const max = Math.max(0, ...slide.elements.filter(item => item.id !== element.id).map(item => item.animation?.enabled ? (item.animation.revealOrder ?? 0) : 0));
                    commands.push(nativeRevealCommand(slide.id, element, max + 1));
                }
                else if (!locks.interactions && !locks.timing && /تلقائي|تلقايي/.test(clause)) {
                    const seconds = numberAfter(rawClause, ["بعد", "تلقائي بعد"]) ?? 1;
                    commands.push({ type: "element.setAnimation", slideId: slide.id, elementId: element.id, enabled: true, entrance: "fadeIn", delayMs: Math.round(seconds * 1000), durationMs: 520, revealOrder: 0 });
                }
            }
            if (content && !locks.content)
                understood.push(`تحديث المحتوى لـ${targets.length} عنصر`);
            if (size && !locks.design)
                understood.push(`ضبط الحجم ${size}`);
            if (textColor && !locks.design)
                understood.push(`تطبيق لون النص ${textColor}`);
            if (!locks.interactions && click != null)
                understood.push(`الظهور عند الضغطة ${click}`);
            if (!locks.interactions && fromStart)
                understood.push("الظهور من البداية");
        }
        if (slide.source?.legacyInteraction && request.activeStateId && !locks.timing) {
            const state = slide.source.legacyInteraction.states.find(item => item.id === request.activeStateId);
            if (state && state.order > 0) {
                if (/مع السابق/.test(clause)) {
                    commands.push({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger: "with-previous" });
                    understood.push("الحالة الحالية تعمل مع السابقة");
                }
                else if (/بعد السابق/.test(clause)) {
                    commands.push({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger: "after-previous" });
                    understood.push("الحالة الحالية تعمل بعد السابقة");
                }
                else if (/عند الضغط|بالضغط/.test(clause) && click == null) {
                    commands.push({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger: "click" });
                    understood.push("الحالة الحالية تنتظر ضغطة");
                }
                else if (/تلقائي|تلقايي/.test(clause)) {
                    const seconds = numberAfter(rawClause, ["بعد", "تلقائي بعد"]) ?? 1;
                    commands.push({ type: "legacy.interactionStateUpdate", slideId: slide.id, stateId: state.id, trigger: "auto", delayMs: Math.round(seconds * 1000) });
                    understood.push(`الحالة الحالية تلقائية بعد ${seconds} ثانية`);
                }
            }
        }
    }
    if (locks.content || locks.design || locks.media || locks.interactions || locks.timing) {
        const on = Object.entries(locks).filter(([, value]) => value).map(([key]) => key);
        notes.push(`Locks فعالة: ${on.join(", ")}. لم يتم إنشاء أوامر تمس الأجزاء المقفلة.`);
    }
    if (/قسم الفويس|اقسم الفويس|split.*voice|split.*audio/.test(normalized))
        unsupported.push("تقسيم الفويس حسب ضغطة يحتاج Marker زمني صريح؛ المساعد لن يخمّن توقيتًا غير موجود.");
    if (/خلفيته/.test(normalized) && !exactNode)
        unsupported.push("خلفية Text Box مستقلة ليست ضمن نموذج النص Native الحالي؛ يمكن تغيير خلفية الشريحة أو استخدام Card/Shape، أما Legacy المحدد فيدعم Background Patch.");
}
function commandAllowedByLocks(command, locks) {
    const type = command.type;
    const legacyText = type === "legacy.patchUpsert" && command.patch.kind === "text";
    const legacyVisibility = type === "legacy.patchUpsert" && command.patch.kind === "visibility";
    const legacyDesign = type === "legacy.patchUpsert" && (command.patch.kind === "style" || command.patch.kind === "attribute");
    const addedMedia = type === "element.add" && ["image", "video", "audio"].includes(command.element.type);
    const addedDesign = type === "element.add" && command.element.type === "shape";
    const structure = type === "element.delete" || type === "element.duplicate";
    const content = legacyText || structure || /^(text\.setContent|list\.(addItem|updateItem|deleteItem)|card\.(setTitle|setBody)|question\.(setQuestion|addChoice|updateChoice|deleteChoice|setCorrectIndex|setExplanation)|note\.setText|comparison\.(setTitle|addItem|updateItem|deleteItem)|reading\.(setTitle|setPassage)|project\.rename|slide\.rename)$/.test(type);
    const design = legacyDesign || addedDesign || structure || /^(project\.setTheme|slide\.setBackground|element\.(move|resize|rotate|setZIndex|setOpacity|setGroupId)|text\.(setFontSize|setFontFamily|setFontWeight|setColor|setAlign|setLineHeight)|image\.|shape\.|card\.(setBackground|setAccentColor|setBorderRadius)|question\.setAccentColor|comparison\.setAccentColor|reading\.setAccentColor)/.test(type);
    const media = addedMedia || /^(asset\.|video\.|audio\.|slide\.(setVoiceOver|clearVoiceOver))/.test(type);
    const interactions = type === "element.setAnimation" || legacyVisibility;
    const timing = type === "legacy.interactionStateUpdate" || /^(video|audio)\.(setTimelineStartMs|setStartAt|setEndAt|setFade|setPlaybackRate)/.test(type);
    return !(locks.content && content || locks.design && design || locks.media && media || locks.interactions && interactions || locks.timing && timing);
}
export function explainScene(project, request) {
    const slide = activeSlide(project, request.activeSlideId);
    if (!slide)
        return ["لا توجد شريحة حالية."];
    const lines = [`الشريحة «${slide.name}»`];
    if (slide.source?.legacyInteraction?.states.length) {
        const states = [...slide.source.legacyInteraction.states].sort((a, b) => a.order - b.order);
        lines.push(`${states.length} حالات داخلية: ${states.map((state, index) => index === 0 ? "Base" : `${index}:${state.trigger}`).join(" · ")}`);
        if (request.activeStateId) {
            const state = states.find(item => item.id === request.activeStateId);
            if (state)
                lines.push(`الحالة الحالية: ${state.label} · ${state.trigger}${state.delayMs ? ` · ${state.delayMs}ms` : ""}`);
        }
        lines.push(`${slide.source.legacyPatches?.length ?? 0} Patch محفوظ فوق الأصل.`);
    }
    else {
        const counts = new Map();
        for (const element of slide.elements)
            counts.set(element.type, (counts.get(element.type) ?? 0) + 1);
        lines.push(`${slide.elements.length} عناصر: ${[...counts].map(([type, count]) => `${type}×${count}`).join(" · ") || "لا عناصر"}`);
        const reveals = slide.elements.filter(element => element.animation?.enabled).sort((a, b) => (a.animation?.revealOrder ?? 0) - (b.animation?.revealOrder ?? 0));
        if (reveals.length)
            lines.push(`ظهور تدريجي: ${reveals.map(element => `${element.name}@${element.animation?.revealOrder ?? 0}`).join(" · ")}`);
    }
    if (slide.voiceOver)
        lines.push("يوجد Voice-over مرتبط بالشريحة.");
    return lines;
}
/**
 * Deterministic offline Arabic/English planner. It intentionally covers safe, common editor operations only.
 * Unsupported requests are surfaced instead of guessed. A future remote provider can plug into the same interface.
 */
export function planLocalCopilot(project, request) {
    const raw = request.text.trim();
    const normalized = normalizeArabic(raw);
    const slide = activeSlide(project, request.activeSlideId);
    const selected = selectedElements(project, request);
    const commands = [];
    const understood = [];
    const unsupported = [];
    const notes = [];
    if (!raw)
        return { providerId: "local-scene-v2", providerName: "Scene Assistant", providerKind: "local", confidence: 0, understood: [], unsupported: ["اكتب طلبًا أولًا."], notes: [] };
    if (!slide)
        return { providerId: "local-scene-v2", providerName: "Scene Assistant", providerKind: "local", confidence: 0, understood: [], unsupported: ["المشروع لا يحتوي شريحة قابلة للتعديل."], notes: [] };
    if (/(اشرح|حلل|حلّل).*(الشريحه|الشريحة|المشهد)|(?:الشريحه|الشريحة|المشهد).*(بتعمل ايه|تعمل ايه|فيها ايه)/.test(normalized)) {
        return { providerId: "local-scene-v2", providerName: "Scene Assistant", providerKind: "local", confidence: .99, understood: explainScene(project, request), unsupported: [], notes: ["شرح Read-only؛ لم يتم إنشاء أي Command ولم يتغير المشروع."] };
    }
    appendSceneScenarioCommands(project, request, slide, commands, understood, unsupported, notes);
    const projectName = afterMarker(raw, [/(?:اسم المشروع|سم(?:ي|ّي) المشروع|غي(?:ر|ّر) اسم المشروع)\s*(?:الى|إلى|لـ|:|-)?\s*["“”«»']?([^\n"“”«»']+)/i]);
    if (/اسم المشروع|سمي المشروع|سمّي المشروع|غير اسم المشروع|غيّر اسم المشروع/.test(normalized) && projectName) {
        commands.push({ type: "project.rename", title: projectName });
        understood.push(`تغيير اسم المشروع إلى «${projectName}»`);
    }
    const slideName = afterMarker(raw, [/(?:اسم (?:الشريحة|السلايد)|سم(?:ي|ّي) (?:الشريحة|السلايد)|غي(?:ر|ّر) اسم (?:الشريحة|السلايد))\s*(?:الحالية)?\s*(?:الى|إلى|لـ|:|-)?\s*["“”«»']?([^\n"“”«»']+)/i]);
    if (/اسم الشريحه|اسم الشريحة|اسم السلايد|سمي الشريحه|سمي الشريحة|غير اسم الشريحه|غير اسم الشريحة/.test(normalized) && slideName) {
        commands.push({ type: "slide.rename", slideId: slide.id, name: slideName });
        understood.push(`تسمية الشريحة الحالية «${slideName}»`);
    }
    if (/(اضف|زود|اعمل|انشئ).*(شريحه|شريحة).*(جديد)/.test(normalized) || /شريحه جديده|شريحة جديدة/.test(normalized)) {
        const newSlide = applyThemeToSlide(makeSlide(`شريحة ${project.slides.length + 1}`), project.theme);
        const currentIndex = project.slides.findIndex((item) => item.id === slide.id);
        commands.push({ type: "slide.add", slide: newSlide, index: currentIndex + 1 });
        understood.push("إضافة شريحة جديدة بعد الشريحة الحالية");
    }
    if (/(كرر|ضاعف|duplicate).*(الشريحه|الشريحة|السلايد)/.test(normalized)) {
        const currentIndex = project.slides.findIndex((item) => item.id === slide.id);
        commands.push({ type: "slide.duplicate", slideId: slide.id, newSlideId: makeId("slide"), index: currentIndex + 1 });
        understood.push("تكرار الشريحة الحالية");
    }
    if (/(احذف|حذف|امسح).*(الشريحه|الشريحة|السلايد).*(الحالي|دي|هذه)?/.test(normalized)) {
        commands.push({ type: "slide.delete", slideId: slide.id });
        understood.push("حذف الشريحة الحالية");
    }
    if (/(ثيم|الثيم|الهوية|الستايل|theme)/.test(normalized)) {
        const preset = themeFromPrompt(normalized);
        if (preset) {
            commands.push({ type: "project.setTheme", theme: cloneTheme(preset.theme), restyle: true });
            understood.push(`تطبيق Theme «${preset.name}» على المشروع`);
        }
        else
            unsupported.push("تم طلب تغيير الـTheme لكن لم أتعرف على الهوية المطلوبة. جرّب: تاريخي، داكن، أخضر، أزرق.");
    }
    if (/(رتب|نظم|وازن|توازن|عمودين|راسي|رأسي|ركز).*(الشريحه|الشريحة|العناصر|الميديا|الصوره|الصورة|الفيديو)?/.test(normalized)) {
        const preset = layoutFromPrompt(normalized);
        if (preset) {
            const layoutCommands = buildSmartLayoutCommands(slide, project.canvas, preset);
            commands.push(...layoutCommands);
            understood.push(`ترتيب الشريحة باستخدام Smart Layout «${preset}»`);
            if (!layoutCommands.length)
                notes.push("لا توجد عناصر قابلة للتحريك في الشريحة الحالية.");
        }
    }
    if (/(الخلفيه|الخلفية|background)/.test(normalized) && /(غير|غيّر|خلي|اجعل|لون)/.test(normalized)) {
        const color = colorFromPrompt(raw, normalized);
        if (color) {
            commands.push({ type: "slide.setBackground", slideId: slide.id, background: { type: "color", value: color } });
            understood.push(`تغيير خلفية الشريحة إلى ${color}`);
        }
        else
            unsupported.push("تم طلب تغيير الخلفية لكن لم أتعرف على لون. استخدم اسم لون واضح أو HEX مثل #1D4ED8.");
    }
    const addTitleText = quotedText(raw) ?? afterMarker(raw, [/(?:اضف|أضف|حط|اكتب|اعمل)\s+عنوان\s*(?:باسم|مكتوب|:|-)?\s*(.+)$/i]);
    if (/(اضف|حط|اكتب|اعمل).*(عنوان)/.test(normalized) && addTitleText) {
        const element = makeTextElement(addTitleText);
        applyThemeToElement(element, project.theme);
        element.name = "عنوان";
        element.rect = { x: 140, y: 75, width: project.canvas.width - 280, height: 110, rotation: 0 };
        element.style.fontSize = 58;
        commands.push({ type: "element.add", slideId: slide.id, element });
        understood.push(`إضافة عنوان «${addTitleText}»`);
    }
    const footerText = quotedText(raw) ?? afterMarker(raw, [/(?:فوتر|footer)\s*(?:باسم|مكتوب فيه|مكتوب|:|-)?\s*(.+?)(?:\s+(?:و)?(?:طبقه|طبّقه|طبق|على كل الشرائح))?$/i]);
    if (/(فوتر|footer)/.test(normalized) && /(اعمل|اضف|حط|انشئ|ضيف)/.test(normalized)) {
        if (footerText && footerText.length <= 140) {
            const master = footerMaster(project, footerText);
            commands.push({ type: "master.add", master }, { type: "master.setDefault", masterId: master.id });
            understood.push(`إنشاء Footer عام «${footerText}» وتعيينه كـDefault Master`);
        }
        else
            unsupported.push("لإنشاء Footer اكتب النص بوضوح، ويفضل بين علامتي اقتباس.");
    }
    if (/(مقارنه|مقارنة)/.test(normalized) && /(حول|حوّل|اعمل|خلي).*(التحديد|العناصر|دول|دي)/.test(normalized)) {
        const comparisonCommands = comparisonFromSelection(project, request);
        if (comparisonCommands) {
            commands.push(...comparisonCommands);
            understood.push(`تحويل ${selected.length} عنصر من التحديد إلى Comparison واحد`);
            notes.push("التحويل يحذف العناصر الأصلية بعد إنشاء المقارنة؛ راجع الخطة قبل التطبيق.");
        }
        else
            unsupported.push("تحويل التحديد إلى مقارنة يحتاج تحديد عنصرين على الأقل.");
    }
    const textTargetsForFormatting = textTargets(project, request, normalized);
    if (/(كبر|كبّر|صغر|صغّر|حجم|مقاس|font size)/.test(normalized) && /(النص|العنوان|التحديد|الخط|font)/.test(normalized)) {
        if (textTargetsForFormatting.length) {
            for (const element of textTargetsForFormatting) {
                const command = commandForTextSize(element, slide.id, normalized, raw);
                if (command)
                    commands.push(command);
            }
            if (commands.length)
                understood.push(`تعديل حجم الخط لـ${textTargetsForFormatting.length} عنصر نصي`);
        }
        else
            unsupported.push("تعديل حجم الخط يحتاج تحديد نص أو ذكر العنوان بوضوح.");
    }
    if (/(وسّط النص|وسط النص|محاذاه وسط|محاذاة وسط|خلي النص في النص)/.test(normalized)) {
        if (textTargetsForFormatting.length) {
            for (const element of textTargetsForFormatting)
                commands.push({ type: "text.setAlign", slideId: slide.id, elementId: element.id, align: "center" });
            understood.push("توسيط النص");
        }
        else
            unsupported.push("توسيط النص يحتاج تحديد عنصر نصي.");
    }
    else if (/(محاذاه يمين|محاذاة يمين|النص يمين)/.test(normalized)) {
        if (textTargetsForFormatting.length) {
            for (const element of textTargetsForFormatting)
                commands.push({ type: "text.setAlign", slideId: slide.id, elementId: element.id, align: "right" });
            understood.push("محاذاة النص لليمين");
        }
    }
    else if (/(محاذاه شمال|محاذاة شمال|النص شمال|محاذاه يسار|محاذاة يسار)/.test(normalized)) {
        if (textTargetsForFormatting.length) {
            for (const element of textTargetsForFormatting)
                commands.push({ type: "text.setAlign", slideId: slide.id, elementId: element.id, align: "left" });
            understood.push("محاذاة النص لليسار");
        }
    }
    if (/(لون|color).*(النص|العنوان|الخط|التحديد)/.test(normalized)) {
        const color = colorFromPrompt(raw, normalized);
        if (color && textTargetsForFormatting.length) {
            for (const element of textTargetsForFormatting)
                commands.push({ type: "text.setColor", slideId: slide.id, elementId: element.id, color });
            understood.push(`تغيير لون النص إلى ${color}`);
        }
        else if (!color)
            unsupported.push("تم طلب لون للنص لكن لم أتعرف على اللون.");
        else
            unsupported.push("تغيير لون النص يحتاج تحديد نص أو ذكر العنوان.");
    }
    const selectionIds = selected.map((element) => element.id);
    if (/(وسّط|وسط|محاذاه|محاذاة).*(العناصر|التحديد)/.test(normalized) && selectionIds.length >= 2) {
        let mode = "centerX";
        if (/يمين/.test(normalized))
            mode = "right";
        else if (/شمال|يسار/.test(normalized))
            mode = "left";
        else if (/فوق|اعلى|أعلى/.test(normalized))
            mode = "top";
        else if (/تحت|اسفل|أسفل/.test(normalized))
            mode = "bottom";
        commands.push(...alignCommands(slide, selectionIds, mode));
        understood.push(`محاذاة ${selectionIds.length} عناصر محددة`);
    }
    if (/(وزع|توزيع).*(العناصر|التحديد)/.test(normalized)) {
        if (selectionIds.length >= 3) {
            const mode = /راسي|رأسي|عمودي/.test(normalized) ? "vertical" : "horizontal";
            commands.push(...distributeCommands(slide, selectionIds, mode));
            understood.push(`توزيع ${selectionIds.length} عناصر ${mode === "vertical" ? "رأسيًا" : "أفقيًا"}`);
        }
        else
            unsupported.push("التوزيع يحتاج تحديد 3 عناصر على الأقل.");
    }
    if (/(اخفي|اخفِ|إخفاء|خبي).*(التحديد|العناصر)/.test(normalized)) {
        if (selectionIds.length) {
            for (const elementId of selectionIds)
                commands.push({ type: "element.setVisible", slideId: slide.id, elementId, visible: false });
            understood.push(`إخفاء ${selectionIds.length} عنصر محدد`);
        }
        else
            unsupported.push("إخفاء العناصر يحتاج تحديد عنصر واحد على الأقل.");
    }
    if (/(اظهر|أظهر|اظهار).*(التحديد|العناصر)/.test(normalized) && !/(بالتتابع|واحد ورا|واحد وراء)/.test(normalized)) {
        if (selectionIds.length) {
            for (const elementId of selectionIds)
                commands.push({ type: "element.setVisible", slideId: slide.id, elementId, visible: true });
            understood.push(`إظهار ${selectionIds.length} عنصر محدد`);
        }
    }
    if (/(اقفل|ثبّت|ثبت|lock).*(التحديد|العناصر)/.test(normalized)) {
        if (selectionIds.length) {
            for (const elementId of selectionIds)
                commands.push({ type: "element.setLocked", slideId: slide.id, elementId, locked: true });
            understood.push(`قفل ${selectionIds.length} عنصر محدد`);
        }
        else
            unsupported.push("قفل العناصر يحتاج تحديد عنصر واحد على الأقل.");
    }
    if (/(افتح|فك).*(القفل|التحديد|العناصر)|unlock/.test(normalized)) {
        if (selectionIds.length) {
            for (const elementId of selectionIds)
                commands.push({ type: "element.setLocked", slideId: slide.id, elementId, locked: false });
            understood.push(`فك قفل ${selectionIds.length} عنصر محدد`);
        }
    }
    if (/(بالتتابع|واحد ورا التاني|واحد وراء الاخر|واحد وراء الآخر)/.test(normalized) && /(اظهر|أظهر|الحركه|الحركة|انيميشن|animation|العناصر)/.test(normalized)) {
        const targets = selected.length ? selected : slide.elements.filter((element) => element.visible && !element.locked);
        if (targets.length) {
            targets.forEach((element, index) => commands.push({
                type: "element.setAnimation",
                slideId: slide.id,
                elementId: element.id,
                enabled: true,
                entrance: "fadeIn",
                delayMs: index * 650,
                durationMs: 520,
                revealOrder: index + 1,
            }));
            understood.push(`ترتيب ظهور ${targets.length} عناصر بالتتابع`);
        }
    }
    const uniqueCommands = [];
    const signatures = new Set();
    const locks = resolvedLocks(request);
    for (const command of commands) {
        if (!commandAllowedByLocks(command, locks))
            continue;
        const signature = JSON.stringify(command);
        if (!signatures.has(signature)) {
            signatures.add(signature);
            uniqueCommands.push(command);
        }
    }
    if (!uniqueCommands.length && !unsupported.length)
        unsupported.push("الطلب خارج قدرات Local Copilot الحالية. سيصبح هذا النوع مناسبًا لمزود AI خارجي لاحقًا.");
    const confidence = uniqueCommands.length ? Math.max(0.45, Math.min(0.98, 0.62 + understood.length * 0.07 - unsupported.length * 0.08)) : 0.22;
    const plan = uniqueCommands.length ? createCommandPlan(project, raw.slice(0, 90), uniqueCommands, "ai", `Scene Assistant · scope=${request.scope} · locks=${Object.entries(locks).filter(([, v]) => v).map(([k]) => k).join(",") || "none"}`) : undefined;
    notes.unshift("Scene Assistant يعمل محليًا عبر Intent → Command Plan؛ لا يغير المشروع قبل المراجعة ولا يخمّن القيم الناقصة.");
    return { providerId: "local-scene-v2", providerName: "Scene Assistant", providerKind: "local", confidence, understood, unsupported, notes, plan };
}
export const localCopilotProvider = {
    id: "local-scene-v2",
    name: "Scene Assistant",
    kind: "local",
    isAvailable: () => true,
    async plan(project, request) { return planLocalCopilot(project, request); },
};
/** Adapter seam for a future server/provider. The callback must return a reviewed-command-compatible plan result. */
export function createExternalCopilotProvider(id, name, planner) {
    return { id, name, kind: "external", isAvailable: () => true, plan: planner };
}
export function copilotManifest() {
    return {
        protocol: COPILOT_PROTOCOL,
        protocolVersion: COPILOT_PROTOCOL_VERSION,
        planningFlow: ["prompt", "interpret", "command-plan", "dry-run", "review", "apply", "undo"],
        providers: [{ id: localCopilotProvider.id, kind: localCopilotProvider.kind, offline: true, sceneAware: true }],
        safety: {
            autoApply: false,
            stalePlanProtection: true,
            runtimeCommandValidation: true,
            unsupportedIntentPolicy: "surface-not-guess",
        },
        localCapabilities: [
            "slide-create-duplicate-delete-rename",
            "project-rename",
            "theme-change",
            "smart-layout",
            "slide-background-color",
            "text-size-color-alignment",
            "selection-align-distribute-hide-lock",
            "sequential-reveal",
            "selection-to-comparison",
            "default-footer-master",
            "multi-line-scene-scenarios",
            "exact-legacy-selected-node-patches",
            "click-reveal-assignment",
            "state-trigger-timing",
            "scene-explain-read-only",
            "content-design-media-interaction-timing-locks",
            "selection-state-slide-section-project-scopes",
        ],
    };
}
