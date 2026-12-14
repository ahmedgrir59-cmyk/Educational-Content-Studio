import { createLessonStoryboard, type ContentBlock, type LessonBlueprint, type LessonPlanOptions, type LessonStoryboard, type StoryboardCard } from "./contentIntelligence.js";

export type VisualDiversity = "low" | "balanced" | "high";
export type InteractionPreference = "mostly-static" | "guided-clicks" | "progressive";
export type MediaPreference = "balanced" | "visual-first" | "text-first";
export type VisualRecipeId =
  | "cover-focus"
  | "explanation-focus"
  | "points-stack"
  | "points-media-split"
  | "cards-grid"
  | "branch-map"
  | "cause-flow"
  | "comparison-dual"
  | "sequence-steps"
  | "reading-focus"
  | "question-reveal"
  | "summary-checklist";

export type MediaIntentKind = "none" | "image" | "map" | "portrait" | "diagram" | "video";
export type PrimaryFocus = "title" | "content" | "media" | "question" | "relationship";
export type RevealStrategy = "static" | "progressive" | "grouped" | "answer-on-click";

export type LessonDirectorOptions = LessonPlanOptions & {
  visualDiversity?: VisualDiversity;
  interactionPreference?: InteractionPreference;
  mediaPreference?: MediaPreference;
};

export type DirectedCardPlan = {
  recipeId: VisualRecipeId;
  recipeLabel: string;
  composition: string;
  primaryFocus: PrimaryFocus;
  revealStrategy: RevealStrategy;
  revealGroups: number[][];
  mediaIntent: { kind: MediaIntentKind; role: "hero" | "support" | "none"; prompt: string };
  rationale: string;
  qualityWarnings: string[];
};

export type CoverageEntry = {
  sourceBlockId: string;
  sourceText: string;
  kind: ContentBlock["kind"];
  mustKeep: boolean;
  storyboardCardIds: string[];
  status: "covered" | "uncovered" | "duplicate";
};

export type CoverageLedger = {
  entries: CoverageEntry[];
  covered: number;
  uncovered: number;
  duplicated: number;
  mustKeepUncovered: number;
  coveragePercent: number;
};

export type DirectedLessonStoryboard = LessonStoryboard & {
  director: {
    version: 2;
    options: Required<Pick<LessonDirectorOptions,"visualDiversity"|"interactionPreference"|"mediaPreference">>;
    coverage: CoverageLedger;
    recipeCounts: Record<string,number>;
    qualityWarnings: string[];
    brief?: string;
    briefUnderstood: string[];
  };
};

const RECIPE_LABELS: Record<VisualRecipeId,string> = {
  "cover-focus":"غلاف مركزي",
  "explanation-focus":"شرح مركز",
  "points-stack":"نقاط متدرجة",
  "points-media-split":"نقاط + مساحة بصرية",
  "cards-grid":"بطاقات مستقلة",
  "branch-map":"ينقسم إلى / تفريعات",
  "cause-flow":"سبب ← حدث ← نتيجة",
  "comparison-dual":"مقارنة ثنائية",
  "sequence-steps":"مراحل / خطوات",
  "reading-focus":"شرح نصي هادئ",
  "question-reveal":"سؤال ثم إجابة",
  "summary-checklist":"خلاصة مركزة",
};

function normalizedArabic(text:string){
  return text.replace(/[ـًٌٍَُِّْ]/g,"").toLowerCase();
}

function allBlocks(blueprint:LessonBlueprint){
  return [...(blueprint.titleBlock?[blueprint.titleBlock]:[]),...blueprint.orphanBlocks,...blueprint.sections.flatMap(section=>section.blocks)];
}

function cardText(card:StoryboardCard){
  return [card.title,card.body,...(card.items??[]),...(card.leftItems??[]),...(card.rightItems??[]),...(card.choices??[])].filter(Boolean).join(" ");
}

