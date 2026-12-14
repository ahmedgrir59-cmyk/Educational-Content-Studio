import { makeBulletListElement, makeCardElement, makeComparisonElement, makeNoteElement, makeQuestionElement, makeReadingElement, makeShapeElement, makeSlide, makeTextElement } from "./factory.js";
export const slideTemplates = [
    { id: "premium-cover", name: "غلاف Premium", description: "عنوان كبير + Subline + Accent بسيط.", tag: "OPENING" },
    { id: "explain-points", name: "شرح + نقاط", description: "عنوان واضح، قائمة نقاط، وكارت خلاصة.", tag: "LESSON" },
    { id: "media-story", name: "قصة + ميديا", description: "مساحة ميديا كبيرة مع شرح مرتب في الجانب الآخر.", tag: "MEDIA" },
    { id: "question-focus", name: "سؤال تفاعلي", description: "سؤال واختيارات وإجابة وتفسير جاهزين للتعديل.", tag: "QUESTION" },
    { id: "comparison-focus", name: "مقارنة", description: "مقارنة عمودين مع عنوان رئيسي.", tag: "COMPARE" },
    { id: "reading-focus", name: "استيعاب مقروء", description: "قطعة قراءة كبيرة مع عنوان تمهيدي.", tag: "READING" },
];
function title(text) { const e = makeTextElement(text); e.name = "عنوان رئيسي"; e.rect = { x: 130, y: 70, width: 1340, height: 105, rotation: 0 }; e.style.fontSize = 50; e.style.fontWeight = 800; e.style.align = "right"; return e; }
export function createSlideFromTemplate(id) {
    const slide = makeSlide(slideTemplates.find(t => t.id === id)?.name ?? "Template");
    slide.background = { type: "color", value: "#F7F8FC" };
    if (id === "premium-cover") {
        const t = title("عنوان الدرس");
        t.rect = { x: 180, y: 255, width: 1240, height: 150, rotation: 0 };
        t.style.fontSize = 72;
        t.style.align = "center";
        const sub = makeTextElement("اكتب وصفًا قصيرًا أو اسم المدرس هنا");
        sub.rect = { x: 300, y: 445, width: 1000, height: 90, rotation: 0 };
        sub.style.fontSize = 30;
        sub.style.fontWeight = 600;
        sub.style.align = "center";
        sub.style.color = "#526073";
        const line = makeShapeElement();
        line.name = "Accent";
        line.shape = "rectangle";
        line.rect = { x: 650, y: 420, width: 300, height: 8, rotation: 0 };
        line.fill = "#1D4ED8";
        line.borderWidth = 0;
        line.borderRadius = 99;
        slide.elements = [t, line, sub];
    }
    else if (id === "explain-points") {
        const t = title("الفكرة الرئيسية");
        const list = makeBulletListElement();
        list.rect = { x: 130, y: 220, width: 820, height: 520, rotation: 0 };
        list.items = ["النقطة الأولى", "النقطة الثانية", "النقطة الثالثة", "أضف أو احذف أي عدد من النقاط"];
        const card = makeCardElement();
        card.rect = { x: 1010, y: 250, width: 450, height: 410, rotation: 0 };
        card.title = "الخلاصة";
        card.body = "اكتب الفكرة التي تريد تثبيتها عند الطالب.";
        slide.elements = [t, list, card];
    }
    else if (id === "media-story") {
        const t = title("عنوان المشهد");
        const placeholder = makeShapeElement();
        placeholder.name = "مكان الصورة أو الفيديو";
        placeholder.rect = { x: 790, y: 215, width: 690, height: 530, rotation: 0 };
        placeholder.fill = "#EAF3FF";
        placeholder.borderColor = "#AFC7F5";
        placeholder.borderWidth = 2;
        placeholder.borderRadius = 28;
        const note = makeNoteElement();
        note.rect = { x: 130, y: 250, width: 590, height: 150, rotation: 0 };
        note.text = "أضف صورة أو فيديو، ثم احذف الـPlaceholder أو حرّكه.";
        note.variant = "accent";
        const list = makeBulletListElement();
        list.rect = { x: 130, y: 435, width: 590, height: 300, rotation: 0 };
        list.items = ["فكرة أولى", "فكرة ثانية", "تفصيلة مهمة"];
        slide.elements = [t, placeholder, note, list];
    }
    else if (id === "question-focus") {
        const t = title("اختبر فهمك");
        const q = makeQuestionElement();
        q.rect = { x: 140, y: 200, width: 1320, height: 590, rotation: 0 };
        slide.elements = [t, q];
    }
    else if (id === "comparison-focus") {
        const t = title("مقارنة سريعة");
        const c = makeComparisonElement();
        c.rect = { x: 120, y: 205, width: 1360, height: 575, rotation: 0 };
        slide.elements = [t, c];
    }
    else if (id === "reading-focus") {
        const t = title("اقرأ ثم استنتج");
        const r = makeReadingElement();
        r.rect = { x: 145, y: 205, width: 1310, height: 565, rotation: 0 };
        slide.elements = [t, r];
    }
    slide.elements.forEach((e, i) => e.zIndex = i + 1);
    return slide;
}
