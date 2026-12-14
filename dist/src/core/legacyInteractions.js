import { prepareLegacyReferenceHtmlFromAssets } from "./legacyPatches.js";
function revealDisplayFor(node) {
    const tag = node.tagName.toLowerCase();
    if (tag === "span" || tag === "strong" || tag === "em" || tag === "b" || tag === "i" || tag === "small" || tag === "a")
        return "inline";
    if (tag === "li")
        return "list-item";
    if (tag === "tr")
        return "table-row";
    if (tag === "td" || tag === "th")
        return "table-cell";
    return "block";
}
/**
 * Recover deterministic interaction states from the common `.reveal` markup
 * used by legacy multi-screen lessons. This is intentionally a settled-state
 * representation: it preserves the exact reference as the template and stores
 * only the body state after each progressive reveal.
 */
export function buildRevealInteractionFromReference(reference, slideId) {
    if (typeof DOMParser === "undefined")
        return undefined;
    const templateDoc = new DOMParser().parseFromString(reference.html, "text/html");
    const revealCount = templateDoc.querySelectorAll(".reveal").length;
    if (!revealCount)
        return undefined;
    const css = Array.from(templateDoc.querySelectorAll("style")).map(node => node.textContent ?? "").join("\n");
    const revealUsesDisplayNone = /\.reveal(?:[.#:[\\]\\w\\s>+~,*-]*)?\s*\{[^}]*\bdisplay\s*:\s*none\b/i.test(css);
    const states = [];
    for (let stateIndex = 0; stateIndex <= revealCount; stateIndex++) {
        const doc = new DOMParser().parseFromString(reference.html, "text/html");
        const reveals = Array.from(doc.querySelectorAll(".reveal"));
        reveals.slice(0, stateIndex).forEach(node => {
            node.classList.remove("hidden", "hide", "is-hidden");
            node.classList.add("active", "show", "visible", "revealed", "is-visible");
            node.removeAttribute("hidden");
            node.setAttribute("aria-hidden", "false");
            node.style.setProperty("opacity", "1", "important");
            node.style.setProperty("visibility", "visible", "important");
            node.style.setProperty("transform", "none", "important");
            node.style.setProperty("filter", "none", "important");
            node.style.setProperty("clip-path", "none", "important");
            node.style.setProperty("max-height", "none", "important");
            node.style.setProperty("transition", "none", "important");
            node.style.setProperty("animation", "none", "important");
            if (revealUsesDisplayNone || node.style.display === "none")
                node.style.setProperty("display", revealDisplayFor(node), "important");
        });
        states.push({
            id: `${slideId}-reveal-${stateIndex}`,
            label: stateIndex === 0 ? "الحالة الأساسية" : `بعد الضغطة ${stateIndex}`,
            order: stateIndex,
            trigger: stateIndex === 0 ? "initial" : "click",
            snapshot: { capturedBodyHtml: doc.body.innerHTML },
        });
    }
    return { version: 1, template: reference, initialStateId: states[0].id, states };
}
function nestedTargetDocument(doc) {
    const frame = doc.querySelector("iframe[srcdoc]");
    if (!frame?.getAttribute("srcdoc"))
        return { doc };
    try {
        const nested = new DOMParser().parseFromString(frame.getAttribute("srcdoc"), "text/html");
        return { doc: nested, frame };
    }
    catch {
        return { doc };
    }
}
function makeLine(doc, text, active, oldMode) {
    const line = doc.createElement("div");
    line.className = oldMode ? `line ${active ? "active" : "old"}` : `line${active ? " active" : ""}`;
    line.textContent = text;
    return line;
}
/** Apply a compact imported state snapshot to the static exact template. */
export function applyLegacyInteractionSnapshot(doc, state) {
    const step = state.snapshot;
    const target = nestedTargetDocument(doc);
    const work = target.doc;
    if (step.capturedTargetHtml != null && work.body) {
        try {
            const capturedDoc = new DOMParser().parseFromString(`<body>${step.capturedTargetHtml}</body>`, "text/html");
            const captured = capturedDoc.body.firstElementChild;
            const current = work.querySelector(".screen.ecs-exact-target,.screen.ecs-capture-target");
            if (captured && current) {
                const imported = work.importNode(captured, true);
                imported.classList.add("ecs-exact-target");
                imported.classList.remove("ecs-capture-target");
                current.replaceWith(imported);
            }
            else if (captured) {
                work.body.innerHTML = step.capturedTargetHtml;
            }
        }
        catch {
            work.body.innerHTML = step.capturedTargetHtml;
        }
        if (target.frame)
            target.frame.setAttribute("srcdoc", "<!doctype html>" + work.documentElement.outerHTML);
        return doc;
    }
    if (step.capturedBodyHtml != null && work.body) {
        work.body.innerHTML = step.capturedBodyHtml;
        if (target.frame)
            target.frame.setAttribute("srcdoc", "<!doctype html>" + work.documentElement.outerHTML);
        return doc;
    }
    const title = work.querySelector("#title");
    if (title && step.title != null)
        title.textContent = step.title;
    const lines = (step.mainLines ?? step.bullets ?? []).filter(Boolean);
    const linesRoot = work.querySelector("#definitionLines,#lines");
    if (linesRoot && (step.mainLines || step.bullets)) {
        linesRoot.innerHTML = "";
        const oldMode = linesRoot.id === "lines";
        const focusWord = step.focus?.split(" ")[0] ?? "";
        lines.forEach((line, i) => {
            const active = oldMode ? i === lines.length - 1 : !!focusWord && line.includes(focusWord);
            linesRoot.appendChild(makeLine(work, line, active, oldMode));
        });
    }
    const explain = work.querySelector("#explain");
    if (explain && (step.explain != null || step.lead != null))
        explain.textContent = step.explain ?? step.lead ?? "";
    const qText = work.querySelector("#questionText");
    if (qText && step.question != null)
        qText.textContent = step.question;
    const qBlock = work.querySelector("#questionBlock,#question");
    if (qBlock && step.question != null)
        qBlock.classList.toggle("hide", !step.question);
    const teacher = work.querySelector("#teacherText");
    if (teacher && (step.note != null || step.teacher != null))
        teacher.textContent = step.note ?? step.teacher ?? "";
    const world = work.querySelector("#world,.world");
    if (world && step.camera)
        world.style.transform = `scale(${step.camera.scale ?? 1}) translate(${step.camera.x ?? 0}%,${step.camera.y ?? 0}%)`;
    const visibleIds = new Set(step.visible ?? []);
    const active = Array.isArray(step.active) ? step.active : (step.active && step.active !== "all" ? [step.active] : []);
    active.forEach(value => visibleIds.add(value));
    work.querySelectorAll(".layer[id]").forEach(el => {
        if (el.classList.contains("base") || el.classList.contains("foreground"))
            return;
        el.classList.toggle("visible", visibleIds.has(el.id));
    });
    work.querySelectorAll("[data-layer]").forEach(el => el.classList.toggle("show", visibleIds.has(el.getAttribute("data-layer") ?? "")));
    if (step.scene != null)
        work.querySelectorAll("[data-scene]").forEach(el => el.classList.toggle("show", el.getAttribute("data-scene") === step.scene));
    const sourceCard = work.querySelector("#sourceCard,.source-card");
    if (sourceCard && step.source != null)
        sourceCard.classList.toggle("show", !!step.source);
    const sourceImg = work.querySelector("#sourceImg");
    if (sourceImg && step.sourceAssetToken)
        sourceImg.setAttribute("src", step.sourceAssetToken);
    const sourceTag = work.querySelector(".source-tag");
    if (sourceTag && step.source)
        sourceTag.textContent = `من الكتاب · ص${step.source}`;
    if (target.frame)
        target.frame.setAttribute("srcdoc", "<!doctype html>" + work.documentElement.outerHTML);
    return doc;
}
export function statePatches(patches, stateId) {
    const all = patches ?? [];
    if (!stateId)
        return all.filter(patch => !patch.stateId);
    return [
        ...all.filter(patch => !patch.stateId),
        ...all.filter(patch => patch.stateId === stateId),
    ];
}
export function selectedInteractionState(sequence, stateId) {
    if (!sequence?.states.length)
        return undefined;
    return sequence.states.find(state => state.id === stateId)
        ?? sequence.states.find(state => state.id === sequence.initialStateId)
        ?? sequence.states[0];
}
export function interactionStateLabel(state, index) {
    if (state.trigger === "initial")
        return "الحالة الأساسية";
    if (state.trigger === "auto")
        return state.delayMs ? `تلقائي بعد ${(state.delayMs / 1000).toFixed(1)}ث` : "تلقائي";
    if (state.trigger === "with-previous")
        return "مع السابق";
    if (state.trigger === "after-previous")
        return "بعد السابق";
    return `بعد الضغطة ${Math.max(1, index)}`;
}
export function materializeLegacyInteractionHtml(sequence, stateId, assets, patches = [], applyPatches = true) {
    const state = selectedInteractionState(sequence, stateId);
    if (!state)
        return prepareLegacyReferenceHtmlFromAssets(sequence.template, assets, patches, applyPatches);
    if (typeof DOMParser === "undefined")
        return prepareLegacyReferenceHtmlFromAssets(sequence.template, assets, statePatches(patches, state.id), applyPatches);
    const doc = new DOMParser().parseFromString(sequence.template.html, "text/html");
    applyLegacyInteractionSnapshot(doc, state);
    const reference = { ...sequence.template, html: "<!doctype html>" + doc.documentElement.outerHTML };
    return prepareLegacyReferenceHtmlFromAssets(reference, assets, statePatches(patches, state.id), applyPatches);
}
