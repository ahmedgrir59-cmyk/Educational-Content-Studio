function nearest(targets, values, threshold) {
    let best = null;
    for (const source of values) {
        for (const target of targets) {
            const delta = target.value - source.value;
            if (Math.abs(delta) > threshold)
                continue;
            if (!best || Math.abs(delta) < Math.abs(best.delta)) {
                best = { delta, guide: target.value, kind: target.kind };
            }
        }
    }
    return best;
}
export function snapMovingRect(rect, canvas, otherElements, threshold = 10) {
    const xSources = [
        { value: rect.x, offset: 0, kind: "element" },
        { value: rect.x + rect.width / 2, offset: rect.width / 2, kind: "element" },
        { value: rect.x + rect.width, offset: rect.width, kind: "element" },
    ];
    const ySources = [
        { value: rect.y, offset: 0, kind: "element" },
        { value: rect.y + rect.height / 2, offset: rect.height / 2, kind: "element" },
        { value: rect.y + rect.height, offset: rect.height, kind: "element" },
    ];
    const xTargets = [
        { value: 0, offset: 0, kind: "canvas" },
        { value: canvas.width / 2, offset: 0, kind: "canvas" },
        { value: canvas.width, offset: 0, kind: "canvas" },
    ];
    const yTargets = [
        { value: 0, offset: 0, kind: "canvas" },
        { value: canvas.height / 2, offset: 0, kind: "canvas" },
        { value: canvas.height, offset: 0, kind: "canvas" },
    ];
    for (const element of otherElements) {
        if (!element.visible)
            continue;
        xTargets.push({ value: element.rect.x, offset: 0, kind: "element" }, { value: element.rect.x + element.rect.width / 2, offset: 0, kind: "element" }, { value: element.rect.x + element.rect.width, offset: 0, kind: "element" });
        yTargets.push({ value: element.rect.y, offset: 0, kind: "element" }, { value: element.rect.y + element.rect.height / 2, offset: 0, kind: "element" }, { value: element.rect.y + element.rect.height, offset: 0, kind: "element" });
    }
    const xMatch = nearest(xTargets, xSources, threshold);
    const yMatch = nearest(yTargets, ySources, threshold);
    return {
        x: rect.x + (xMatch?.delta ?? 0),
        y: rect.y + (yMatch?.delta ?? 0),
        guides: [
            ...(xMatch ? [{ axis: "x", value: xMatch.guide, kind: xMatch.kind }] : []),
            ...(yMatch ? [{ axis: "y", value: yMatch.guide, kind: yMatch.kind }] : []),
        ],
    };
}
