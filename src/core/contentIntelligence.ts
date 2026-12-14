import type { StudioAtomicCommand, StudioCommand } from "./commands.js";
import { makeBulletListElement, makeCardElement, makeComparisonElement, makeId, makeNoteElement, makeQuestionElement, makeReadingElement, makeShapeElement, makeSlide, makeTextElement } from "./factory.js";
import type { ContentProvenance, Slide, SlideElement } from "./types.js";
import { branchLayout, gridRects, splitMediaLayout, stackedRects } from "./constraintLayout.js";

export type ContentBlockKind = "lessonTitle" | "heading" | "subheading" | "paragraph" | "bullet" | "question" | "choice" | "answer" | "note" | "definition";
export type ContentSemantic = "intro" | "explanation" | "causes" | "results" | "comparison" | "sequence" | "definition" | "question" | "summary" | "reading";
export type ContentDensity = "compact" | "balanced" | "detailed";
export type LessonStyle = "auto" | "history" | "questions" | "reading" | "visual";
export type SourcePolicy = "exact" | "normalize";

export type ContentBlock = {
  id: string;
  kind: ContentBlockKind;
  semantic: ContentSemantic;
  text: string;
  sourceText: string;
  lineStart: number;
  lineEnd: number;
  mustKeep: boolean;
  importance: "normal" | "high";
};

export type BlueprintSection = {
  id: string;
  title: string;
  semantic: ContentSemantic;
  blocks: ContentBlock[];
};

export type LessonBlueprint = {
  id: string;
  title: string;
  sourcePolicy: SourcePolicy;
  titleBlock?: ContentBlock;
  sections: BlueprintSection[];
  orphanBlocks: ContentBlock[];
  warnings: string[];
  confidence: number;
  stats: {
    lines: number;
    blocks: number;
    headings: number;
    bullets: number;
    questions: number;
    choices: number;
    paragraphs: number;
  };
};

export type StoryboardCardType = "cover" | "explanation" | "bullets" | "question" | "reading" | "note" | "comparison" | "sequence" | "summary" | "branches" | "cards";
export type StoryboardCard = {
  id: string;
  type: StoryboardCardType;
  title: string;
  body?: string;
  items?: string[];
  leftTitle?: string;
  rightTitle?: string;
  leftItems?: string[];
  rightItems?: string[];
  choices?: string[];
  answer?: string;
  explanation?: string;
  semantic: ContentSemantic;
  sourceBlockIds: string[];
  mustKeep: boolean;
  visualIntent?: "text" | "media" | "timeline" | "comparison" | "question" | "reading";
  warning?: string;
  director?: import("./lessonDirector.js").DirectedCardPlan;
};

export type LessonStoryboard = {
  id: string;
  blueprintId: string;
  title: string;
  cards: StoryboardCard[];
  warnings: string[];
  stats: { slides: number; estimatedMinutes: number; averageItems: number };
};

export type LessonPlanOptions = {
  density: ContentDensity;
  style: LessonStyle;
  sourcePolicy: SourcePolicy;
};