function mediaIntent(card:StoryboardCard, preference:MediaPreference):DirectedCardPlan["mediaIntent"]{
  const text=normalizedArabic(cardText(card));
  if(preference==="text-first" || card.type==="question" || card.type==="reading" || card.type==="comparison")return {kind:"none",role:"none",prompt:"لا يحتاج وسيطًا إلزاميًا؛ الوضوح النصي هو الأساس."};
  if(/خريط|موقع|حدود|طريق|نهر|بحر|قاره|اقليم|مدينة|مدينه/.test(text))return {kind:"map",role:"hero",prompt:"خريطة تعليمية واضحة تخدم المكان أو المسار المذكور في المحتوى."};
  if(/ملك|شخص|قائد|عالم|مؤرخ|رئيس|شخصية|شخصيه/.test(text))return {kind:"portrait",role:preference==="visual-first"?"hero":"support",prompt:"صورة/بورتريه للشخصية الأساسية المذكورة مع الحفاظ على وضوح النص."};
  if(/ينقسم|يتفرع|انواع|أنواع|مكونات|يتكون|علاق/.test(text))return {kind:"diagram",role:"hero",prompt:"مخطط بصري يوضح العلاقة أو التفريعات بدل صورة زخرفية."};
  if(/حرك|معركة|معركه|تجربة|تجربه|عملية|عمليه|تطور سريع/.test(text)&&preference==="visual-first")return {kind:"video",role:"support",prompt:"فيديو قصير يخدم الحدث أو العملية ولا يطغى على الشرح."};
  return {kind:"image",role:preference==="visual-first"?"hero":"support",prompt:"صورة تعليمية مرتبطة مباشرة بفكرة الشريحة، لا مجرد عنصر زخرفي."};
}

function revealFor(card:StoryboardCard, preference:InteractionPreference):{strategy:RevealStrategy;groups:number[][]}{
  const count=Math.max(card.items?.length??0,card.choices?.length??0,(card.leftItems?.length??0)+(card.rightItems?.length??0));
  if(card.type==="cover"||preference==="mostly-static")return {strategy:"static",groups:[]};
  if(card.type==="question")return {strategy:"answer-on-click",groups:[[0],[1]]};
  if(count<=1)return {strategy:preference==="progressive"?"progressive":"static",groups:count?[[0]]:[]};
  if(preference==="progressive")return {strategy:"progressive",groups:Array.from({length:count},(_,i)=>[i])};
  const groups:number[][]=[];for(let i=0;i<count;i+=2)groups.push([i,...(i+1<count?[i+1]:[])]);
  return {strategy:"grouped",groups};
}

function candidateRecipes(card:StoryboardCard, media:DirectedCardPlan["mediaIntent"]):VisualRecipeId[]{
  const text=normalizedArabic(cardText(card));
  if(card.type==="cover")return ["cover-focus"];
  if(card.type==="question")return ["question-reveal"];
  if(card.type==="comparison"||card.semantic==="comparison")return ["comparison-dual"];
  if(card.type==="sequence"||card.semantic==="sequence")return ["sequence-steps","cards-grid"];
  if(card.type==="summary"||card.semantic==="summary")return ["summary-checklist","cards-grid"];
  if(card.type==="reading")return ["reading-focus","explanation-focus"];
  if(/ينقسم|يتفرع|انواع|أنواع|اقسام|أقسام|يتكون من|مكونات/.test(text)&&(card.items?.length??0)>=2)return ["branch-map","cards-grid","points-stack"];
  if((card.semantic==="causes"||card.semantic==="results")&&(card.items?.length??0)>=2)return ["cause-flow","cards-grid","points-stack"];
  if(card.type==="bullets"){
    if(media.role!=="none")return ["points-media-split","cards-grid","points-stack"];
    return ["points-stack","cards-grid"];
  }
  if(media.role==="hero")return ["points-media-split","explanation-focus"];
  return ["explanation-focus","reading-focus"];
}

function chooseRecipe(candidates:VisualRecipeId[], counts:Map<VisualRecipeId,number>, previous:VisualRecipeId|undefined, diversity:VisualDiversity){
  if(candidates.length===1)return candidates[0];
  const repetitionPenalty=diversity==="high"?8:diversity==="balanced"?4:1;
  const usagePenalty=diversity==="high"?2.2:diversity==="balanced"?1.2:.35;
  return [...candidates].sort((a,b)=>{
    const score=(id:VisualRecipeId)=>-(counts.get(id)??0)*usagePenalty-(id===previous?repetitionPenalty:0)+(candidates.length-candidates.indexOf(id))*.25;
    return score(b)-score(a);
  })[0];
}

