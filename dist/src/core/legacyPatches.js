const PATCH_ATTR = "data-ecs-node-id";
const SKIP = new Set(["HTML", "HEAD", "BODY", "META", "LINK", "STYLE", "SCRIPT", "TITLE", "BASE"]);
function escAttr(value) { return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"'); }
function isPatchable(el) {
    if (SKIP.has(el.tagName))
        return false;
    if (el.hasAttribute("data-ecs-no-edit"))
        return false;
    if (el.matches("iframe"))
        return true;
    if (el.matches(".screen,.slide,.scene,.page,[data-scene],[data-slide]"))
        return true;
    if (el.matches('[class*="card"],[class*="item"],[class*="point"],[class*="feature"],[class*="step"],[class*="branch"],[class*="box"],[class*="icon-wrap"],[class*="badge-wrap"]'))
        return true;
    if (el.matches("img,video,audio,source,svg,path,button,input,textarea,select"))
        return true;
    const text = (el.textContent ?? "").trim();
    if (text && el.children.length === 0)
        return true;
    if (text && /^(H[1-6]|P|SPAN|DIV|LI|TD|TH|A|LABEL|STRONG|EM|B|I)$/i.test(el.tagName))
        return true;
    const style = el.getAttribute("style") ?? "";
    return /background|color|border|opacity|transform/i.test(style);
}
function annotateDoc(doc, prefix = "n", editMode = false) {
    let index = 0;
    for (const el of Array.from(doc.body?.querySelectorAll("*") ?? [])) {
        if (!isPatchable(el))
            continue;
        if (!el.hasAttribute(PATCH_ATTR))
            el.setAttribute(PATCH_ATTR, `${prefix}${++index}`);
        if (el instanceof HTMLIFrameElement && el.getAttribute("srcdoc")) {
            if (editMode)
                el.setAttribute("sandbox", "allow-same-origin");
            try {
                const nested = new DOMParser().parseFromString(el.getAttribute("srcdoc"), "text/html");
                annotateDoc(nested, `${el.getAttribute(PATCH_ATTR)}-`, editMode);
                el.setAttribute("srcdoc", "<!doctype html>" + nested.documentElement.outerHTML);
            }
            catch { }
        }
    }
    if (editMode && doc.head) {
        const style = doc.createElement("style");
        style.setAttribute("data-ecs-patch-edit", "1");
        style.textContent = `.screen.ecs-exact-target{pointer-events:auto!important}[data-ecs-node-id]{cursor:pointer!important}[data-ecs-node-id]:hover{outline:2px solid rgba(37,99,235,.72)!important;outline-offset:2px!important}`;
        doc.head.appendChild(style);
    }
}
function applyToDoc(doc, patches) {
    for (const patch of patches) {
        const el = doc.querySelector(`[${PATCH_ATTR}="${escAttr(patch.nodeId)}"]`);
        if (el) {
            switch (patch.kind) {
                case "text":
                    el.textContent = patch.value ?? "";
                    break;
                case "style":
                    if (patch.property)
                        el.style.setProperty(patch.property, patch.value ?? "");
                    break;
                case "attribute":
                    if (patch.property) {
                        if (patch.value == null || patch.value === "")
                            el.removeAttribute(patch.property);
                        else
                            el.setAttribute(patch.property, patch.value);
                    }
                    break;
                case "visibility":
                    el.style.display = patch.value === "hidden" ? "none" : "";
                    break;
            }
            continue;
        }
        // The target may live in a nested srcdoc. Recurse without failing the whole slide.
        for (const frame of Array.from(doc.querySelectorAll("iframe[srcdoc]"))) {
            try {
                const nested = new DOMParser().parseFromString(frame.getAttribute("srcdoc"), "text/html");
                if (nested.querySelector(`[${PATCH_ATTR}="${escAttr(patch.nodeId)}"]`)) {
                    applyToDoc(nested, [patch]);
                    frame.setAttribute("srcdoc", "<!doctype html>" + nested.documentElement.outerHTML);
                    break;
                }
            }
            catch { }
        }
    }
}
export function legacyPatchId(nodeId, kind, property = "", stateId = "") {
    return `legacy-${stateId || "all"}-${nodeId}-${kind}-${property || "value"}`.replace(/[^a-zA-Z0-9_.:-]+/g, "_");
}
export function prepareLegacyReferenceHtmlFromAssets(reference, assets, patches = [], applyPatches = true) {
    if (!reference)
        return "<p>لا يوجد مرجع أصلي محفوظ.</p>";
    const byPath = new Map(assets.filter(a => a.sourcePath && (a.runtimeUrl || a.dataUrl)).map(a => [a.sourcePath.replace(/\\/g, "/"), (a.runtimeUrl ?? a.dataUrl)]));
    const byId = new Map(assets.filter(a => a.runtimeUrl || a.dataUrl).map(a => [a.id, (a.runtimeUrl ?? a.dataUrl)]));
    const materializeTokens = (input) => input.replace(/ecs-asset:\/\/([^"'()\s<>]+)/g, (full, encoded) => {
        try {
            return byPath.get(decodeURIComponent(encoded).replace(/\\/g, "/")) ?? full;
        }
        catch {
            return full;
        }
    }).replace(/ecs-project-asset:\/\/([^"'()\s<>]+)/g, (full, encoded) => {
        try {
            return byId.get(decodeURIComponent(encoded)) ?? full;
        }
        catch {
            return full;
        }
    });
    if (typeof DOMParser === "undefined")
        return materializeTokens(reference.html);
    const doc = new DOMParser().parseFromString(reference.html, "text/html");
    annotateDoc(doc, "n", applyPatches);
    if (applyPatches && patches.length)
        applyToDoc(doc, patches);
    const html = "<!doctype html>" + doc.documentElement.outerHTML;
    return materializeTokens(html);
}
export function prepareLegacyReferenceHtml(reference, project, patches = [], applyPatches = true) {
    return prepareLegacyReferenceHtmlFromAssets(reference, project.assets, patches, applyPatches);
}
export function describeLegacyNode(el) {
    const style = el.ownerDocument.defaultView?.getComputedStyle(el) ?? getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
        nodeId: el.getAttribute(PATCH_ATTR) ?? "",
        tag: el.tagName.toLowerCase(),
        className: typeof el.className === "string" ? el.className : el.getAttribute("class") ?? "",
        childElementCount: el.children.length,
        text: (el.textContent ?? "").trim(),
        src: el.getAttribute("src") ?? "",
        color: style.color,
        backgroundColor: style.backgroundColor,
        borderColor: style.borderColor,
        borderWidth: style.borderWidth,
        borderRadius: style.borderRadius,
        boxShadow: style.boxShadow,
        zIndex: style.zIndex,
        position: style.position,
        fill: style.fill,
        stroke: style.stroke,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        textDecoration: style.textDecorationLine,
        textAlign: style.textAlign,
        objectFit: style.objectFit,
        objectPosition: style.objectPosition,
        opacity: style.opacity,
        translate: style.translate === "none" ? "0px 0px" : style.translate,
        rotate: style.rotate === "none" ? "0deg" : style.rotate,
        width: rect.width,
        height: rect.height,
        visible: style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0",
    };
}