const ordinalHeading = /^(?:أول(?:اً|ًا)|ثان(?:ياً|يًا)|ثالث(?:اً|ًا)|رابع(?:اً|ًا)|خامس(?:اً|ًا)|سادس(?:اً|ًا)|سابع(?:اً|ًا)|ثامن(?:اً|ًا)|تاسع(?:اً|ًا)|عاشر(?:اً|ًا)|أولاً|ثانيًا|ثالثًا|رابعًا|خامسًا|سادسًا|سابعًا|ثامنًا|تاسعًا|عاشرًا)\s*[:：\-–—.]?\s*/i;
const lessonTitlePattern = /^(?:الدرس|الوحدة|الفصل|الباب|المحور|الموضوع)(?:\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+))?\s*[:：\-–—]?/i;
const bulletPattern = /^\s*(?:[-–—•●▪◦✓✔★]|(?:\d+|[أ-يA-Za-z])[.)\-])\s+(.+)$/;
const choicePattern = /^\s*(?:\(?[أبجدهـو]\)?[.)\-:]|\(?[A-Da-d]\)?[.)\-:]|\(?[1-6]\)?[.)\-:])\s+(.+)$/;
const questionPrefix = /^(?:سؤال(?:\s*\d+)?|س\s*\d*|اختر|أجب|علل|فسر|بم تفسر|ما النتائج|ما المقصود|قارن|وضح|اذكر|لماذا|كيف|متى|أين|من هو|من هي)\s*[:：\-–—]?/i;
const answerPrefix = /^(?:الإجابة(?:\s+الصحيحة)?|الاجابة(?:\s+الصحيحة)?|الإجابة النموذجية|ج)\s*[:：\-–—]\s*/i;
const notePrefix = /^(?:ملاحظة|ملحوظة|تنبيه|هام|مهم|تذكر)\s*[:：\-–—]\s*/i;
const definitionPrefix = /^(?:تعريف|المقصود\s+بـ?|يقصد\s+بـ?|مفهوم)\s*[:：\-–—]?\s*/i;

function normalizedText(text: string) {
  return text.replace(/\r\n?/g, "\n").replace(/[\u200e\u200f\ufeff]/g, "").replace(/[ \t]+$/gm, "").trim();
}

function normalizeForPolicy(text: string, policy: SourcePolicy) {
  if (policy === "exact") return text.trim();
  return text.replace(/[ \t]+/g, " ").replace(/\s+([،؛:,.!?؟])/g, "$1").trim();
}

export function inferSemantic(text: string): ContentSemantic {
  const t = text.replace(/[ـًٌٍَُِّْ]/g, "").toLowerCase();
  if (/سؤال|اختر|أجب|علل|فسر|لماذا|ما النتائج|قارن/.test(t)) return "question";
  if (/سبب|أسباب|اسباب|عوامل|يرجع|أدى إلى|ادي الي/.test(t)) return "causes";
  if (/نتيج|نتائج|آثار|اثار|ترتب|أدى ذلك|ادي ذلك/.test(t)) return "results";
  if (/مقارن|تشابه|اختلاف|الفرق بين|أوجه/.test(t)) return "comparison";
  if (/مراحل|خطوات|تسلسل|تتابع|ثم|أولاً.*ثان/.test(t)) return "sequence";
  if (/تعريف|مفهوم|المقصود|يقصد/.test(t)) return "definition";
  if (/خلاص|ملخص|باختصار|تذكر/.test(t)) return "summary";
  if (/مقدمة|تمهيد|في البداية/.test(t)) return "intro";
  if (text.length > 360) return "reading";
  return "explanation";
}

function classifyLine(line: string, previousKind?: ContentBlockKind): {kind: ContentBlockKind; text: string; semantic: ContentSemantic; importance: "normal" | "high"} {
  const raw = line.trim();
  const importance: "normal" | "high" = /^(?:مهم|هام|★|⭐)/.test(raw) ? "high" : "normal";
  if (lessonTitlePattern.test(raw)) return { kind: "lessonTitle", text: raw, semantic: "intro", importance };
  if (ordinalHeading.test(raw)) return { kind: "heading", text: raw.replace(ordinalHeading, "").trim() || raw, semantic: inferSemantic(raw), importance };
  if (answerPrefix.test(raw)) return { kind: "answer", text: raw.replace(answerPrefix, "").trim(), semantic: "question", importance };
  if (notePrefix.test(raw)) return { kind: "note", text: raw.replace(notePrefix, "").trim(), semantic: inferSemantic(raw), importance: "high" };
  if (definitionPrefix.test(raw)) return { kind: "definition", text: raw.replace(definitionPrefix, "").trim() || raw, semantic: "definition", importance };
  if (questionPrefix.test(raw) || /[؟?]\s*$/.test(raw)) return { kind: "question", text: raw.replace(questionPrefix, "").trim() || raw, semantic: "question", importance };
  const choice = raw.match(choicePattern);
  if (choice && (previousKind === "question" || previousKind === "choice")) return { kind: "choice", text: choice[1].trim(), semantic: "question", importance };
  const bullet = raw.match(bulletPattern);
  if (bullet) return { kind: "bullet", text: bullet[1].trim(), semantic: inferSemantic(bullet[1]), importance };
  if (/[:：]\s*$/.test(raw) && raw.length <= 100) return { kind: "subheading", text: raw.replace(/[:：]\s*$/, "").trim(), semantic: inferSemantic(raw), importance };
  if (raw.length <= 76 && !/[.،؛!?؟]\s*$/.test(raw)) return { kind: "subheading", text: raw, semantic: inferSemantic(raw), importance };
  return { kind: "paragraph", text: raw, semantic: inferSemantic(raw), importance };
}

