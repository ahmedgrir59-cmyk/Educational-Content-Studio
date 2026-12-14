import type { CanvasSize, Rect, SlideElement } from "./types.js";

export type SnapGuide = {
  axis: "x" | "y";
  value: number;
  kind: "canvas" | "element";
};

export type SnapResult = {
  x: number;
  y: number;
  guides: SnapGuide[];
};

type Anchor = { value: number; offset: number; kind: "canvas" | "element" };

function nearest(targets: Anchor[], values: Anchor[], threshold: number) {
  let best: { delta: number; guide: number; kind: "canvas" | "element" } | null = null;
  for (const source of values) {
    for (const target of targets) {
      const delta = target.value - source.value;
      if (Math.abs(delta) > threshold) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) {
        best = { delta, guide: target.value, kind: target.kind };
      }
    }
  }
  return best;
}

export function snapMovingRect(
  rect: Pick<Rect, "x" | "y" | "width" | "height">,
  canvas: CanvasSize,
  otherElements: SlideElement[],
  threshold = 10,
): SnapResult {
  const xSources: Anchor[] = [
    { value: rect.x, offset: 0, kind: "element" },
    { value: rect.x + rect.width / 2, offset: rect.width / 2, kind: "element" },
    { value: rect.x + rect.width, offset: rect.width, kind: "element" },
  ];
  const ySources: Anchor[] = [
    { value: rect.y, offset: 0, kind: "element" },
    { value: rect.y + rect.height / 2, offset: rect.height / 2, kind: "element" },
    { value: rect.y + rect.height, offset: rect.height, kind: "element" },
  ];

  const xTargets: Anchor[] = [
    { value: 0, offset: 0, kind: "canvas" },
    { value: canvas.width / 2, offset: 0, kind: "canvas" },
    { value: canvas.width, offset: 0, kind: "canvas" },
  ];
  const yTargets: Anchor[] = [
    { value: 0, offset: 0, kind: "canvas" },
    { value: canvas.height / 2, offset: 0, kind: "canvas" },
    { value: canvas.height, offset: 0, kind: "canvas" },
  ];

  for (const element of otherElements) {
    if (!element.visible) continue;
    xTargets.push(
      { value: element.rect.x, offset: 0, kind: "element" },
      { value: element.rect.x + element.rect.width / 2, offset: 0, kind: "element" },
      { value: element.rect.x + element.rect.width, offset: 0, kind: "element" },
    );
    yTargets.push(
      { value: element.rect.y, offset: 0, kind: "element" },
      { value: element.rect.y + element.rect.height / 2, offset: 0, kind: "element" },
      { value: element.rect.y + element.rect.height, offset: 0, kind: "element" },
    );
  }

  const xMatch = nearest(xTargets, xSources, threshold);
  const yMatch = nearest(yTargets, ySources, threshold);

  return {
    x: rect.x + (xMatch?.delta ?? 0),
    y: rect.y + (yMatch?.delta ?? 0),
    guides: [
      ...(xMatch ? [{ axis: "x" as const, value: xMatch.guide, kind: xMatch.kind }] : []),
      ...(yMatch ? [{ axis: "y" as const, value: yMatch.guide, kind: yMatch.kind }] : []),
    ],
  };
}
