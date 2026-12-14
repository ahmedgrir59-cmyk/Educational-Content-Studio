import { normalizedEnvelopeGain } from "../core/mediaTimeline.js";
import { prepareLegacyReferenceHtmlFromAssets } from "../core/legacyPatches.js";
import { interactionStateLabel, materializeLegacyInteractionHtml } from "../core/legacyInteractions.js";
function esc(value) {
    return value.replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
}
function richText(value) { return esc(value).replace(/\n/g, "<br>"); }
function listMarker(style, index) { return style === "number" ? `${index + 1}` : style === "check" ? "✓" : "•"; }
function notePalette(variant) { return { info: ["#EAF3FF", "#1D4ED8", "ℹ"], success: ["#ECFDF3", "#15803D", "✓"], warning: ["#FFF8E8", "#B76E00", "!"], accent: ["#F5EEFF", "#6D28D9", "✦"] }[variant]; }
function assetUrl(assets, assetId) {
    const asset = assets.find(a => a.id === assetId);
    return asset?.runtimeUrl || asset?.dataUrl || "";
}
function elementHtml(element, assets, revealVisible, showAnswers) {
    const rect = element.rect;
    const common = `left:${rect.x / 16}%;top:${rect.y / 9}%;width:${rect.width / 16}%;height:${rect.height / 9}%;opacity:${revealVisible ? element.opacity : 0};z-index:${element.zIndex};transform:rotate(${rect.rotation}deg);display:${element.visible ? "block" : "none"};pointer-events:none;`;
    let content = "";
    if (element.type === "text")
        content = `<div class="text-content" data-auto-fit="${element.autoFit ? "true" : "false"}" style="font-family:${esc(element.style.fontFamily)};font-size:${element.style.fontSize / 16}cqw;font-weight:${element.style.fontWeight};color:${element.style.color};text-align:${element.style.align};line-height:${element.style.lineHeight};letter-spacing:${element.style.letterSpacing}px;direction:${element.style.direction};">${richText(element.text)}</div>`;
    else if (element.type === "image")
        content = `<img src="${assetUrl(assets, element.assetId)}" alt="" style="object-fit:${element.fit};border-radius:${element.borderRadius / 16}cqw"/>`;
    else if (element.type === "video")
        content = `<video src="${assetUrl(assets, element.assetId)}" style="object-fit:${element.fit};border-radius:${element.borderRadius / 16}cqw" ${element.muted ? "muted" : ""} ${element.loop ? "loop" : ""} ${element.controls ? "controls" : ""} playsinline data-start="${element.startAt}" data-end="${element.endAt ?? ""}" data-volume="${element.volume}" data-timeline-start="${element.timelineStartMs ?? 0}" data-autoplay="${element.autoplay}" data-fade-in="${element.fadeInMs}" data-fade-out="${element.fadeOutMs}" data-playback-rate="${element.playbackRate}"></video>`;
    else if (element.type === "audio")
        content = `<div class="audio-preview-card teacher-audio-card"><span>♫</span><audio src="${assetUrl(assets, element.assetId)}" ${element.loop ? "loop" : ""} ${element.controls ? "controls" : ""} data-start="${element.startAt}" data-end="${element.endAt ?? ""}" data-volume="${element.volume}" data-timeline-start="${element.timelineStartMs ?? 0}" data-autoplay="${element.autoplay}" data-fade-in="${element.fadeInMs}" data-fade-out="${element.fadeOutMs}" data-duck="${element.duckUnderVoiceOver}" data-role="${element.trackRole}"></audio></div>`;
    else if (element.type === "bulletList")
        content = `<div class="rich-list" style="font-family:${esc(element.style.fontFamily)};font-size:${element.style.fontSize / 16}cqw;color:${element.style.color};line-height:${element.style.lineHeight};gap:${element.gap / 16}cqw">${element.items.map((item, i) => `<div><b>${listMarker(element.bulletStyle, i)}</b><span>${richText(item)}</span></div>`).join("")}</div>`;
    else if (element.type === "card")
        content = `<div class="rich-card" style="background:${element.background};border-color:${element.borderColor};border-radius:${element.borderRadius / 16}cqw;border-right-color:${element.accentColor}"><h3 style="color:${element.titleColor}">${richText(element.title)}</h3><p style="color:${element.bodyColor}">${richText(element.body)}</p></div>`;
    else if (element.type === "shape") {
        const radius = element.shape === "circle" ? "999px" : `${element.borderRadius / 16}cqw`;
        const line = element.shape === "line" ? `height:${Math.max(3, element.borderWidth) / 9}%;top:50%;background:${element.borderColor};border:0;` : "";
        content = `<div class="rich-shape ${element.shape}" style="background:${element.fill};border:${element.borderWidth / 16}cqw solid ${element.borderColor};border-radius:${radius};${line}"></div>`;
    }
    else if (element.type === "question") {
        const answer = showAnswers || element.showAnswer;
        content = `<div class="rich-question" style="--rich-accent:${element.accentColor}"><div class="rq-stem">${richText(element.question)}</div><div class="rq-choices">${element.choices.map((choice, i) => `<div class="${answer && i === element.correctIndex ? "correct" : ""}"><b>${String.fromCharCode(65 + i)}</b><span>${richText(choice)}</span></div>`).join("")}</div>${answer && element.explanation ? `<div class="rq-explanation"><b>التفسير</b><span>${richText(element.explanation)}</span></div>` : ""}</div>`;
    }
    else if (element.type === "note") {
        const [bg, accent, icon] = notePalette(element.variant);
        content = `<div class="rich-note" style="background:${bg};border-color:${accent};color:${accent}"><b>${icon}</b><span>${richText(element.text)}</span></div>`;
    }
    else if (element.type === "comparison") {
        const col = (title, items, side) => `<div class="compare-col ${side}"><h3>${richText(title)}</h3>${items.map(item => `<div><b>•</b><span>${richText(item)}</span></div>`).join("")}</div>`;
        content = `<div class="rich-comparison" style="--rich-accent:${element.accentColor}">${col(element.rightTitle, element.rightItems, "right")}${col(element.leftTitle, element.leftItems, "left")}</div>`;
    }
    else if (element.type === "reading")
        content = `<div class="rich-reading" style="--rich-accent:${element.accentColor}"><h3>${richText(element.title)}</h3><p>${richText(element.passage)}</p></div>`;
    return `<div class="element element-${element.type} teacher-runtime-element ${revealVisible ? "is-revealed" : "is-hidden"}" data-runtime-element="${element.id}" style="${common}">${content}</div>`;
}
function backgroundHtml(slide, assets) {
    const bg = slide.background;
    if (bg.type === "image")
        return `<img class="teacher-runtime-bg" src="${assetUrl(assets, bg.assetId)}" alt=""/>`;
    if (bg.type === "video")
        return `<video class="teacher-runtime-bg" src="${assetUrl(assets, bg.assetId)}" autoplay muted loop playsinline></video>`;
    return "";
}
function backgroundStyle(slide) { return slide.background.type === "color" || slide.background.type === "gradient" ? slide.background.value : "#111827"; }
function revealOrders(slide) {
    return [...new Set(slide.elements.filter(e => e.visible && e.animation?.enabled && (e.animation.revealOrder ?? 0) > 0).map(e => e.animation.revealOrder))].sort((a, b) => a - b);
}
function legacyInteractionStates(slide) { return slide.legacy?.interaction?.states ?? []; }
function legacyStepCount(slide) { return Math.max(0, legacyInteractionStates(slide).length - 1); }
function runtimeStepCount(slide) { return slide.legacy?.interaction ? legacyStepCount(slide) : revealOrders(slide).length; }
function visibleForReveal(element, orders, revealedCount) {
    if (!element.animation?.enabled || !(element.animation.revealOrder > 0))
        return true;
    const index = orders.indexOf(element.animation.revealOrder);
    return index >= 0 && index < revealedCount;
}
function stopMedia(scope, timers) {
    for (const id of timers)
        window.clearTimeout(id);
    timers.length = 0;
    scope.querySelectorAll("audio,video").forEach(media => { try {
        media.pause();
    }
    catch { } });
}
function fitRuntimeText(scope) {
    scope.querySelectorAll('.teacher-runtime-element.element-text .text-content[data-auto-fit="true"]').forEach(text => {
        const host = text.parentElement;
        if (!host)
            return;
        const computed = window.getComputedStyle(text);
        const original = Math.max(8, Number.parseFloat(computed.fontSize) || 16);
        let size = original;
        text.style.fontSize = `${size}px`;
        let guard = 0;
        while ((text.scrollHeight > host.clientHeight + 1 || text.scrollWidth > host.clientWidth + 1) && size > 9 && guard < 80) {
            size -= .5;
            text.style.fontSize = `${size}px`;
            guard++;
        }
    });
}
function prepareMedia(scope, timers) {
    const voice = scope.querySelector(".teacher-runtime-voiceover");
    const voiceIsActive = () => !!voice && !voice.paused && !voice.ended;
    scope.querySelectorAll("video[data-start],audio[data-start]").forEach(media => {
        const start = Number(media.dataset.start || 0), end = media.dataset.end ? Number(media.dataset.end) : undefined;
        const baseVolume = Math.max(0, Math.min(1, Number(media.dataset.volume || 1)));
        const timelineStart = Math.max(0, Number(media.dataset.timelineStart || 0));
        const autoplay = media.dataset.autoplay === "true";
        const fadeInMs = Math.max(0, Number(media.dataset.fadeIn || 0)), fadeOutMs = Math.max(0, Number(media.dataset.fadeOut || 0));
        const duck = media.dataset.duck === "true";
        const playbackRate = Math.max(.25, Math.min(4, Number(media.dataset.playbackRate || 1)));
        media.playbackRate = playbackRate;
        const envelope = { startAt: start, endAt: end, timelineStartMs: timelineStart, fadeInMs, fadeOutMs };
        const applyMix = () => { const gain = normalizedEnvelopeGain(media.currentTime, envelope); const duckGain = duck && voiceIsActive() ? .35 : 1; media.volume = Math.max(0, Math.min(1, baseVolume * gain * duckGain)); if (media instanceof HTMLVideoElement)
            media.style.opacity = String(Math.max(.08, gain)); };
        const seek = () => { if (start > 0 && Number.isFinite(media.duration))
            media.currentTime = Math.min(start, Math.max(0, media.duration - .05)); applyMix(); };
        if (media.readyState >= 1)
            seek();
        else
            media.addEventListener("loadedmetadata", seek, { once: true });
        if (autoplay)
            timers.push(window.setTimeout(() => { seek(); void media.play().catch(() => { }); }, timelineStart));
        media.addEventListener("timeupdate", () => { applyMix(); if (end != null && Number.isFinite(end) && media.currentTime >= end) {
            if (media.loop) {
                media.currentTime = start;
                void media.play().catch(() => { });
            }
            else {
                media.pause();
                media.currentTime = start;
                applyMix();
            }
        } });
        voice?.addEventListener("play", applyMix);
        voice?.addEventListener("pause", applyMix);
        voice?.addEventListener("ended", applyMix);
    });
}
export function mountTeacherRuntime(host, show, options = {}) {
    if (!show.slides.length)
        throw new Error("العرض لا يحتوي شرائح");
    let index = Math.max(0, show.slides.findIndex(s => s.id === options.startSlideId));
    let revealedCount = 0, notesOpen = false, answers = false, controlsVisible = true;
    const timers = [];
    const current = () => show.slides[index];
    const sectionName = () => show.sections.find(section => section.slideIds.includes(current().id))?.name ?? "";
    function render(armAutomaticLegacy = true) {
        stopMedia(host, timers);
        const slide = current(), orders = revealOrders(slide), legacyStates = legacyInteractionStates(slide), stepCount = runtimeStepCount(slide);
        const progress = ((index + 1) / show.slides.length) * 100;
        const voiceHtml = slide.voiceOver ? `<audio class="teacher-runtime-voiceover" src="${assetUrl(show.assets, slide.voiceOver.assetId)}" ${slide.voiceOver.loop ? "loop" : ""} data-start="${slide.voiceOver.startAt}" data-end="${slide.voiceOver.endAt ?? ""}" data-volume="${slide.voiceOver.volume}" data-timeline-start="${slide.voiceOver.timelineStartMs ?? 0}" data-autoplay="${slide.voiceOver.autoplay}" data-fade-in="${slide.voiceOver.fadeInMs}" data-fade-out="${slide.voiceOver.fadeOutMs}" data-role="voiceover"></audio>` : "";
        const nativeContent = (slide.legacy ? `<iframe class="teacher-runtime-legacy" id="teacher-runtime-legacy" sandbox="allow-same-origin" title="${esc(slide.name)}"></iframe>` : `${backgroundHtml(slide, show.assets)}${slide.masterElements.map(e => elementHtml(e, show.assets, true, answers)).join("")}${slide.elements.map(e => elementHtml(e, show.assets, visibleForReveal(e, orders, revealedCount), answers)).join("")}`) + voiceHtml;
        host.innerHTML = `<section class="teacher-runtime ${controlsVisible ? "controls-visible" : "controls-hidden"}" dir="rtl">
      <div class="teacher-runtime-top"><div><span>${esc(sectionName())}</span><b>${esc(slide.name)}</b></div><div class="teacher-runtime-top-actions"><button data-teacher-action="answers" class="${answers ? "active" : ""}">الإجابة</button><button data-teacher-action="notes" class="${notesOpen ? "active" : ""}">ملاحظاتي</button><button data-teacher-action="fullscreen">ملء الشاشة</button><button data-teacher-action="exit">إنهاء العرض</button></div></div>
      <div class="teacher-runtime-progress"><i style="width:${progress}%"></i></div>
      <div class="teacher-runtime-stage-wrap"><div class="teacher-runtime-stage transition-${slide.transition.type}" style="background:${backgroundStyle(slide)};--transition-duration:${slide.transition.durationMs}ms">${nativeContent}</div>${notesOpen ? `<aside class="teacher-runtime-notes"><strong>ملاحظات المدرس</strong><p>${slide.notes ? richText(slide.notes) : "لا توجد ملاحظات لهذه الشريحة."}</p></aside>` : ""}</div>
      <div class="teacher-runtime-bottom"><button data-teacher-action="prev">السابق</button><div><b>${index + 1} / ${show.slides.length}</b><span>${legacyStates.length ? interactionStateLabel(legacyStates[Math.min(revealedCount, legacyStates.length - 1)], Math.min(revealedCount, legacyStates.length - 1)) : orders.length ? `تم إظهار ${Math.min(revealedCount, orders.length)} من ${orders.length}` : "اضغط التالي للانتقال"}</span></div><button data-teacher-action="next" class="primary">${revealedCount < stepCount ? (legacyStates[revealedCount + 1]?.trigger === "auto" ? "إظهار الآن" : legacyStates[revealedCount + 1]?.trigger === "with-previous" || legacyStates[revealedCount + 1]?.trigger === "after-previous" ? "متابعة الآن" : "إظهار التالي") : "الشريحة التالية"}</button></div>
      <div class="teacher-runtime-help">Space / → التالي · ← السابق · N ملاحظات · A الإجابة · F ملء الشاشة · Esc إنهاء</div>
    </section>`;
        if (slide.legacy) {
            const frame = host.querySelector("#teacher-runtime-legacy");
            if (frame) {
                const state = slide.legacy.interaction?.states[Math.min(revealedCount, Math.max(0, (slide.legacy.interaction?.states.length ?? 1) - 1))];
                frame.srcdoc = slide.legacy.interaction
                    ? materializeLegacyInteractionHtml(slide.legacy.interaction, state?.id, show.assets, slide.legacy.patches, true)
                    : prepareLegacyReferenceHtmlFromAssets(slide.legacy.reference, show.assets, slide.legacy.patches, true);
            }
        }
        window.setTimeout(() => { fitRuntimeText(host); prepareMedia(host, timers); }, 0);
        bind();
        if (armAutomaticLegacy && legacyStates.length) {
            const slideId = slide.id, nextState = legacyStates[revealedCount + 1];
            if (nextState && nextState.trigger !== "click") {
                const delay = nextState.trigger === "auto" ? Math.max(0, nextState.delayMs ?? 0) : nextState.trigger === "after-previous" ? 350 : 0;
                timers.push(window.setTimeout(() => {
                    if (current().id !== slideId)
                        return;
                    if (revealedCount >= legacyStates.length - 1)
                        return;
                    revealedCount++;
                    render(true);
                }, delay));
            }
        }
    }
    function next() { const count = runtimeStepCount(current()); if (revealedCount < count) {
        revealedCount++;
        render(true);
        return;
    } if (index < show.slides.length - 1) {
        index++;
        revealedCount = 0;
        answers = false;
        render(true);
    } }
    function previous() { if (revealedCount > 0) {
        revealedCount--;
        render(false);
        return;
    } if (index > 0) {
        index--;
        revealedCount = runtimeStepCount(current());
        answers = false;
        render(false);
    } }
    function goTo(nextIndex) { index = Math.max(0, Math.min(show.slides.length - 1, nextIndex)); revealedCount = 0; answers = false; render(); }
    function showAnswers(value = !answers) { answers = value; render(); }
    function exit() { destroy(); options.onExit?.(); }
    function toggleFullscreen() { if (document.fullscreenElement)
        void document.exitFullscreen();
    else
        void host.requestFullscreen?.(); }
    function onKey(event) { if (event.key === "Escape") {
        event.preventDefault();
        exit();
        return;
    } if (event.key === " " || event.key === "ArrowRight" || event.key === "Enter" || event.key === "PageDown") {
        event.preventDefault();
        next();
        return;
    } if (event.key === "ArrowLeft" || event.key === "Backspace" || event.key === "PageUp") {
        event.preventDefault();
        previous();
        return;
    } if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        notesOpen = !notesOpen;
        render();
        return;
    } if (event.key.toLowerCase() === "a") {
        event.preventDefault();
        showAnswers();
        return;
    } if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        toggleFullscreen();
        return;
    } if (event.key.toLowerCase() === "h") {
        controlsVisible = !controlsVisible;
        render();
    } }
    function bind() { host.querySelectorAll("[data-teacher-action]").forEach(button => button.addEventListener("click", event => { event.stopPropagation(); const action = button.dataset.teacherAction; if (action === "next")
        next();
    else if (action === "prev")
        previous();
    else if (action === "notes") {
        notesOpen = !notesOpen;
        render();
    }
    else if (action === "answers")
        showAnswers();
    else if (action === "fullscreen")
        toggleFullscreen();
    else if (action === "exit")
        exit(); })); host.querySelector(".teacher-runtime-stage")?.addEventListener("click", () => next()); }
    function destroy() { stopMedia(host, timers); window.removeEventListener("keydown", onKey, true); if (document.fullscreenElement === host)
        void document.exitFullscreen(); host.innerHTML = ""; host.classList.add("hidden"); }
    host.classList.remove("hidden");
    window.addEventListener("keydown", onKey, true);
    render();
    return { destroy, next, previous, goTo, showAnswers };
}