export function analyzeLessonContent(input: string, sourcePolicy: SourcePolicy = "exact"): LessonBlueprint {
  const text = normalizedText(input);
  const lines = text ? text.split("\n") : [];
  const blocks: ContentBlock[] = [];
  let paragraphBuffer: { lines: string[]; start: number; end: number } | null = null;

  const flushParagraph = () => {
    if (!paragraphBuffer) return;
    const sourceText = paragraphBuffer.lines.join("\n").trim();
    if (sourceText) {
      const joined = paragraphBuffer.lines.join(" ").trim();
      blocks.push({ id: makeId("content"), kind: "paragraph", semantic: inferSemantic(joined), text: normalizeForPolicy(joined, sourcePolicy), sourceText, lineStart: paragraphBuffer.start, lineEnd: paragraphBuffer.end, mustKeep: false, importance: "normal" });
    }
    paragraphBuffer = null;
  };

  let previousKind: ContentBlockKind | undefined;
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) { flushParagraph(); previousKind = undefined; return; }
    const classified = classifyLine(trimmed, previousKind);
    if (classified.kind === "paragraph") {
      if (!paragraphBuffer) paragraphBuffer = { lines: [], start: index + 1, end: index + 1 };
      paragraphBuffer.lines.push(trimmed); paragraphBuffer.end = index + 1;
      previousKind = "paragraph";
      return;
    }
    flushParagraph();
    blocks.push({
      id: makeId("content"), kind: classified.kind, semantic: classified.semantic,
      text: normalizeForPolicy(classified.text, sourcePolicy), sourceText: trimmed,
      lineStart: index + 1, lineEnd: index + 1, mustKeep: classified.importance === "high", importance: classified.importance,
    });
    previousKind = classified.kind;
  });
  flushParagraph();

  const firstTitle = blocks.find((block) => block.kind === "lessonTitle");
  const fallbackTitle = blocks.find((block) => block.kind === "heading" || block.kind === "subheading")?.text || "درس جديد";
  const title = firstTitle?.text || fallbackTitle;
  const sections: BlueprintSection[] = [];
  const orphanBlocks: ContentBlock[] = [];
  let current: BlueprintSection | null = null;

  for (const block of blocks) {
    if (block.id === firstTitle?.id) continue;
    if (block.kind === "heading") {
      current = { id: makeId("section"), title: block.text, semantic: block.semantic, blocks: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      if (block.kind === "subheading" && block.text !== title) {
        current = { id: makeId("section"), title: block.text, semantic: block.semantic, blocks: [] };
        sections.push(current);
      } else orphanBlocks.push(block);
    } else current.blocks.push(block);
  }

  if (!sections.length && blocks.length) {
    sections.push({ id: makeId("section"), title: title === "درس جديد" ? "المحتوى" : title, semantic: inferSemantic(title), blocks: blocks.filter((block) => block.id !== firstTitle?.id) });
    orphanBlocks.length = 0;
  }

  const warnings: string[] = [];
  if (!text) warnings.push("لا يوجد محتوى لتحليله.");
  if (!firstTitle) warnings.push("لم يتم اكتشاف عنوان درس صريح؛ تم اقتراح عنوان من أول عنوان قصير.");
  const choices = blocks.filter((b) => b.kind === "choice").length;
  const questions = blocks.filter((b) => b.kind === "question").length;
  if (choices && !questions) warnings.push("تم العثور على اختيارات بدون سؤال واضح.");
  if (questions && blocks.filter((b) => b.kind === "answer").length < questions) warnings.push("بعض الأسئلة لا تحتوي إجابة صريحة في المصدر.");
  if (blocks.some((b) => b.kind === "paragraph" && b.text.length > 800)) warnings.push("يوجد نص طويل جدًا؛ يفضّل مراجعته في الـStoryboard قبل البناء.");

  const recognized = blocks.filter((b) => b.kind !== "paragraph").length;
  const confidence = blocks.length ? Math.max(45, Math.min(98, Math.round(58 + (recognized / blocks.length) * 34 + (firstTitle ? 5 : 0)))) : 0;
  return {
    id: makeId("blueprint"), title, sourcePolicy, titleBlock:firstTitle, sections, orphanBlocks, warnings, confidence,
    stats: {
      lines: lines.filter((line) => line.trim()).length,
      blocks: blocks.length,
      headings: blocks.filter((b) => b.kind === "heading" || b.kind === "subheading").length,
      bullets: blocks.filter((b) => b.kind === "bullet").length,
      questions,
      choices,
      paragraphs: blocks.filter((b) => b.kind === "paragraph").length,
    },
  };
}

