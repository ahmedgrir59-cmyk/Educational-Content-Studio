function picked(slide, ids) {
    const set = new Set(ids);
    return slide.elements.filter(e => set.has(e.id));
}
function bounds(elements) {
    const left = Math.min(...elements.map(e => e.rect.x));
    const top = Math.min(...elements.map(e => e.rect.y));
    const right = Math.max(...elements.map(e => e.rect.x + e.rect.width));
    const bottom = Math.max(...elements.map(e => e.rect.y + e.rect.height));
    return { left, top, right, bottom, width: right - left, height: bottom - top, centerX: (left + right) / 2, centerY: (top + bottom) / 2 };
}
export function groupCommands(slide, ids, groupId) {
    const valid = picked(slide, ids);
    return valid.map(e => ({ type: "element.setGroupId", slideId: slide.id, elementId: e.id, groupId }));
}
export function ungroupCommands(slide, ids) {
    const groupIds = new Set(picked(slide, ids).map(e => e.groupId).filter(Boolean));
    if (!groupIds.size)
        return [];
    return slide.elements.filter(e => e.groupId && groupIds.has(e.groupId)).map(e => ({ type: "element.setGroupId", slideId: slide.id, elementId: e.id, groupId: undefined }));
}
export function alignCommands(slide, ids, mode) {
    const elements = picked(slide, ids);
    if (elements.length < 2)
        return [];
    const b = bounds(elements);
    return elements.map(e => {
        let x = e.rect.x, y = e.rect.y;
        if (mode === "left")
            x = b.left;
        else if (mode === "centerX")
            x = b.centerX - e.rect.width / 2;
        else if (mode === "right")
            x = b.right - e.rect.width;
        else if (mode === "top")
            y = b.top;
        else if (mode === "centerY")
            y = b.centerY - e.rect.height / 2;
        else if (mode === "bottom")
            y = b.bottom - e.rect.height;
        return { type: "element.move", slideId: slide.id, elementId: e.id, x, y };
    });
}
export function distributeCommands(slide, ids, mode) {
    const elements = picked(slide, ids);
    if (elements.length < 3)
        return [];
    if (mode === "horizontal") {
        const sorted = [...elements].sort((a, b) => a.rect.x - b.rect.x);
        const first = sorted[0], last = sorted.at(-1);
        const min = first.rect.x + first.rect.width / 2, max = last.rect.x + last.rect.width / 2;
        const gap = (max - min) / (sorted.length - 1);
        return sorted.map((e, i) => ({ type: "element.move", slideId: slide.id, elementId: e.id, x: min + gap * i - e.rect.width / 2, y: e.rect.y }));
    }
    const sorted = [...elements].sort((a, b) => a.rect.y - b.rect.y);
    const first = sorted[0], last = sorted.at(-1);
    const min = first.rect.y + first.rect.height / 2, max = last.rect.y + last.rect.height / 2;
    const gap = (max - min) / (sorted.length - 1);
    return sorted.map((e, i) => ({ type: "element.move", slideId: slide.id, elementId: e.id, x: e.rect.x, y: min + gap * i - e.rect.height / 2 }));
}