function qualityWarnings(card:StoryboardCard, recipe:VisualRecipeId){
  const warnings:string[]=[];
  const items=card.items?.length??0;
  const bodyLength=card.body?.length??0;
  if(items>7)warnings.push("عدد العناصر مرتفع؛ يفضّل تقسيم الشريحة أو تجميعها إلى وحدات شرح.");
  if(bodyLength>650)warnings.push("النص طويل بصريًا؛ راجع تقسيمه قبل البناء النهائي.");
  if(recipe==="branch-map"&&items>5)warnings.push("التفريعات أكثر من خمسة؛ قد تكون البطاقات أو التقسيم إلى شريحتين أوضح.");
  if(recipe==="cards-grid"&&items>6)warnings.push("عدد البطاقات كبير على مشهد واحد.");
  return warnings;
}

function makeCoverage(blueprint:LessonBlueprint,cards:StoryboardCard[]):CoverageLedger{
  const byBlock=new Map<string,string[]>();
  for(const card of cards)for(const id of card.sourceBlockIds){const list=byBlock.get(id)??[];list.push(card.id);byBlock.set(id,list);}
  const entries=allBlocks(blueprint).map(block=>{
    const cardIds=byBlock.get(block.id)??[];
    const status:CoverageEntry["status"]=cardIds.length===0?"uncovered":cardIds.length===1?"covered":"duplicate";
    return {sourceBlockId:block.id,sourceText:block.sourceText,kind:block.kind,mustKeep:block.mustKeep,storyboardCardIds:cardIds,status};
  });
  const covered=entries.filter(entry=>entry.status!=="uncovered").length,uncovered=entries.length-covered,duplicated=entries.filter(entry=>entry.status==="duplicate").length,mustKeepUncovered=entries.filter(entry=>entry.mustKeep&&entry.status==="uncovered").length;
  return {entries,covered,uncovered,duplicated,mustKeepUncovered,coveragePercent:entries.length?Math.round(covered/entries.length*100):100};
}

export function resolveLessonDirectorBrief(options:LessonDirectorOptions,brief:string):{options:LessonDirectorOptions;understood:string[]}{
  const next:{[K in keyof LessonDirectorOptions]?:LessonDirectorOptions[K]}={...options},understood:string[]=[],t=normalizedArabic(brief);
  if(/كل (?:نقطه|نقطة|عنصر).*(?:ضغط|كليك)|واحده واحده|واحدة واحدة/.test(t)){next.interactionPreference="progressive";understood.push("كل نقطة تظهر تدريجيًا بضغطة مستقلة");}
  else if(/كليكات قليله|كليكات قليلة|ضغطات قليله|ضغطات قليلة|من غير كليكات كتير/.test(t)){next.interactionPreference="mostly-static";understood.push("تقليل عدد الضغطات");}
  else if(/بالضغط|بالكليك|تدريجي/.test(t)){next.interactionPreference="guided-clicks";understood.push("تقسيم الشرح إلى وحدات تظهر بالضغط");}
  if(/تنوع(?: بصري)? (?:كبير|عالي)|اشكال مختلفه|أشكال مختلفة|متنوع جدا|متنوع جدًا/.test(t)){next.visualDiversity="high";understood.push("تنوع بصري مرتفع بدون تكرار قريب");}
  else if(/تنوع قليل|هادي|هادئ|متناسق جدا|متناسق جدًا|نفس الروح/.test(t)){next.visualDiversity="low";understood.push("تنوع بصري هادئ ومتناسق");}
  if(/بصري|صور (?:اكتر|أكتر|كثير)|الصوره مهمه|الصورة مهمة|خرايط|خرائط|وسائط/.test(t)){next.mediaPreference="visual-first";understood.push("إعطاء الوسائط مساحة بصرية أكبر");}
  else if(/النص اهم|النص أهم|شرح نصي|كلام اكتر|كلام أكتر/.test(t)){next.mediaPreference="text-first";understood.push("إعطاء النص والشرح الأولوية");}
  if(/تفصيلي|بالتفصيل|شرائح اكتر|شرائح أكتر/.test(t)){next.density="detailed";understood.push("تقسيم تفصيلي إلى شرائح أكثر");}
  else if(/مختصر|موجز|شرائح اقل|شرائح أقل/.test(t)){next.density="compact";understood.push("تقليل عدد الشرائح مع الحفاظ على المصدر");}
  if(/تاريخي|تاريخ/.test(t)){next.style="history";understood.push("طابع شرح تاريخي/بصري");}
  else if(/اسئله|أسئلة|تدريب/.test(t)){next.style="questions";understood.push("رفع أولوية الأسئلة والتدريب");}
  else if(/قراءه|قراءة|استيعاب/.test(t)){next.style="reading";understood.push("طابع قراءة واستيعاب");}
  return {options:next as LessonDirectorOptions,understood};
}