function splitParagraph(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const sentences = text.split(/(?<=[.!؟?])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences.length ? sentences : [text]) {
    if (current && (current + " " + sentence).length > maxChars) { chunks.push(current); current = sentence; }
    else current = current ? `${current} ${sentence}` : sentence;
  }
  if (current) chunks.push(current);
  return chunks;
}

function visualIntentFor(semantic: ContentSemantic, style: LessonStyle): StoryboardCard["visualIntent"] {
  if (semantic === "comparison") return "comparison";
  if (semantic === "sequence") return "timeline";
  if (semantic === "question") return "question";
  if (semantic === "reading") return "reading";
  if (style === "history" || style === "visual") return "media";
  return "text";
}

function buildQuestionCards(section: BlueprintSection): {cards: StoryboardCard[]; used: Set<string>} {
  const cards: StoryboardCard[] = [];
  const used = new Set<string>();
  for (let i = 0; i < section.blocks.length; i++) {
    const block = section.blocks[i];
    if (block.kind !== "question") continue;
    const ids = [block.id]; const choices: string[] = []; let answer = ""; let explanation = "";
    let j = i + 1;
    for (; j < section.blocks.length; j++) {
      const next = section.blocks[j];
      if (next.kind === "question" || next.kind === "heading") break;
      if (next.kind === "choice") { choices.push(next.text); ids.push(next.id); }
      else if (next.kind === "answer") { answer = next.text; ids.push(next.id); }
      else if (next.kind === "note" && !explanation) { explanation = next.text; ids.push(next.id); }
      else if (next.kind !== "paragraph") break;
    }
    ids.forEach((id) => used.add(id));
    cards.push({ id: makeId("story"), type: "question", title: block.text || section.title, choices, answer, explanation, semantic: "question", sourceBlockIds: ids, mustKeep: section.blocks.some((b) => ids.includes(b.id) && b.mustKeep), visualIntent: "question", warning: choices.length && choices.length < 2 ? "السؤال يحتوي أقل من اختيارين." : undefined });
  }
  return {cards, used};
}

