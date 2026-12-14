import { makeId } from "./factory.js";
function clone(value) { return structuredClone(value); }
export function createMasterFromSelection(project, slideId, elementIds, name = "Master جديد", includeBackground = true) {
    const slide = project.slides.find(item => item.id === slideId);
    if (!slide)
        throw new Error(`Slide not found: ${slideId}`);
    const selected = slide.elements.filter(element => elementIds.includes(element.id));
    if (!selected.length && !includeBackground)
        throw new Error("اختر عناصر أو فعّل حفظ الخلفية");
    const now = new Date().toISOString();
    const elements = selected.map(element => { const next = clone(element); next.id = makeId(`master-${element.type}`); next.locked = true; next.groupId = undefined; return next; });
    return { id: makeId("master"), name, background: includeBackground ? clone(slide.background) : undefined, elements, createdAt: now, updatedAt: now };
}
export function masterUsage(project, masterId) {
    const directSlides = project.slides.filter(slide => slide.masterId === masterId).map(slide => slide.id);
    const sectionSlides = project.sections.filter(section => section.masterId === masterId).flatMap(section => section.slideIds);
    const inheritedDefault = project.defaultMasterId === masterId ? project.slides.filter(slide => !slide.masterId && !project.sections.some(section => section.masterId && section.slideIds.includes(slide.id))).map(slide => slide.id) : [];
    return Array.from(new Set([...directSlides, ...sectionSlides, ...inheritedDefault]));
}
export function safeMasterBackground(background) { return background ? clone(background) : undefined; }
export function safeMasterElements(elements) { return elements.map(clone); }
