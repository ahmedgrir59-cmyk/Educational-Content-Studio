export const themePresets = [
    {
        id: "dna-blue-light", name: "DNA Blue Light", description: "هوية تعليمية نظيفة قريبة من DNA الحالي.",
        theme: { id: "dna-blue-light-v2", name: "DNA Blue Light", colors: { background: "#F7F8FC", text: "#172033", primary: "#1D4ED8", secondary: "#38BDF8", accent: "#B42345", card: "#FFFFFF" }, typography: { headingFont: "Alexandria, Segoe UI, Tahoma, Arial, sans-serif", bodyFont: "Readex Pro, Segoe UI, Tahoma, Arial, sans-serif", direction: "rtl" } }
    },
    {
        id: "midnight-academic", name: "Midnight Academic", description: "داكن، هادئ، مناسب للعروض السينمائية والتاريخية.",
        theme: { id: "midnight-academic-v1", name: "Midnight Academic", colors: { background: "#0F172A", text: "#F8FAFC", primary: "#60A5FA", secondary: "#22D3EE", accent: "#F59E0B", card: "#172033" }, typography: { headingFont: "Alexandria, Segoe UI, Tahoma, Arial, sans-serif", bodyFont: "Readex Pro, Segoe UI, Tahoma, Arial, sans-serif", direction: "rtl" } }
    },
    {
        id: "sandstone-history", name: "Sandstone History", description: "درجات دافئة مناسبة للمحتوى التاريخي والقصصي.",
        theme: { id: "sandstone-history-v1", name: "Sandstone History", colors: { background: "#F8F3E8", text: "#312A22", primary: "#8B5E34", secondary: "#C38D5F", accent: "#8F3B32", card: "#FFFDF7" }, typography: { headingFont: "Alexandria, Segoe UI, Tahoma, Arial, sans-serif", bodyFont: "Readex Pro, Segoe UI, Tahoma, Arial, sans-serif", direction: "rtl" } }
    },
    {
        id: "emerald-classroom", name: "Emerald Classroom", description: "حديث ومريح للمراجعات والأسئلة والشرح العام.",
        theme: { id: "emerald-classroom-v1", name: "Emerald Classroom", colors: { background: "#F3F8F5", text: "#18332A", primary: "#0F766E", secondary: "#34D399", accent: "#7C3AED", card: "#FFFFFF" }, typography: { headingFont: "Alexandria, Segoe UI, Tahoma, Arial, sans-serif", bodyFont: "Readex Pro, Segoe UI, Tahoma, Arial, sans-serif", direction: "rtl" } }
    }
];
export function resolveMasterForSlide(project, slide) {
    if (slide.masterId) {
        const direct = project.masters.find(master => master.id === slide.masterId);
        if (direct)
            return direct;
    }
    const section = project.sections.find(item => item.slideIds.includes(slide.id));
    if (section?.masterId) {
        const fromSection = project.masters.find(master => master.id === section.masterId);
        if (fromSection)
            return fromSection;
    }
    if (project.defaultMasterId)
        return project.masters.find(master => master.id === project.defaultMasterId);
    return undefined;
}
export function resolvedSlideBackground(project, slide) {
    const master = resolveMasterForSlide(project, slide);
    return slide.inheritMasterBackground && master?.background ? master.background : slide.background;
}
export function cloneTheme(theme) { return structuredClone(theme); }
export function applyThemeToElement(element, theme) {
    if (element.type === "text") {
        const heading = element.style.fontSize >= 44 || /عنوان|title|heading/i.test(element.name);
        element.style.fontFamily = heading ? theme.typography.headingFont : theme.typography.bodyFont;
        element.style.color = theme.colors.text;
        element.style.direction = theme.typography.direction;
    }
    else if (element.type === "bulletList") {
        element.style.fontFamily = theme.typography.bodyFont;
        element.style.color = theme.colors.text;
        element.style.direction = theme.typography.direction;
    }
    else if (element.type === "card") {
        element.background = theme.colors.card;
        element.accentColor = theme.colors.primary;
        element.titleColor = theme.colors.text;
        element.bodyColor = theme.colors.text;
    }
    else if (element.type === "question" || element.type === "comparison" || element.type === "reading")
        element.accentColor = theme.colors.primary;
    return element;
}
export function applyThemeToSlide(slide, theme) { if (slide.background.type === "color")
    slide.background = { type: "color", value: theme.colors.background }; for (const element of slide.elements)
    applyThemeToElement(element, theme); return slide; }
