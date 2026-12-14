import { analyzeAssets } from "./assetManager.js";
import { timelineMediaEndMs, validateMediaEnvelope, voiceOverAsTimedMedia } from "./mediaTimeline.js";
export function runProjectHealthCheck(project) {
    const issues = [];
    const add = (severity, title, detail, slideId, elementId) => issues.push({ id: `health-${issues.length + 1}`, severity, title, detail, slideId, elementId });
    const assets = analyzeAssets(project);
    for (const ref of assets.missingReferences)
        add("error", "Asset مفقود", `الشريحة تشير إلى Asset غير موجود (${ref.assetId}) — ${ref.role}.`, ref.slideId);
    if (assets.unused.length)
        add("info", "Assets غير مستخدمة", `${assets.unused.length} ملف موجود داخل المشروع ولا تستخدمه أي شريحة.`);
    if (assets.duplicateGroups.length)
        add("warning", "Assets مكررة", `${assets.duplicateGroups.length} مجموعة ملفات تبدو مكررة ويمكن تنظيفها لاحقًا.`);
    const ids = new Set();
    const duplicateIds = [];
    const register = (id) => { if (ids.has(id))
        duplicateIds.push(id); ids.add(id); };
    register(project.id);
    for (const asset of project.assets)
        register(asset.id);
    for (const master of project.masters) {
        register(master.id);
        for (const element of master.elements)
            register(element.id);
    }
    for (const component of project.components) {
        register(component.id);
        // Component element IDs are template-local by design and may legitimately
        // originate from elements that still exist on a slide. Only duplicates
        // inside the same component are an error.
        const local = new Set();
        for (const element of component.elements) {
            if (local.has(element.id))
                duplicateIds.push(`${component.id}:${element.id}`);
            local.add(element.id);
        }
    }
    for (const slide of project.slides) {
        register(slide.id);
        for (const element of slide.elements)
            register(element.id);
    }
    if (duplicateIds.length)
        add("error", "IDs مكررة", `تم اكتشاف ${duplicateIds.length} ID مكرر في نطاق يجب أن يكون فريدًا؛ ده ممكن يسبب Copy/Merge غير متوقع.`);
    const masterIds = new Set(project.masters.map(master => master.id));
    if (project.defaultMasterId && !masterIds.has(project.defaultMasterId))
        add("error", "Default Master مفقود", `المشروع يشير إلى Master غير موجود (${project.defaultMasterId}).`);
    for (const slide of project.slides)
        if (slide.masterId && !masterIds.has(slide.masterId))
            add("error", "Master مفقود", `«${slide.name}» تشير إلى Master غير موجود.`, slide.id);
    for (const section of project.sections)
        if (section.masterId && !masterIds.has(section.masterId))
            add("error", "Section Master مفقود", `القسم «${section.name}» يشير إلى Master غير موجود.`);
    for (const component of project.components) {
        const known = new Set(component.assets.map(asset => asset.id));
        for (const element of component.elements) {
            if ((element.type === "image" || element.type === "video" || element.type === "audio") && !known.has(element.assetId) && !project.assets.some(asset => asset.id === element.assetId))
                add("warning", "Component Asset مفقود", `المكوّن «${component.name}» يحتوي مرجع Media غير متاح (${element.assetId}).`);
        }
    }
    for (const slide of project.slides) {
        if (!slide.elements.length)
            add("info", "شريحة فارغة", `«${slide.name}» لا تحتوي عناصر.`, slide.id);
        for (const element of slide.elements) {
            const r = element.rect;
            if (r.x < 0 || r.y < 0 || r.x + r.width > project.canvas.width || r.y + r.height > project.canvas.height)
                add("warning", "عنصر خارج حدود الشريحة", `«${element.name}» يتجاوز مساحة الـCanvas.`, slide.id, element.id);
            if (!element.visible)
                add("info", "عنصر مخفي", `«${element.name}» مخفي ولن يظهر في العرض.`, slide.id, element.id);
            if (element.type === "question") {
                if (element.choices.length < 2)
                    add("error", "سؤال بدون اختيارات كافية", `«${slide.name}» يحتوي سؤالًا بأقل من اختيارين.`, slide.id, element.id);
                if (element.correctIndex < 0 || element.correctIndex >= element.choices.length)
                    add("error", "إجابة صحيحة غير صالحة", `مؤشر الإجابة الصحيحة خارج نطاق الاختيارات.`, slide.id, element.id);
                if (element.choices.some(choice => !choice.trim()))
                    add("warning", "اختيار فارغ", `يوجد اختيار فارغ داخل سؤال في «${slide.name}».`, slide.id, element.id);
            }
            if (element.type === "video" || element.type === "audio") {
                const asset = project.assets.find(a => a.id === element.assetId);
                const mediaEnd = timelineMediaEndMs(element, asset);
                if (mediaEnd && mediaEnd > (slide.durationMs ?? 10000) + 50)
                    add("warning", "Media أطول من الشريحة", `«${element.name}» ينتهي بعد مدة الشريحة.`, slide.id, element.id);
                for (const warning of validateMediaEnvelope(element, asset))
                    add("warning", "إعداد Trim/Fade يحتاج مراجعة", `${element.name}: ${warning}`, slide.id, element.id);
            }
        }
        if (slide.voiceOver) {
            const asset = project.assets.find(a => a.id === slide.voiceOver?.assetId);
            const timed = voiceOverAsTimedMedia(slide.voiceOver);
            const end = timelineMediaEndMs(timed, asset);
            if (end > (slide.durationMs ?? 10000) + 50)
                add("warning", "Voice-over أطول من الشريحة", `التعليق الصوتي في «${slide.name}» يتجاوز مدة الشريحة.`, slide.id);
            for (const warning of validateMediaEnvelope(timed, asset))
                add("warning", "Voice-over Fade يحتاج مراجعة", warning, slide.id);
        }
    }
    if (project.slides.length > 150)
        add("warning", "مشروع كبير", `${project.slides.length} شريحة. يفضّل تقسيمه Sections ومراقبة الأداء.`);
    const embeddedMB = assets.embeddedBytesApprox / 1024 / 1024;
    if (embeddedMB > 100)
        add("warning", "حجم Assets مدمجة كبير", `حوالي ${embeddedMB.toFixed(1)} MB داخل JSON. Project Container الخارجي سيكون أفضل للميديا الكبيرة.`);
    const errors = issues.filter(x => x.severity === "error").length, warnings = issues.filter(x => x.severity === "warning").length, info = issues.filter(x => x.severity === "info").length;
    const score = Math.max(0, 100 - errors * 15 - warnings * 5 - Math.min(10, info));
    return { score, errors, warnings, info, issues, checkedAt: new Date().toISOString(), metrics: { slides: project.slides.length, elements: project.slides.reduce((n, s) => n + s.elements.length, 0), assets: project.assets.length, embeddedMB: Number(embeddedMB.toFixed(2)) } };
}