export function createLessonStoryboard(blueprint: LessonBlueprint, options: LessonPlanOptions): LessonStoryboard {
  const cards: StoryboardCard[] = [{ id: makeId("story"), type: "cover", title: blueprint.title, body: "", semantic: "intro", sourceBlockIds: blueprint.titleBlock?[blueprint.titleBlock.id]:[], mustKeep: blueprint.titleBlock?.mustKeep??true, visualIntent: "text" }];
  const warnings = [...blueprint.warnings];
  const maxItems = options.density === "compact" ? 7 : options.density === "detailed" ? 3 : 5;
  const maxChars = options.density === "compact" ? 700 : options.density === "detailed" ? 320 : 500;

  const pseudoSections: BlueprintSection[] = blueprint.orphanBlocks.length ? [{ id: makeId("section"), title: "مقدمة", semantic: "intro", blocks: blueprint.orphanBlocks }, ...blueprint.sections] : blueprint.sections;
  for (const section of pseudoSections) {
    const { cards: questionCards, used } = buildQuestionCards(section);
    const content = section.blocks.filter((b) => !used.has(b.id));
    const bullets = content.filter((b) => b.kind === "bullet" || b.kind === "definition" || b.kind === "note");
    const paragraphs = content.filter((b) => b.kind === "paragraph");
    const subheads = content.filter((b) => b.kind === "subheading");

    if (section.semantic === "comparison" && bullets.length >= 4) {
      const half = Math.ceil(bullets.length / 2);
      cards.push({ id: makeId("story"), type: "comparison", title: section.title, leftTitle: subheads[0]?.text || "الجانب الأول", rightTitle: subheads[1]?.text || "الجانب الثاني", leftItems: bullets.slice(0, half).map((b) => b.text), rightItems: bullets.slice(half).map((b) => b.text), semantic: "comparison", sourceBlockIds: [...subheads, ...bullets].map((b) => b.id), mustKeep: bullets.some((b) => b.mustKeep), visualIntent: "comparison", warning: subheads.length < 2 ? "تم تقسيم نقاط المقارنة بالتساوي؛ راجع عنواني الجانبين." : undefined });
    } else if (bullets.length) {
      const divisionSubhead=subheads.find((b)=>/ينقسم|يتفرع|أنواع|انواع|أقسام|اقسام|يتكون من|مكونات/.test(b.text.replace(/[ـًٌٍَُِّْ]/g,"")));
      for (let i = 0; i < bullets.length; i += maxItems) {
        const group = bullets.slice(i, i + maxItems);
        const headingIds=i===0&&divisionSubhead?[divisionSubhead.id]:[];
        cards.push({ id: makeId("story"), type: section.semantic === "sequence" ? "sequence" : section.semantic === "summary" ? "summary" : "bullets", title: i ? `${section.title} — تابع` : divisionSubhead?`${section.title} — ${divisionSubhead.text}`:section.title, items: group.map((b) => b.text), semantic: section.semantic, sourceBlockIds: [...headingIds,...group.map((b) => b.id)], mustKeep: group.some((b) => b.mustKeep)||!!divisionSubhead?.mustKeep, visualIntent: visualIntentFor(section.semantic, options.style), warning: group.length > 6 ? "الشريحة كثيفة نسبيًا؛ جرّب مستوى تفصيلي لو أردت عرضًا أهدأ." : undefined });
      }
    }

    for (const paragraph of paragraphs) {
      const chunks = splitParagraph(paragraph.text, maxChars);
      chunks.forEach((body, index) => {
        const readingPreferred = options.style === "reading" || paragraph.semantic === "reading" || body.length > 430;
        cards.push({ id: makeId("story"), type: readingPreferred ? "reading" : "explanation", title: index ? `${section.title} — تابع` : section.title, body, semantic: paragraph.semantic, sourceBlockIds: [paragraph.id], mustKeep: paragraph.mustKeep, visualIntent: readingPreferred ? "reading" : visualIntentFor(paragraph.semantic, options.style) });
      });
    }

    if (!bullets.length && !paragraphs.length && subheads.length) {
      cards.push({ id: makeId("story"), type: "explanation", title: section.title, body: subheads.map((b) => b.text).join("\n"), semantic: section.semantic, sourceBlockIds: subheads.map((b) => b.id), mustKeep: subheads.some((b) => b.mustKeep), visualIntent: visualIntentFor(section.semantic, options.style) });
    }
    cards.push(...questionCards);
  }

  if (options.style === "questions") {
    cards.sort((a, b) => (a.type === "cover" ? -1 : b.type === "cover" ? 1 : a.type === "question" && b.type !== "question" ? -1 : b.type === "question" && a.type !== "question" ? 1 : 0));
  }

  cards.forEach((card) => { if (card.warning) warnings.push(`${card.title}: ${card.warning}`); });
  const contentItems = cards.reduce((sum, card) => sum + (card.items?.length || card.choices?.length || (card.body ? 1 : 0)), 0);
  const estimatedMinutes = Math.max(1, Math.round((cards.length * (options.density === "detailed" ? 38 : options.density === "compact" ? 27 : 32)) / 60));
  return { id: makeId("storyboard"), blueprintId: blueprint.id, title: blueprint.title, cards, warnings: Array.from(new Set(warnings)), stats: { slides: cards.length, estimatedMinutes, averageItems: cards.length ? Number((contentItems / cards.length).toFixed(1)) : 0 } };
}

