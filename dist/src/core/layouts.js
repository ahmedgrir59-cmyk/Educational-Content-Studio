export const smartLayoutPresets = [
    { id: "balanced", name: "توازن ذكي", description: "يرتب العناصر في Grid متوازن مع الحفاظ على عنوان واضح." },
    { id: "title-content", name: "عنوان + محتوى", description: "عنوان علوي ومساحة محتوى كبيرة ومنظمة تحته." },
    { id: "split", name: "تقسيم عمودين", description: "يوزع العناصر بالتساوي يمين وشمال." },
    { id: "media-focus", name: "تركيز على الميديا", description: "يكبر الصورة/الفيديو ويضع الشرح في الجانب المقابل." },
    { id: "vertical", name: "تتابع رأسي", description: "يرتب العناصر من أعلى لأسفل بمسافات متساوية." },
];
function titleCandidate(elements) {
    const texts = elements.filter((e) => e.type === "text");
    if (!texts.length)
        return undefined;
    return [...texts].sort((a, b) => b.style.fontSize - a.style.fontSize || a.rect.y - b.rect.y)[0];
}
function rectCommands(slideId, element, x, y, width, height) {
    return [
        { type: "element.move", slideId, elementId: element.id, x: Math.round(x), y: Math.round(y) },
        { type: "element.resize", slideId, elementId: element.id, width: Math.max(60, Math.round(width)), height: Math.max(40, Math.round(height)) },
    ];
}
function grid(elements, x, y, w, h, cols, gap = 28) {
    const rows = Math.max(1, Math.ceil(elements.length / cols));
    const cw = (w - gap * (cols - 1)) / cols;
    const ch = (h - gap * (rows - 1)) / rows;
    return elements.flatMap((e, i) => rectCommands("", e, x + (i % cols) * (cw + gap), y + Math.floor(i / cols) * (ch + gap), cw, ch));
}
export function buildSmartLayoutCommands(slide, canvas, preset) {
    const movable = slide.elements.filter(e => e.visible && !e.locked);
    if (!movable.length)
        return [];
    const title = titleCandidate(movable);
    const body = movable.filter(e => e.id !== title?.id);
    const commands = [];
    const add = (element, x, y, w, h) => commands.push(...rectCommands(slide.id, element, x, y, w, h));
    const W = canvas.width, H = canvas.height;
    const marginX = 120, contentW = W - marginX * 2;
    if (preset === "balanced") {
        if (title)
            add(title, marginX, 70, contentW, 100);
        const list = title ? body : movable;
        const top = title ? 205 : 90;
        const height = H - top - 90;
        const cols = list.length <= 2 ? list.length : Math.min(3, Math.ceil(Math.sqrt(list.length)));
        const rows = Math.max(1, Math.ceil(list.length / Math.max(1, cols)));
        const gap = 28, cw = (contentW - gap * (cols - 1)) / Math.max(1, cols), ch = (height - gap * (rows - 1)) / rows;
        list.forEach((e, i) => add(e, marginX + (i % Math.max(1, cols)) * (cw + gap), top + Math.floor(i / Math.max(1, cols)) * (ch + gap), cw, ch));
    }
    if (preset === "title-content") {
        if (title)
            add(title, 130, 65, W - 260, 115);
        const list = title ? body : movable;
        const top = 220, height = H - top - 95;
        if (list.length === 1)
            add(list[0], 170, top, W - 340, height);
        else {
            const cols = 2, gap = 32, cw = (W - 300 - gap) / 2, rows = Math.ceil(list.length / 2), ch = (height - gap * (rows - 1)) / rows;
            list.forEach((e, i) => add(e, 134 + (i % 2) * (cw + gap), top + Math.floor(i / 2) * (ch + gap), cw, ch));
        }
    }
    if (preset === "split") {
        if (title)
            add(title, 130, 60, W - 260, 105);
        const list = title ? body : movable;
        const top = 205, height = H - top - 85, gap = 34, cw = (W - 300 - gap) / 2;
        const left = list.filter((_, i) => i % 2 === 0), right = list.filter((_, i) => i % 2 === 1);
        const placeCol = (items, x) => { const g = 24, ch = (height - g * Math.max(0, items.length - 1)) / Math.max(1, items.length); items.forEach((e, i) => add(e, x, top + i * (ch + g), cw, ch)); };
        placeCol(right, 133);
        placeCol(left, 133 + cw + gap);
    }
    if (preset === "media-focus") {
        if (title)
            add(title, 130, 58, W - 260, 105);
        const list = title ? body : movable;
        const media = list.filter(e => e.type === "image" || e.type === "video");
        const primary = media[0] ?? list[0];
        const others = list.filter(e => e.id !== primary?.id);
        const top = 205, height = H - top - 88;
        if (primary)
            add(primary, 820, top, 650, height);
        const leftX = 130, leftW = 620, gap = 22, ch = (height - gap * Math.max(0, others.length - 1)) / Math.max(1, others.length);
        others.forEach((e, i) => add(e, leftX, top + i * (ch + gap), leftW, ch));
    }
    if (preset === "vertical") {
        const gap = 24, top = 70, bottom = 75, height = H - top - bottom;
        const list = movable;
        const weighted = list.map(e => e.id === title?.id ? 0.65 : 1);
        const total = weighted.reduce((a, b) => a + b, 0);
        const usable = height - gap * Math.max(0, list.length - 1);
        let y = top;
        list.forEach((e, i) => { const h = usable * (weighted[i] / total); add(e, 150, y, W - 300, h); y += h + gap; });
    }
    return commands;
}
