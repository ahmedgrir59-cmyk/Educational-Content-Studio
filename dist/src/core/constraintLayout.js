export const DEFAULT_LESSON_CANVAS = { width: 1600, height: 900 };
export const DEFAULT_SAFE_AREA = { left: 110, right: 110, top: 205, bottom: 85 };
function clampCount(count) { return Math.max(0, Math.min(12, Math.floor(count))); }
function rect(x, y, width, height) { return { x, y, width, height, rotation: 0 }; }
/** Deterministic grid layout. The caller supplies semantic intent; this engine owns coordinates. */
export function gridRects(count, maxColumns = 3, canvas = DEFAULT_LESSON_CANVAS) {
    count = clampCount(count);
    if (!count)
        return [];
    const cols = Math.max(1, Math.min(maxColumns, count)), rows = Math.ceil(count / cols), gapX = 36, gapY = 28;
    const left = 140, right = 140, top = 225, bottom = 90, availableW = canvas.width - left - right, availableH = canvas.height - top - bottom;
    const width = (availableW - gapX * (cols - 1)) / cols, height = Math.min(205, (availableH - gapY * (rows - 1)) / rows);
    const totalH = rows * height + (rows - 1) * gapY, startY = top + Math.max(0, (availableH - totalH) / 2);
    return Array.from({ length: count }, (_, i) => rect(left + (i % cols) * (width + gapX), startY + Math.floor(i / cols) * (height + gapY), width, height));
}
export function stackedRects(count, canvas = DEFAULT_LESSON_CANVAS) {
    count = clampCount(count);
    if (!count)
        return [];
    const left = 200, width = canvas.width - left * 2, top = 215, bottom = 90, gap = 14, available = canvas.height - top - bottom;
    const height = Math.min(76, (available - gap * (count - 1)) / count);
    return Array.from({ length: count }, (_, i) => rect(left, top + i * (height + gap), width, height));
}
export function splitMediaLayout(count, canvas = DEFAULT_LESSON_CANVAS) {
    count = Math.min(7, clampCount(count));
    const contentX = 110, contentWidth = 690, mediaX = 875, mediaWidth = 615, top = 225, bottom = 115, gap = 12, available = canvas.height - top - bottom;
    const rowH = Math.min(76, (available - gap * Math.max(0, count - 1)) / Math.max(1, count));
    return {
        contentRects: Array.from({ length: count }, (_, i) => rect(contentX, top + i * (rowH + gap), contentWidth, rowH)),
        mediaRect: rect(mediaX, 225, mediaWidth, 480),
        mediaHintRect: rect(mediaX + 75, 390, mediaWidth - 150, 150),
    };
}
export function branchLayout(count, canvas = DEFAULT_LESSON_CANVAS) {
    count = Math.min(6, Math.max(2, clampCount(count)));
    const center = rect(canvas.width / 2 - 240, 205, 480, 150), children = gridRects(count, 3, canvas).map(r => ({ ...r, y: r.y + 140, height: Math.min(r.height, 170) }));
    return { center, children };
}
export function withinCanvas(r, canvas = DEFAULT_LESSON_CANVAS) { return r.x >= 0 && r.y >= 0 && r.width > 0 && r.height > 0 && r.x + r.width <= canvas.width + .001 && r.y + r.height <= canvas.height + .001; }