function provenance(blueprint: LessonBlueprint, card: StoryboardCard): ContentProvenance {
  return { blueprintId: blueprint.id, storyboardCardId: card.id, sourceBlockIds: [...card.sourceBlockIds], policy: blueprint.sourcePolicy, generatedBy: card.director ? "lesson-director-v2" : "content-intelligence-v1", mustKeep: card.mustKeep };
}

function decorate(element: SlideElement, source: ContentProvenance, order: number) {
  element.contentSource = source;
  element.animation = { enabled: order > 0, entrance: order === 0 ? "fadeIn" : "slideUp", delayMs: order * 380, durationMs: 520, revealOrder: order + 1 };
  return element;
}

function titleElement(text: string, source: ContentProvenance) {
  const element = makeTextElement(text);
  element.name = "عنوان من المحتوى";
  element.rect = { x: 130, y: 70, width: 1340, height: 115, rotation: 0 };
  element.style.fontSize = 50; element.style.fontWeight = 800; element.style.align = "right";
  return decorate(element, source, 0);
}

export function slideFromStoryboardCard(blueprint: LessonBlueprint, card: StoryboardCard): Slide {
  const source = provenance(blueprint, card);
  const slide = makeSlide(card.title || "شريحة من المحتوى");
  slide.contentLink = { blueprintId: blueprint.id, storyboardCardId: card.id, sourceBlockIds: [...card.sourceBlockIds], generatedBy: card.director ? "lesson-director-v2" : "content-intelligence-v1", contentLocked: card.mustKeep };
  slide.durationMs = 9000;

  if (card.type === "cover") {
    const t = makeTextElement(card.title); t.rect = {x:180,y:280,width:1240,height:160,rotation:0}; t.style.fontSize=72;t.style.fontWeight=800;t.style.align="center";
    const sub = makeTextElement(card.director?"تم إخراج السيناريو عبر Lesson Director V2":"تم إنشاؤه من Content Intelligence");sub.rect={x:350,y:475,width:900,height:70,rotation:0};sub.style.fontSize=24;sub.style.fontWeight=600;sub.style.align="center";sub.style.color="#64748B";
    slide.elements=[decorate(t,source,0),decorate(sub,source,1)];
    return slide;
  }

  const title = titleElement(card.title, source);
  const directed=card.director;
  const revealOrderFor=(itemIndex:number)=>{if(!directed||directed.revealStrategy==="static"||itemIndex<=0)return 0;const logical=itemIndex-1;const group=directed.revealGroups.findIndex(items=>items.includes(logical));return group>=0?group+1:itemIndex;};
  const reveal=(element:SlideElement,index:number)=>{const order=revealOrderFor(index);element.contentSource=source;element.animation={enabled:order>0,entrance:element.type==="shape"?"fadeIn":"slideUp",delayMs:0,durationMs:520,revealOrder:order};return element;};
  if(directed?.recipeId==="branch-map"){
    const center=makeCardElement();center.title=card.title;center.body="ينقسم إلى";center.rect={x:560,y:205,width:480,height:150,rotation:0};center.background="#FFFFFF";
    const items=card.items?.length?card.items:[card.body||""];const layout=branchLayout(items.length);
    center.rect=layout.center;
    const children=items.map((item,index)=>{const c=makeCardElement();c.title=`فرع ${index+1}`;c.body=item;c.rect=layout.children[index];return reveal(c,index+1);});
    slide.elements=[reveal(center,0),...children];slide.durationMs=Math.max(9000,items.length*1100+3500);return slide;
  }
  if(directed?.recipeId==="cards-grid"||directed?.recipeId==="cause-flow"||directed?.recipeId==="sequence-steps"){
    const items=card.items?.length?card.items:(card.body?[card.body]:[]),rects=gridRects(items.length,items.length<=3?3:2);
    const cards=items.map((item,index)=>{const c=makeCardElement();c.title=directed.recipeId==="sequence-steps"?`المرحلة ${index+1}`:directed.recipeId==="cause-flow"?(index===0?"البداية":index===items.length-1?"النتيجة":`عامل ${index+1}`):`نقطة ${index+1}`;c.body=item;c.rect=rects[index];return reveal(c,index+1);});
    slide.elements=[title,...cards];slide.durationMs=Math.max(9000,items.length*1100+3000);return slide;
  }
  if(directed?.recipeId==="points-media-split"){
    const items=card.items?.length?card.items:(card.body?[card.body]:[]),layout=splitMediaLayout(Math.min(6,items.length)),texts=items.slice(0,6).map((item,index)=>{const t=makeTextElement(item);t.name=`نقطة ${index+1}`;t.style.fontSize=30;t.style.fontWeight=600;t.rect=layout.contentRects[index];return reveal(t,index+1);});
    const frame=makeShapeElement();frame.name="مكان الوسيط المقترح";frame.rect=layout.mediaRect;frame.fill="#EEF3F8";frame.borderColor="#C8D5E3";frame.borderWidth=2;frame.borderRadius=30;frame.opacity=.72;
    const hint=makeTextElement(directed.mediaIntent.prompt);hint.name="إرشاد الوسيط";hint.rect=layout.mediaHintRect;hint.style.fontSize=22;hint.style.color="#68788D";hint.style.align="center";
    slide.elements=[title,...texts,reveal(frame,0),reveal(hint,0)];slide.durationMs=Math.max(9000,items.length*1000+3000);return slide;
  }
  if(directed?.recipeId==="points-stack"||directed?.recipeId==="summary-checklist"){
    const items=card.items?.length?card.items:(card.body?[card.body]:[]),rects=stackedRects(Math.min(7,items.length)),texts=items.slice(0,7).map((item,index)=>{const t=makeTextElement(`${directed.recipeId==="summary-checklist"?"✓":"•"} ${item}`);t.name=`نقطة ${index+1}`;t.style.fontSize=32;t.style.fontWeight=600;t.rect=rects[index];return reveal(t,index+1);});
    slide.elements=[title,...texts];slide.durationMs=Math.max(9000,items.length*1000+2600);return slide;
  }
  if(directed?.recipeId==="question-reveal"){
    const q=makeQuestionElement();q.question=card.title;q.choices=card.choices?.length?card.choices:["اختيار أول","اختيار ثان"];
    if(card.answer){const normalized=card.answer.trim();const found=q.choices.findIndex(choice=>choice.trim()===normalized);q.correctIndex=found>=0?found:0;}
    q.explanation="";q.showAnswer=false;q.rect={x:150,y:165,width:1300,height:500,rotation:0};
    const answer=makeNoteElement();answer.name="الإجابة والتفسير";answer.variant="success";answer.text=[card.answer?`الإجابة: ${card.answer}`:"",card.explanation].filter(Boolean).join("\n")||"أضف الإجابة والتفسير";answer.rect={x:250,y:690,width:1100,height:125,rotation:0};
    slide.elements=[reveal(q,0),reveal(answer,1)];slide.durationMs=10000;return slide;
  }
  if (card.type === "bullets" || card.type === "sequence" || card.type === "summary") {
    const list = makeBulletListElement(); list.items = card.items?.length ? [...card.items] : ["أضف نقطة"]; list.bulletStyle = card.type === "sequence" ? "number" : card.type === "summary" ? "check" : "disc"; list.rect={x:160,y:215,width:1280,height:520,rotation:0};
    slide.elements=[title,decorate(list,source,1)];
  } else if (card.type === "question") {
    const q=makeQuestionElement();q.question=card.title;q.choices=card.choices?.length?card.choices:["اختيار أول","اختيار ثان"];
    if(card.answer){const normalized=card.answer.trim();const found=q.choices.findIndex((choice)=>choice.trim()===normalized);q.correctIndex=found>=0?found:0;}
    q.explanation=card.explanation||card.answer||"راجع الإجابة وأضف تفسيرًا إن لزم.";q.showAnswer=!!(card.answer||card.explanation);q.rect={x:140,y:175,width:1320,height:610,rotation:0};
    slide.elements=[decorate(q,source,0)];
  } else if (card.type === "reading") {
    const r=makeReadingElement();r.title=card.title;r.passage=card.body||"";r.rect={x:150,y:175,width:1300,height:590,rotation:0};
    slide.elements=[decorate(r,source,0)];
  } else if (card.type === "note") {
    const n=makeNoteElement();n.text=card.body||card.items?.join("\n")||card.title;n.variant="accent";n.rect={x:240,y:280,width:1120,height:260,rotation:0};
    slide.elements=[title,decorate(n,source,1)];
  } else if (card.type === "comparison") {
    const c=makeComparisonElement();c.leftTitle=card.leftTitle||"الجانب الأول";c.rightTitle=card.rightTitle||"الجانب الثاني";c.leftItems=card.leftItems?.length?card.leftItems:["نقطة"];c.rightItems=card.rightItems?.length?card.rightItems:["نقطة"];c.rect={x:120,y:190,width:1360,height:580,rotation:0};
    slide.elements=[title,decorate(c,source,1)];
  } else {
    const body=card.body||card.items?.join("\n")||"";
    const bodyElement = body.length > 360 ? makeReadingElement() : makeCardElement();
    if (bodyElement.type === "reading") { bodyElement.title=card.title;bodyElement.passage=body;bodyElement.rect={x:150,y:185,width:1300,height:580,rotation:0}; slide.elements=[decorate(bodyElement,source,0)]; }
    else { bodyElement.title=card.semantic==="definition"?"تعريف":"الفكرة";bodyElement.body=body;bodyElement.rect={x:180,y:230,width:1240,height:440,rotation:0};slide.elements=[title,decorate(bodyElement,source,1)]; }
  }
  return slide;
}

export function buildLessonCommands(blueprint: LessonBlueprint, storyboard: LessonStoryboard, insertIndex: number): {command: StudioCommand; slideIds: string[]} {
  const slides = storyboard.cards.map((card) => slideFromStoryboardCard(blueprint, card));
  const commands: StudioAtomicCommand[] = slides.map((slide, index) => ({ type: "slide.add", slide, index: insertIndex + index }));
  commands.push({ type: "project.addSection", section: { id: makeId("section"), name: storyboard.title, slideIds: slides.map((slide) => slide.id) } });
  return { command: { type: "batch", commands }, slideIds: slides.map((slide) => slide.id) };
}
