function clone(value) { return structuredClone(value); }
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function findSlide(project, slideId) {
    const slide = project.slides.find((item) => item.id === slideId);
    if (!slide)
        throw new Error(`Slide not found: ${slideId}`);
    return slide;
}
function findElement(project, slideId, elementId) {
    const element = findSlide(project, slideId).elements.find((item) => item.id === elementId);
    if (!element)
        throw new Error(`Element not found: ${elementId}`);
    return element;
}
function typed(project, slideId, elementId, type) {
    const element = findElement(project, slideId, elementId);
    if (element.type !== type)
        throw new Error(`Element is not ${type}: ${elementId}`);
    return element;
}
const findText = (p, s, e) => typed(p, s, e, "text");
const findImage = (p, s, e) => typed(p, s, e, "image");
const findVideo = (p, s, e) => typed(p, s, e, "video");
const findAudio = (p, s, e) => typed(p, s, e, "audio");
const findList = (p, s, e) => typed(p, s, e, "bulletList");
const findCard = (p, s, e) => typed(p, s, e, "card");
const findShape = (p, s, e) => typed(p, s, e, "shape");
const findQuestion = (p, s, e) => typed(p, s, e, "question");
const findNote = (p, s, e) => typed(p, s, e, "note");
const findComparison = (p, s, e) => typed(p, s, e, "comparison");
const findReading = (p, s, e) => typed(p, s, e, "reading");
function applyAtomicCommandInPlace(project, command) {
    switch (command.type) {
        case "project.rename":
            project.title = command.title;
            break;
        case "project.addImportedFrom":
            project.metadata.importedFrom = Array.from(new Set([...(project.metadata.importedFrom ?? []), ...command.sources]));
            break;
        case "project.addSection": {
            const index = project.sections.findIndex(section => section.id === command.section.id);
            if (index >= 0)
                project.sections[index] = command.section;
            else
                project.sections.push(command.section);
            break;
        }
        case "project.setTheme": {
            project.theme = clone(command.theme);
            if (command.restyle) {
                for (const slide of project.slides) {
                    if (slide.background.type === "color")
                        slide.background = { type: "color", value: project.theme.colors.background };
                    for (const e of slide.elements) {
                        if (e.type === "text") {
                            const heading = e.style.fontSize >= 44 || /عنوان|title|heading/i.test(e.name);
                            e.style.fontFamily = heading ? project.theme.typography.headingFont : project.theme.typography.bodyFont;
                            e.style.color = project.theme.colors.text;
                            e.style.direction = project.theme.typography.direction;
                        }
                        else if (e.type === "bulletList") {
                            e.style.fontFamily = project.theme.typography.bodyFont;
                            e.style.color = project.theme.colors.text;
                            e.style.direction = project.theme.typography.direction;
                        }
                        else if (e.type === "card") {
                            e.background = project.theme.colors.card;
                            e.accentColor = project.theme.colors.primary;
                            e.titleColor = project.theme.colors.text;
                            e.bodyColor = project.theme.colors.text;
                        }
                        else if (e.type === "question" || e.type === "comparison" || e.type === "reading")
                            e.accentColor = project.theme.colors.primary;
                    }
                }
                for (const master of project.masters) {
                    if (master.background?.type === "color")
                        master.background = { type: "color", value: project.theme.colors.background };
                    for (const e of master.elements) {
                        if (e.type === "text") {
                            const heading = e.style.fontSize >= 44 || /عنوان|title|heading/i.test(e.name);
                            e.style.fontFamily = heading ? project.theme.typography.headingFont : project.theme.typography.bodyFont;
                            e.style.color = project.theme.colors.text;
                            e.style.direction = project.theme.typography.direction;
                        }
                        else if (e.type === "bulletList") {
                            e.style.fontFamily = project.theme.typography.bodyFont;
                            e.style.color = project.theme.colors.text;
                            e.style.direction = project.theme.typography.direction;
                        }
                        else if (e.type === "card") {
                            e.background = project.theme.colors.card;
                            e.accentColor = project.theme.colors.primary;
                            e.titleColor = project.theme.colors.text;
                            e.bodyColor = project.theme.colors.text;
                        }
                        else if (e.type === "question" || e.type === "comparison" || e.type === "reading")
                            e.accentColor = project.theme.colors.primary;
                    }
                }
            }
            break;
        }
        case "master.add": {
            const index = project.masters.findIndex(master => master.id === command.master.id);
            if (index >= 0)
                project.masters[index] = clone(command.master);
            else
                project.masters.push(clone(command.master));
            break;
        }
        case "master.remove": {
            project.masters = project.masters.filter(master => master.id !== command.masterId);
            if (project.defaultMasterId === command.masterId)
                delete project.defaultMasterId;
            for (const slide of project.slides)
                if (slide.masterId === command.masterId)
                    delete slide.masterId;
            for (const section of project.sections)
                if (section.masterId === command.masterId)
                    delete section.masterId;
            break;
        }
        case "master.setDefault": {
            if (command.masterId)
                project.defaultMasterId = command.masterId;
            else
                delete project.defaultMasterId;
            break;
        }
        case "slide.setMaster": {
            const slide = findSlide(project, command.slideId);
            if (command.masterId)
                slide.masterId = command.masterId;
            else
                delete slide.masterId;
            if (command.inheritBackground == null) { }
            else
                slide.inheritMasterBackground = command.inheritBackground;
            break;
        }
        case "section.setMaster": {
            const section = project.sections.find(item => item.id === command.sectionId);
            if (!section)
                throw new Error(`Section not found: ${command.sectionId}`);
            if (command.masterId)
                section.masterId = command.masterId;
            else
                delete section.masterId;
            break;
        }
        case "component.add": {
            const index = project.components.findIndex(component => component.id === command.component.id);
            if (index >= 0)
                project.components[index] = clone(command.component);
            else
                project.components.push(clone(command.component));
            break;
        }
        case "component.remove":
            project.components = project.components.filter(component => component.id !== command.componentId);
            break;
        case "component.rename": {
            const component = project.components.find(item => item.id === command.componentId);
            if (!component)
                throw new Error(`Component not found: ${command.componentId}`);
            component.name = command.name;
            component.updatedAt = new Date().toISOString();
            break;
        }
        case "asset.add": {
            const i = project.assets.findIndex(a => a.id === command.asset.id);
            if (i >= 0)
                project.assets[i] = command.asset;
            else
                project.assets.push(command.asset);
            break;
        }
        case "asset.remove":
            project.assets = project.assets.filter(a => a.id !== command.assetId);
            break;
        case "slide.add":
            project.slides.splice(clamp(command.index ?? project.slides.length, 0, project.slides.length), 0, command.slide);
            break;
        case "slide.delete":
            project.slides = project.slides.filter(s => s.id !== command.slideId);
            project.sections = project.sections.map(section => ({ ...section, slideIds: section.slideIds.filter(id => id !== command.slideId) }));
            break;
        case "slide.replace": {
            const index = project.slides.findIndex(s => s.id === command.slideId);
            if (index < 0)
                throw new Error(`Slide not found: ${command.slideId}`);
            project.slides[index] = clone(command.slide);
            break;
        }
        case "slide.duplicate": {
            const sourceSlide = findSlide(project, command.slideId);
            const duplicate = clone(sourceSlide);
            duplicate.id = command.newSlideId;
            duplicate.name = `${sourceSlide.name} Copy`;
            duplicate.source = sourceSlide.source?.preserveOriginalLayout ? clone(sourceSlide.source) : { kind: "native" };
            duplicate.elements = duplicate.elements.map(e => ({ ...e, id: `${command.newSlideId}-${e.id}` }));
            const sourceIndex = project.slides.findIndex(s => s.id === command.slideId);
            project.slides.splice(clamp(command.index ?? sourceIndex + 1, 0, project.slides.length), 0, duplicate);
            break;
        }
        case "slide.move": {
            const from = project.slides.findIndex(s => s.id === command.slideId);
            if (from < 0)
                throw new Error(`Slide not found: ${command.slideId}`);
            const [slide] = project.slides.splice(from, 1);
            project.slides.splice(clamp(command.toIndex, 0, project.slides.length), 0, slide);
            break;
        }
        case "slide.rename":
            findSlide(project, command.slideId).name = command.name;
            break;
        case "slide.setBackground":
            findSlide(project, command.slideId).background = command.background;
            break;
        case "slide.setDurationMs":
            findSlide(project, command.slideId).durationMs = Math.max(1000, command.durationMs);
            break;
        case "slide.setTransition":
            findSlide(project, command.slideId).transition = { ...command.transition, durationMs: Math.max(0, command.transition.durationMs) };
            break;
        case "slide.setVoiceOver":
            findSlide(project, command.slideId).voiceOver = command.voiceOver;
            break;
        case "slide.clearVoiceOver":
            delete findSlide(project, command.slideId).voiceOver;
            break;
        case "legacy.patchUpsert": {
            const slide = findSlide(project, command.slideId);
            slide.source ??= { kind: "legacy-html" };
            slide.source.legacyPatches ??= [];
            const i = slide.source.legacyPatches.findIndex(p => p.id === command.patch.id);
            if (i >= 0)
                slide.source.legacyPatches[i] = clone(command.patch);
            else
                slide.source.legacyPatches.push(clone(command.patch));
            break;
        }
        case "legacy.patchRemove": {
            const slide = findSlide(project, command.slideId);
            if (slide.source?.legacyPatches)
                slide.source.legacyPatches = slide.source.legacyPatches.filter(p => p.id !== command.patchId);
            break;
        }
        case "legacy.patchRemoveNode": {
            const slide = findSlide(project, command.slideId);
            if (slide.source?.legacyPatches)
                slide.source.legacyPatches = slide.source.legacyPatches.filter(p => p.nodeId !== command.nodeId);
            break;
        }
        case "legacy.patchClear": {
            const slide = findSlide(project, command.slideId);
            if (slide.source)
                slide.source.legacyPatches = [];
            break;
        }
        case "legacy.interactionStateUpdate": {
            const slide = findSlide(project, command.slideId);
            const sequence = slide.source?.legacyInteraction;
            if (!sequence)
                throw new Error(`Legacy interaction sequence not found: ${command.slideId}`);
            const state = sequence.states.find(item => item.id === command.stateId);
            if (!state)
                throw new Error(`Legacy interaction state not found: ${command.stateId}`);
            if (state.id === sequence.initialStateId || state.order === 0) {
                state.trigger = "initial";
                delete state.delayMs;
            }
            else {
                state.trigger = command.trigger === "initial" ? "click" : command.trigger;
                if (state.trigger === "auto")
                    state.delayMs = Math.max(0, Math.round(command.delayMs ?? 0));
                else
                    delete state.delayMs;
            }
            if (command.atMs === null)
                delete state.atMs;
            else if (command.atMs !== undefined)
                state.atMs = Math.max(0, Math.round(command.atMs));
            break;
        }
        case "legacy.interactionReplace": {
            const slide = findSlide(project, command.slideId);
            slide.source ??= { kind: "legacy-html" };
            slide.source.legacyInteraction = clone(command.interaction);
            break;
        }
        case "element.add":
            findSlide(project, command.slideId).elements.push(command.element);
            break;
        case "element.delete": {
            const slide = findSlide(project, command.slideId);
            slide.elements = slide.elements.filter(e => e.id !== command.elementId);
            break;
        }
        case "element.duplicate": {
            const slide = findSlide(project, command.slideId);
            const element = clone(findElement(project, command.slideId, command.elementId));
            element.id = command.newElementId;
            element.name = `${element.name} Copy`;
            element.rect.x += 20;
            element.rect.y += 20;
            element.zIndex += 1;
            slide.elements.push(element);
            break;
        }
        case "element.move": {
            const e = findElement(project, command.slideId, command.elementId);
            e.rect.x = command.x;
            e.rect.y = command.y;
            break;
        }
        case "element.resize": {
            const e = findElement(project, command.slideId, command.elementId);
            e.rect.width = Math.max(20, command.width);
            e.rect.height = Math.max(20, command.height);
            break;
        }
        case "element.rotate":
            findElement(project, command.slideId, command.elementId).rect.rotation = command.rotation;
            break;
        case "element.setZIndex":
            findElement(project, command.slideId, command.elementId).zIndex = command.zIndex;
            break;
        case "element.setVisible":
            findElement(project, command.slideId, command.elementId).visible = command.visible;
            break;
        case "element.setLocked":
            findElement(project, command.slideId, command.elementId).locked = command.locked;
            break;
        case "element.setOpacity":
            findElement(project, command.slideId, command.elementId).opacity = clamp(command.opacity, 0, 1);
            break;
        case "element.setGroupId": {
            const e = findElement(project, command.slideId, command.elementId);
            if (command.groupId)
                e.groupId = command.groupId;
            else
                delete e.groupId;
            break;
        }
        case "element.setAnimation": {
            const e = findElement(project, command.slideId, command.elementId);
            e.animation = { enabled: command.enabled, entrance: command.entrance, delayMs: Math.max(0, command.delayMs), durationMs: Math.max(80, command.durationMs), revealOrder: Math.max(0, Math.floor(command.revealOrder)) };
            break;
        }
        case "text.setContent":
            findText(project, command.slideId, command.elementId).text = command.text;
            break;
        case "text.setFontSize":
            findText(project, command.slideId, command.elementId).style.fontSize = Math.max(6, command.fontSize);
            break;
        case "text.setFontFamily":
            findText(project, command.slideId, command.elementId).style.fontFamily = command.fontFamily;
            break;
        case "text.setFontWeight":
            findText(project, command.slideId, command.elementId).style.fontWeight = command.fontWeight;
            break;
        case "text.setColor":
            findText(project, command.slideId, command.elementId).style.color = command.color;
            break;
        case "text.setAlign":
            findText(project, command.slideId, command.elementId).style.align = command.align;
            break;
        case "text.setLineHeight":
            findText(project, command.slideId, command.elementId).style.lineHeight = command.lineHeight;
            break;
        case "text.setAutoFit":
            findText(project, command.slideId, command.elementId).autoFit = command.autoFit;
            break;
        case "image.setFit":
            findImage(project, command.slideId, command.elementId).fit = command.fit;
            break;
        case "image.setBorderRadius":
            findImage(project, command.slideId, command.elementId).borderRadius = Math.max(0, command.borderRadius);
            break;
        case "video.setFit":
            findVideo(project, command.slideId, command.elementId).fit = command.fit;
            break;
        case "video.setAutoplay":
            findVideo(project, command.slideId, command.elementId).autoplay = command.autoplay;
            break;
        case "video.setTimelineStartMs":
            findVideo(project, command.slideId, command.elementId).timelineStartMs = Math.max(0, command.timelineStartMs);
            break;
        case "video.setMuted":
            findVideo(project, command.slideId, command.elementId).muted = command.muted;
            break;
        case "video.setLoop":
            findVideo(project, command.slideId, command.elementId).loop = command.loop;
            break;
        case "video.setControls":
            findVideo(project, command.slideId, command.elementId).controls = command.controls;
            break;
        case "video.setStartAt":
            findVideo(project, command.slideId, command.elementId).startAt = Math.max(0, command.startAt);
            break;
        case "video.setEndAt":
            findVideo(project, command.slideId, command.elementId).endAt = command.endAt == null ? undefined : Math.max(0, command.endAt);
            break;
        case "video.setVolume":
            findVideo(project, command.slideId, command.elementId).volume = clamp(command.volume, 0, 1);
            break;
        case "video.setFade": {
            const e = findVideo(project, command.slideId, command.elementId);
            e.fadeInMs = Math.max(0, command.fadeInMs);
            e.fadeOutMs = Math.max(0, command.fadeOutMs);
            break;
        }
        case "video.setPlaybackRate":
            findVideo(project, command.slideId, command.elementId).playbackRate = clamp(command.playbackRate, 0.25, 4);
            break;
        case "video.setBorderRadius":
            findVideo(project, command.slideId, command.elementId).borderRadius = Math.max(0, command.borderRadius);
            break;
        case "audio.setAutoplay":
            findAudio(project, command.slideId, command.elementId).autoplay = command.autoplay;
            break;
        case "audio.setTimelineStartMs":
            findAudio(project, command.slideId, command.elementId).timelineStartMs = Math.max(0, command.timelineStartMs);
            break;
        case "audio.setLoop":
            findAudio(project, command.slideId, command.elementId).loop = command.loop;
            break;
        case "audio.setControls":
            findAudio(project, command.slideId, command.elementId).controls = command.controls;
            break;
        case "audio.setStartAt":
            findAudio(project, command.slideId, command.elementId).startAt = Math.max(0, command.startAt);
            break;
        case "audio.setEndAt":
            findAudio(project, command.slideId, command.elementId).endAt = command.endAt == null ? undefined : Math.max(0, command.endAt);
            break;
        case "audio.setVolume":
            findAudio(project, command.slideId, command.elementId).volume = clamp(command.volume, 0, 1);
            break;
        case "audio.setFade": {
            const e = findAudio(project, command.slideId, command.elementId);
            e.fadeInMs = Math.max(0, command.fadeInMs);
            e.fadeOutMs = Math.max(0, command.fadeOutMs);
            break;
        }
        case "audio.setTrackRole":
            findAudio(project, command.slideId, command.elementId).trackRole = command.trackRole;
            break;
        case "audio.setDuckUnderVoiceOver":
            findAudio(project, command.slideId, command.elementId).duckUnderVoiceOver = command.duckUnderVoiceOver;
            break;
        case "list.addItem":
            findList(project, command.slideId, command.elementId).items.push(command.text ?? "نقطة جديدة");
            break;
        case "list.updateItem": {
            const e = findList(project, command.slideId, command.elementId);
            if (e.items[command.index] != null)
                e.items[command.index] = command.text;
            break;
        }
        case "list.deleteItem": {
            const e = findList(project, command.slideId, command.elementId);
            if (e.items.length > 1)
                e.items.splice(command.index, 1);
            break;
        }
        case "list.setBulletStyle":
            findList(project, command.slideId, command.elementId).bulletStyle = command.bulletStyle;
            break;
        case "card.setTitle":
            findCard(project, command.slideId, command.elementId).title = command.title;
            break;
        case "card.setBody":
            findCard(project, command.slideId, command.elementId).body = command.body;
            break;
        case "card.setBackground":
            findCard(project, command.slideId, command.elementId).background = command.background;
            break;
        case "card.setAccentColor":
            findCard(project, command.slideId, command.elementId).accentColor = command.accentColor;
            break;
        case "card.setBorderRadius":
            findCard(project, command.slideId, command.elementId).borderRadius = Math.max(0, command.borderRadius);
            break;
        case "shape.setKind":
            findShape(project, command.slideId, command.elementId).shape = command.shape;
            break;
        case "shape.setFill":
            findShape(project, command.slideId, command.elementId).fill = command.fill;
            break;
        case "shape.setBorderColor":
            findShape(project, command.slideId, command.elementId).borderColor = command.borderColor;
            break;
        case "shape.setBorderWidth":
            findShape(project, command.slideId, command.elementId).borderWidth = Math.max(0, command.borderWidth);
            break;
        case "shape.setBorderRadius":
            findShape(project, command.slideId, command.elementId).borderRadius = Math.max(0, command.borderRadius);
            break;
        case "question.setQuestion":
            findQuestion(project, command.slideId, command.elementId).question = command.question;
            break;
        case "question.addChoice":
            findQuestion(project, command.slideId, command.elementId).choices.push(command.text ?? "اختيار جديد");
            break;
        case "question.updateChoice": {
            const e = findQuestion(project, command.slideId, command.elementId);
            if (e.choices[command.index] != null)
                e.choices[command.index] = command.text;
            break;
        }
        case "question.deleteChoice": {
            const e = findQuestion(project, command.slideId, command.elementId);
            if (e.choices.length > 2) {
                e.choices.splice(command.index, 1);
                e.correctIndex = clamp(e.correctIndex, 0, e.choices.length - 1);
            }
            break;
        }
        case "question.setCorrectIndex": {
            const e = findQuestion(project, command.slideId, command.elementId);
            e.correctIndex = clamp(command.correctIndex, 0, Math.max(0, e.choices.length - 1));
            break;
        }
        case "question.setExplanation":
            findQuestion(project, command.slideId, command.elementId).explanation = command.explanation;
            break;
        case "question.setShowAnswer":
            findQuestion(project, command.slideId, command.elementId).showAnswer = command.showAnswer;
            break;
        case "question.setAccentColor":
            findQuestion(project, command.slideId, command.elementId).accentColor = command.accentColor;
            break;
        case "note.setText":
            findNote(project, command.slideId, command.elementId).text = command.text;
            break;
        case "note.setVariant":
            findNote(project, command.slideId, command.elementId).variant = command.variant;
            break;
        case "comparison.setTitle": {
            const e = findComparison(project, command.slideId, command.elementId);
            if (command.side === "left")
                e.leftTitle = command.title;
            else
                e.rightTitle = command.title;
            break;
        }
        case "comparison.addItem": {
            const e = findComparison(project, command.slideId, command.elementId);
            (command.side === "left" ? e.leftItems : e.rightItems).push(command.text ?? "نقطة جديدة");
            break;
        }
        case "comparison.updateItem": {
            const e = findComparison(project, command.slideId, command.elementId);
            const items = command.side === "left" ? e.leftItems : e.rightItems;
            if (items[command.index] != null)
                items[command.index] = command.text;
            break;
        }
        case "comparison.deleteItem": {
            const e = findComparison(project, command.slideId, command.elementId);
            const items = command.side === "left" ? e.leftItems : e.rightItems;
            if (items.length > 1)
                items.splice(command.index, 1);
            break;
        }
        case "comparison.setAccentColor":
            findComparison(project, command.slideId, command.elementId).accentColor = command.accentColor;
            break;
        case "reading.setTitle":
            findReading(project, command.slideId, command.elementId).title = command.title;
            break;
        case "reading.setPassage":
            findReading(project, command.slideId, command.elementId).passage = command.passage;
            break;
        case "reading.setAccentColor":
            findReading(project, command.slideId, command.elementId).accentColor = command.accentColor;
            break;
        default: {
            const neverCommand = command;
            throw new Error(`Unhandled command: ${JSON.stringify(neverCommand)}`);
        }
    }
    project.metadata.updatedAt = new Date().toISOString();
}
export function applyCommandInPlace(project, command) {
    if (command.type !== "batch")
        applyAtomicCommandInPlace(project, command);
    else
        for (const item of command.commands)
            applyAtomicCommandInPlace(project, item);
    project.metadata.updatedAt = new Date().toISOString();
    return project;
}
export function applyCommand(source, command) {
    const project = clone(source);
    return applyCommandInPlace(project, command);
}