export function directLessonStoryboard(blueprint:LessonBlueprint,options:LessonDirectorOptions,brief=""):DirectedLessonStoryboard{
  const resolved=resolveLessonDirectorBrief(options,brief);options=resolved.options;
  const visualDiversity=options.visualDiversity??"balanced";
  const interactionPreference=options.interactionPreference??"guided-clicks";
  const mediaPreference=options.mediaPreference??"balanced";
  const base=createLessonStoryboard(blueprint,options);
  const counts=new Map<VisualRecipeId,number>();let previous:VisualRecipeId|undefined;
  const cards=base.cards.map(card=>{
    const media=mediaIntent(card,mediaPreference),reveal=revealFor(card,interactionPreference);
    const candidates=candidateRecipes(card,media),recipeId=chooseRecipe(candidates,counts,previous,visualDiversity);
    counts.set(recipeId,(counts.get(recipeId)??0)+1);previous=recipeId;
    const plan:DirectedCardPlan={recipeId,recipeLabel:RECIPE_LABELS[recipeId],composition:recipeId.replace(/-/g," "),primaryFocus:recipeId.includes("media")?"media":recipeId==="question-reveal"?"question":recipeId==="branch-map"||recipeId==="cause-flow"||recipeId==="comparison-dual"?"relationship":card.type==="cover"?"title":"content",revealStrategy:reveal.strategy,revealGroups:reveal.groups,mediaIntent:media,rationale:`اختير «${RECIPE_LABELS[recipeId]}» لأن نوع المحتوى ${card.semantic} مع أولوية ${media.role==="hero"?"بصرية":"وضوح المحتوى"}.`,qualityWarnings:qualityWarnings(card,recipeId)};
    return Object.assign({},card,{director:plan});
  });
  const coverage=makeCoverage(blueprint,cards);
  const directorWarnings=[...cards.flatMap(card=>card.director?.qualityWarnings??[])];
  if(coverage.mustKeepUncovered)directorWarnings.unshift(`يوجد ${coverage.mustKeepUncovered} جزء Must Keep غير مغطى — البناء يجب أن يتوقف حتى مراجعته.`);
  if(coverage.uncovered)directorWarnings.push(`Coverage: يوجد ${coverage.uncovered} جزء من المصدر لم يرتبط بأي شريحة.`);
  if(coverage.duplicated)directorWarnings.push(`Coverage: يوجد ${coverage.duplicated} جزء مرتبط بأكثر من شريحة؛ راجع التكرار المقصود.`);
  const recipeCounts=Object.fromEntries([...counts.entries()]);
  return Object.assign({},base,{cards,warnings:[...new Set([...base.warnings,...directorWarnings])],director:{version:2 as const,options:{visualDiversity,interactionPreference,mediaPreference},coverage,recipeCounts,qualityWarnings:[...new Set(directorWarnings)],brief:brief.trim()||undefined,briefUnderstood:resolved.understood}});
}

export function recomputeCoverage(blueprint:LessonBlueprint,storyboard:LessonStoryboard):CoverageLedger{
  return makeCoverage(blueprint,storyboard.cards);
}

export function recipeLabel(id:string){return RECIPE_LABELS[id as VisualRecipeId]??id;}
