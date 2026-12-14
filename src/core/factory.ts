import { ENGINE_VERSION } from "./version.js";
import type { AudioElement, BulletListElement, CardElement, ComparisonElement, ElementAnimation, ImageElement, NoteElement, QuestionElement, ReadingElement, ShapeElement, Slide, StudioProject, TextElement, TextStyle, VideoElement } from "./types.js";

export function makeId(prefix = "id") {
  const random = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}

const defaultAnimation = (): ElementAnimation => ({ enabled:false, entrance:"fadeIn", delayMs:0, durationMs:600, revealOrder:0 });

const bodyStyle = (fontSize = 34, color = "#27354B"): TextStyle => ({
  fontFamily: "Readex Pro, Segoe UI, Tahoma, Arial, sans-serif",
  fontSize,
  fontWeight: 600,
  color,
  align: "right",
  lineHeight: 1.55,
  letterSpacing: 0,
  direction: "rtl",
});

export function makeSlide(name = "شريحة جديدة"): Slide {
  return { id: makeId("slide"), name, background: { type: "color", value: "#F7F8FC" }, elements: [], durationMs:10000, transition:{type:"fade",durationMs:350}, source: { kind: "native" } };
}

export function makeTextElement(text = "اكتب النص هنا"): TextElement {
  return {
    id: makeId("text"), name: "نص", type: "text",
    rect: { x: 170, y: 140, width: 650, height: 150, rotation: 0 },
    opacity: 1, visible: true, locked: false, zIndex: 1, animation: defaultAnimation(),
    text,
    style: { ...bodyStyle(54, "#172033"), fontFamily: "Alexandria, Segoe UI, Tahoma, Arial, sans-serif", fontWeight: 700, lineHeight: 1.35 },
  };
}

export function makeImageElement(assetId: string, width = 560, height = 360): ImageElement {
  return { id: makeId("image"), name: "صورة", type: "image", assetId, rect: { x: 830, y: 245, width, height, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), fit: "contain", keepAspectRatio: true, borderRadius: 18 };
}

export function makeVideoElement(assetId: string, width = 720, height = 405): VideoElement {
  return { id: makeId("video"), name: "فيديو", type: "video", assetId, rect: { x: 440, y: 245, width, height, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), fit: "contain", autoplay: false, timelineStartMs:0, muted: false, loop: false, controls: true, startAt: 0, volume: 1, fadeInMs:0, fadeOutMs:0, playbackRate:1, borderRadius: 18 };
}

export function makeAudioElement(assetId: string): AudioElement {
  return { id: makeId("audio"), name: "صوت", type: "audio", assetId, rect: { x: 500, y: 360, width: 600, height: 120, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), autoplay: false, timelineStartMs:0, loop: false, controls: true, startAt: 0, volume: 1, fadeInMs:0, fadeOutMs:0, trackRole:"generic", duckUnderVoiceOver:false };
}

export function makeBulletListElement(): BulletListElement {
  return { id: makeId("bulletList"), name: "نقاط", type: "bulletList", rect: { x: 200, y: 210, width: 720, height: 390, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), items: ["النقطة الأولى", "النقطة الثانية", "النقطة الثالثة"], bulletStyle: "disc", gap: 18, style: bodyStyle(34) };
}

export function makeCardElement(): CardElement {
  return { id: makeId("card"), name: "كارت", type: "card", rect: { x: 260, y: 220, width: 660, height: 330, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), title: "عنوان مهم", body: "اكتب شرحًا مختصرًا وواضحًا هنا.", background: "#FFFFFF", borderColor: "#E4EAF3", accentColor: "#1D4ED8", borderRadius: 24, titleColor: "#172033", bodyColor: "#475467" };
}

export function makeShapeElement(): ShapeElement {
  return { id: makeId("shape"), name: "شكل", type: "shape", rect: { x: 500, y: 280, width: 420, height: 240, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 1, animation: defaultAnimation(), shape: "rectangle", fill: "#EAF3FF", borderColor: "#AFC7F5", borderWidth: 2, borderRadius: 28 };
}

export function makeQuestionElement(): QuestionElement {
  return { id: makeId("question"), name: "سؤال", type: "question", rect: { x: 150, y: 120, width: 1300, height: 650, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), question: "اكتب السؤال هنا", choices: ["الاختيار الأول", "الاختيار الثاني", "الاختيار الثالث", "الاختيار الرابع"], correctIndex: 0, explanation: "اكتب تفسير الإجابة هنا.", showAnswer: true, accentColor: "#1D4ED8" };
}

export function makeNoteElement(): NoteElement {
  return { id: makeId("note"), name: "ملاحظة", type: "note", rect: { x: 260, y: 330, width: 900, height: 170, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), text: "معلومة أو ملاحظة مهمة للطالب.", variant: "info" };
}

export function makeComparisonElement(): ComparisonElement {
  return { id: makeId("comparison"), name: "مقارنة", type: "comparison", rect: { x: 120, y: 150, width: 1360, height: 590, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), leftTitle: "الجانب الأول", rightTitle: "الجانب الثاني", leftItems: ["نقطة أولى", "نقطة ثانية"], rightItems: ["نقطة أولى", "نقطة ثانية"], accentColor: "#1D4ED8" };
}

export function makeReadingElement(): ReadingElement {
  return { id: makeId("reading"), name: "قطعة قراءة", type: "reading", rect: { x: 160, y: 150, width: 1280, height: 560, rotation: 0 }, opacity: 1, visible: true, locked: false, zIndex: 2, animation: defaultAnimation(), title: "اقرأ القطعة ثم أجب", passage: "اكتب نص القطعة هنا. يمكنك تكبير العنصر أو تصغيره وتحريكه مثل أي عنصر آخر داخل الشريحة.", accentColor: "#0F766E" };
}

export function makeProject(title = "مشروع تعليمي جديد"): StudioProject {
  const now = new Date().toISOString();
  const firstSlide = makeSlide("الغلاف");
  firstSlide.elements.push(makeTextElement(title));
  return {
    format: "ecs-project",
    schemaVersion: 5,
    id: makeId("project"),
    title,
    canvas: { width: 1600, height: 900, aspectRatio: "16:9" },
    theme: {
      id: "dna-blue-light-v1", name: "DNA Blue Light",
      colors: { background: "#F7F8FC", text: "#172033", primary: "#1D4ED8", secondary: "#38BDF8", accent: "#B42345", card: "#FFFFFF" },
      typography: { headingFont: "Alexandria, Segoe UI, Tahoma, Arial, sans-serif", bodyFont: "Readex Pro, Segoe UI, Tahoma, Arial, sans-serif", direction: "rtl" },
    },
    slides: [firstSlide], sections: [], assets: [], masters: [], components: [], metadata: { createdAt: now, updatedAt: now, engineVersion: ENGINE_VERSION },
  };
}
