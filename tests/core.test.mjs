import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeProject, makeSlide, makeTextElement } from "../dist/src/core/factory.js";
import { applyCommand } from "../dist/src/core/reducer.js";

function project() { return makeProject("Test"); }

test("slide add, move, duplicate and delete remain command-driven", () => {
  let p = project();
  const second = makeSlide("Second");
  p = applyCommand(p,{type:"slide.add",slide:second});
  assert.equal(p.slides.length,2);
  p = applyCommand(p,{type:"slide.move",slideId:second.id,toIndex:0});
  assert.equal(p.slides[0].id,second.id);
  p = applyCommand(p,{type:"slide.duplicate",slideId:second.id,newSlideId:"dup"});
  assert.equal(p.slides.length,3);
  assert.equal(p.slides[1].id,"dup");
  p = applyCommand(p,{type:"slide.delete",slideId:"dup"});
  assert.equal(p.slides.length,2);
});

test("element position, size and typography mutate through commands", () => {
  let p = project();
  const slideId=p.slides[0].id;
  const text=makeTextElement("Hello");
  p=applyCommand(p,{type:"element.add",slideId,element:text});
  p=applyCommand(p,{type:"element.move",slideId,elementId:text.id,x:333,y:222});
  p=applyCommand(p,{type:"element.resize",slideId,elementId:text.id,width:777,height:111});
  p=applyCommand(p,{type:"text.setFontSize",slideId,elementId:text.id,fontSize:64});
  const e=p.slides[0].elements.find(e=>e.id===text.id);
  assert.equal(e.rect.x,333);
  assert.equal(e.rect.width,777);
  assert.equal(e.style.fontSize,64);
});

import { ProjectStore } from "../dist/src/core/store.js";

test("ProjectStore undo/redo preserves command history", () => {
  const initial = project();
  const store = new ProjectStore(initial);
  const slideId = store.get().slides[0].id;
  const text = makeTextElement("Undo");
  store.dispatch({type:"element.add",slideId,element:text});
  assert.equal(store.get().slides[0].elements.length,2);
  store.undo();
  assert.equal(store.get().slides[0].elements.length,1);
  store.redo();
  assert.equal(store.get().slides[0].elements.length,2);
});

test("continuous move collapses to a single undo checkpoint", () => {
  const store = new ProjectStore(project());
  const slideId = store.get().slides[0].id;
  const elementId = store.get().slides[0].elements[0].id;
  const before = store.get().slides[0].elements[0].rect.x;
  store.beginContinuous();
  store.dispatchContinuous({type:"element.move",slideId,elementId,x:500,y:200});
  store.dispatchContinuous({type:"element.move",slideId,elementId,x:700,y:200});
  assert.equal(store.get().slides[0].elements[0].rect.x,700);
  store.undo();
  assert.equal(store.get().slides[0].elements[0].rect.x,before);
});

import { snapMovingRect } from "../dist/src/core/geometry.js";

test("snapMovingRect aligns to canvas center without mutating project state", () => {
  const result = snapMovingRect(
    {x: 695, y: 246, width: 210, height: 120},
    {width: 1600, height: 900, aspectRatio: "16:9"},
    [],
    10,
  );
  assert.equal(result.x, 695);
  assert.equal(result.x + 105, 800);
  assert.ok(result.guides.some((guide) => guide.axis === "x" && guide.value === 800));
});

test("snapMovingRect aligns edges with another element", () => {
  const other = makeTextElement("Other");
  other.rect = {x: 400, y: 200, width: 300, height: 100, rotation: 0};
  const result = snapMovingRect(
    {x: 392, y: 500, width: 200, height: 100},
    {width: 1600, height: 900, aspectRatio: "16:9"},
    [other],
    10,
  );
  assert.equal(result.x, 400);
  assert.ok(result.guides.some((guide) => guide.axis === "x" && guide.value === 400));
});

import { makeAudioElement, makeImageElement, makeVideoElement } from "../dist/src/core/factory.js";
import { mergeProjectsAsNew, materializePortableSlide, portableSlide } from "../dist/src/core/projectOps.js";

test("batch command is one logical undo checkpoint", () => {
  const store = new ProjectStore(project());
  const originalCount = store.get().slides.length;
  const a = makeSlide("A");
  const b = makeSlide("B");
  store.dispatch({type:"batch",commands:[
    {type:"slide.add",slide:a},
    {type:"slide.add",slide:b},
  ]});
  assert.equal(store.get().slides.length, originalCount + 2);
  store.undo();
  assert.equal(store.get().slides.length, originalCount);
});

test("portable slide remaps slide, element and asset ids safely", () => {
  let p = project();
  const slideId = p.slides[0].id;
  const asset = {id:"asset-source",kind:"image",fileName:"x.png",dataUrl:"data:image/png;base64,AA=="};
  p = applyCommand(p,{type:"asset.add",asset});
  const image = makeImageElement(asset.id,320,200);
  p = applyCommand(p,{type:"element.add",slideId,element:image});
  const payload = portableSlide(p,slideId);
  const copy = materializePortableSlide(payload);
  assert.notEqual(copy.slide.id,slideId);
  assert.notEqual(copy.slide.elements.find(e=>e.type==="image").id,image.id);
  assert.notEqual(copy.assets[0].id,asset.id);
  assert.equal(copy.slide.elements.find(e=>e.type==="image").assetId,copy.assets[0].id);
});

test("mergeProjectsAsNew preserves requested project and slide order", () => {
  const p1 = project();
  p1.title = "One";
  const p1b = makeSlide("One-B");
  p1.slides.push(p1b);
  const p2 = project();
  p2.title = "Two";
  const merged = mergeProjectsAsNew([
    {project:p2,slideIds:[p2.slides[0].id]},
    {project:p1,slideIds:[p1b.id,p1.slides[0].id]},
  ],"Merged");
  assert.equal(merged.title,"Merged");
  assert.deepEqual(merged.slides.map(s=>s.name),["الغلاف — نسخة","One-B — نسخة","الغلاف — نسخة"]);
  assert.equal(merged.slides.length,3);
});


test("video and audio settings remain command-driven", () => {
  let p = project();
  const slideId = p.slides[0].id;
  const video = makeVideoElement("video-asset");
  const audio = makeAudioElement("audio-asset");
  p = applyCommand(p,{type:"element.add",slideId,element:video});
  p = applyCommand(p,{type:"element.add",slideId,element:audio});
  p = applyCommand(p,{type:"video.setAutoplay",slideId,elementId:video.id,autoplay:true});
  p = applyCommand(p,{type:"video.setStartAt",slideId,elementId:video.id,startAt:4.5});
  p = applyCommand(p,{type:"video.setVolume",slideId,elementId:video.id,volume:0.35});
  p = applyCommand(p,{type:"audio.setLoop",slideId,elementId:audio.id,loop:true});
  p = applyCommand(p,{type:"audio.setEndAt",slideId,elementId:audio.id,endAt:9});
  const v = p.slides[0].elements.find(e=>e.id===video.id);
  const a = p.slides[0].elements.find(e=>e.id===audio.id);
  assert.equal(v.autoplay,true);
  assert.equal(v.startAt,4.5);
  assert.equal(v.volume,0.35);
  assert.equal(a.loop,true);
  assert.equal(a.endAt,9);
});

test("voice-over and media backgrounds are preserved in portable slides", () => {
  let p = project();
  const slideId = p.slides[0].id;
  const bg={id:"bg-video",kind:"video",fileName:"bg.mp4",dataUrl:"data:video/mp4;base64,AA=="};
  const voice={id:"voice-audio",kind:"audio",fileName:"voice.mp3",dataUrl:"data:audio/mpeg;base64,AA=="};
  p=applyCommand(p,{type:"asset.add",asset:bg});
  p=applyCommand(p,{type:"asset.add",asset:voice});
  p=applyCommand(p,{type:"slide.setBackground",slideId,background:{type:"video",assetId:bg.id}});
  p=applyCommand(p,{type:"slide.setVoiceOver",slideId,voiceOver:{assetId:voice.id,autoplay:true,loop:false,startAt:1.2,volume:0.8}});
  const payload=portableSlide(p,slideId);
  assert.equal(payload.assets.length,2);
  const materialized=materializePortableSlide(payload);
  assert.notEqual(materialized.slide.background.assetId,bg.id);
  assert.notEqual(materialized.slide.voiceOver.assetId,voice.id);
  assert.ok(materialized.assets.some(a=>a.id===materialized.slide.background.assetId));
  assert.ok(materialized.assets.some(a=>a.id===materialized.slide.voiceOver.assetId));
});

import { makeBulletListElement, makeQuestionElement, makeComparisonElement } from "../dist/src/core/factory.js";

test("dynamic bullet points add, edit and remove through commands", () => {
  let p = project();
  const slideId = p.slides[0].id;
  const list = makeBulletListElement();
  p = applyCommand(p,{type:"element.add",slideId,element:list});
  p = applyCommand(p,{type:"list.addItem",slideId,elementId:list.id,text:"نقطة رابعة"});
  p = applyCommand(p,{type:"list.updateItem",slideId,elementId:list.id,index:0,text:"بداية جديدة"});
  p = applyCommand(p,{type:"list.deleteItem",slideId,elementId:list.id,index:1});
  p = applyCommand(p,{type:"list.setBulletStyle",slideId,elementId:list.id,bulletStyle:"check"});
  const e = p.slides[0].elements.find(e=>e.id===list.id);
  assert.equal(e.items.length,3);
  assert.equal(e.items[0],"بداية جديدة");
  assert.equal(e.items.at(-1),"نقطة رابعة");
  assert.equal(e.bulletStyle,"check");
});

test("question choices remain structured and correct answer follows edits", () => {
  let p = project();
  const slideId = p.slides[0].id;
  const q = makeQuestionElement();
  p = applyCommand(p,{type:"element.add",slideId,element:q});
  p = applyCommand(p,{type:"question.addChoice",slideId,elementId:q.id,text:"اختيار خامس"});
  p = applyCommand(p,{type:"question.setCorrectIndex",slideId,elementId:q.id,correctIndex:4});
  p = applyCommand(p,{type:"question.updateChoice",slideId,elementId:q.id,index:4,text:"الإجابة الجديدة"});
  p = applyCommand(p,{type:"question.setExplanation",slideId,elementId:q.id,explanation:"تفسير واضح"});
  const e = p.slides[0].elements.find(e=>e.id===q.id);
  assert.equal(e.choices.length,5);
  assert.equal(e.correctIndex,4);
  assert.equal(e.choices[4],"الإجابة الجديدة");
  assert.equal(e.explanation,"تفسير واضح");
});

test("comparison rich element survives portable copy with structured columns", () => {
  let p = project();
  const slideId=p.slides[0].id;
  const c=makeComparisonElement();
  p=applyCommand(p,{type:"element.add",slideId,element:c});
  p=applyCommand(p,{type:"comparison.addItem",slideId,elementId:c.id,side:"right",text:"نقطة ثالثة"});
  const payload=portableSlide(p,slideId);
  const materialized=materializePortableSlide(payload);
  const copied=materialized.slide.elements.find(e=>e.type==="comparison");
  assert.ok(copied);
  assert.equal(copied.rightItems.length,3);
  assert.notEqual(copied.id,c.id);
});

test("element animation timing is stored through the command system", () => {
  let p = project();
  const slideId = p.slides[0].id;
  const element = makeTextElement("Animated");
  p = applyCommand(p,{type:"element.add",slideId,element});
  p = applyCommand(p,{type:"element.setAnimation",slideId,elementId:element.id,enabled:true,entrance:"slideUp",delayMs:1200,durationMs:650,revealOrder:2});
  const e = p.slides[0].elements.find(e=>e.id===element.id);
  assert.equal(e.animation.enabled,true);
  assert.equal(e.animation.entrance,"slideUp");
  assert.equal(e.animation.delayMs,1200);
  assert.equal(e.animation.durationMs,650);
  assert.equal(e.animation.revealOrder,2);
});

test("slide duration and transition remain command-driven and survive portable copy", () => {
  let p = project();
  const slideId=p.slides[0].id;
  p=applyCommand(p,{type:"slide.setDurationMs",slideId,durationMs:14500});
  p=applyCommand(p,{type:"slide.setTransition",slideId,transition:{type:"zoom",durationMs:420}});
  const payload=portableSlide(p,slideId);
  const copy=materializePortableSlide(payload);
  assert.equal(copy.slide.durationMs,14500);
  assert.equal(copy.slide.transition.type,"zoom");
  assert.equal(copy.slide.transition.durationMs,420);
});

test("media playback start on the slide is independent from clip in point", () => {
  let p=project();
  const slideId=p.slides[0].id;
  const video=makeVideoElement("video-asset");
  p=applyCommand(p,{type:"element.add",slideId,element:video});
  p=applyCommand(p,{type:"video.setStartAt",slideId,elementId:video.id,startAt:12});
  p=applyCommand(p,{type:"video.setTimelineStartMs",slideId,elementId:video.id,timelineStartMs:3400});
  const v=p.slides[0].elements.find(e=>e.id===video.id);
  assert.equal(v.startAt,12);
  assert.equal(v.timelineStartMs,3400);
});

import { buildSmartLayoutCommands } from "../dist/src/core/layouts.js";
import { createSlideFromTemplate, slideTemplates } from "../dist/src/core/templates.js";

test("smart layout returns command-driven geometry without changing content", () => {
  const p=project();
  const slide=p.slides[0];
  const second=makeTextElement("Second");
  slide.elements.push(second);
  const before=slide.elements.map(e=>({id:e.id,type:e.type}));
  const commands=buildSmartLayoutCommands(slide,p.canvas,"split");
  assert.ok(commands.length>=4);
  const next=applyCommand(p,{type:"batch",commands});
  assert.deepEqual(next.slides[0].elements.map(e=>({id:e.id,type:e.type})),before);
  assert.notDeepEqual(next.slides[0].elements.map(e=>e.rect),slide.elements.map(e=>e.rect));
});

test("all Phase 5 slide templates create ordinary editable slide objects", () => {
  assert.ok(slideTemplates.length>=6);
  for(const def of slideTemplates){
    const slide=createSlideFromTemplate(def.id);
    assert.ok(slide.elements.length>=2,def.id);
    assert.equal(slide.source.kind,"native");
    assert.ok(slide.elements.every(e=>typeof e.rect.x==="number"&&e.locked===false));
  }
});

test("question template keeps question data structured", () => {
  const slide=createSlideFromTemplate("question-focus");
  const q=slide.elements.find(e=>e.type==="question");
  assert.ok(q);
  assert.equal(q.choices.length,4);
  assert.equal(typeof q.correctIndex,"number");
});

import { extractHistorySteps } from "../dist/src/import/legacyStandalone.js";
test("history DNA step arrays are detected without needing DOM layout", () => {
  const html=`<script>const steps = [{"title":"A","main_lines":["x"],"explain":"y"},{"title":"B","main_lines":["z"]}];</script>`;
  const steps=extractHistorySteps(html);
  assert.equal(steps.length,2);
  assert.equal(steps[0].title,"A");
  assert.deepEqual(steps[1].main_lines,["z"]);
});

import { ZipArchive, normalizeZipPath, resolveZipPath } from "../dist/src/import/zipReader.js";

function tinyStoredZip(name,text){
  const enc=new TextEncoder(),n=enc.encode(name),d=enc.encode(text);
  const local=new Uint8Array(30+n.length+d.length);const lv=new DataView(local.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(8,0,true);lv.setUint32(18,d.length,true);lv.setUint32(22,d.length,true);lv.setUint16(26,n.length,true);local.set(n,30);local.set(d,30+n.length);
  const central=new Uint8Array(46+n.length);const cv=new DataView(central.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(10,0,true);cv.setUint32(20,d.length,true);cv.setUint32(24,d.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,0,true);central.set(n,46);
  const eocd=new Uint8Array(22);const ev=new DataView(eocd.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,1,true);ev.setUint16(10,1,true);ev.setUint32(12,central.length,true);ev.setUint32(16,local.length,true);
  const out=new Uint8Array(local.length+central.length+eocd.length);out.set(local);out.set(central,local.length);out.set(eocd,local.length+central.length);return out.buffer;
}

test("Phase 6 ZIP reader opens UTF-8 stored package entries", async()=>{
  const archive=ZipArchive.fromArrayBuffer(tinyStoredZip("modules/01_مقدمة/index.html","<h1>مرحبا</h1>"));
  assert.equal(archive.list().length,1);
  assert.equal(await archive.text("modules/01_مقدمة/index.html"),"<h1>مرحبا</h1>");
});

test("Phase 6 ZIP paths resolve module-local and shared assets safely",()=>{
  assert.equal(normalizeZipPath("root/modules/01/../02/assets/a.png"),"root/modules/02/assets/a.png");
  assert.equal(resolveZipPath("root/modules/02/index.html","../../assets/scene.png"),"root/assets/scene.png");
  assert.equal(resolveZipPath("root/modules/02/index.html","assets/local.png"),"root/modules/02/assets/local.png");
});

test("v1.15.5 browser ZIP rejects traversal entry names",()=>{
  assert.throws(()=>ZipArchive.fromArrayBuffer(tinyStoredZip("../escape.txt","x")),/مسار غير آمن/);
});

test("v1.15.5 browser ZIP verifies extracted size against central directory",async()=>{
  const buf=tinyStoredZip("safe.txt","x");
  const bytes=new Uint8Array(buf.slice(0));const view=new DataView(bytes.buffer);
  const localNameLen=view.getUint16(26,true);const localLen=30+localNameLen+1;
  view.setUint32(localLen+24,2,true); // Central Directory advertises 2 bytes, stored payload is 1.
  const archive=ZipArchive.fromArrayBuffer(bytes.buffer);
  await assert.rejects(()=>archive.read("safe.txt"),/حجم الملف بعد فك الضغط/);
});

import { fidelityGrade, scoreFidelity } from "../dist/src/import/fidelity.js";

test("Phase 7 fidelity scoring distinguishes strong static DNA from dynamic reconstruction",()=>{
  const strong=scoreFidelity({structured:true,hasTitle:true,hasTheme:true,hasMedia:true,hasKnownLayout:true});
  const dynamic=scoreFidelity({structured:true,hasTitle:true,hasTheme:true,hasMedia:true,hasKnownLayout:true,dynamicState:true});
  assert.equal(strong,100);
  assert.equal(fidelityGrade(strong),"HIGH");
  assert.equal(dynamic,75);
  assert.equal(fidelityGrade(dynamic),"MEDIUM");
});

test("Phase 7 fidelity/reference metadata survives portable slide materialization",()=>{
  const p=project();
  const slide=p.slides[0];
  slide.source={kind:"legacy-html",origin:"legacy.html",legacyScreenId:"7",fidelity:{score:88,grade:"HIGH",matchedSignals:["title","theme"],warnings:[],reference:{kind:"html",label:"Legacy",html:"<!doctype html><p>legacy</p>"}}};
  const copy=materializePortableSlide(portableSlide(p,slide.id)).slide;
  assert.equal(copy.source.fidelity.score,88);
  assert.equal(copy.source.fidelity.reference.kind,"html");
  assert.match(copy.source.fidelity.reference.html,/legacy/);
});

import { alignCommands, distributeCommands, groupCommands, ungroupCommands } from "../dist/src/core/editorOps.js";

test("Phase 8 grouping persists through command-driven project state",()=>{
  let p=project();const slide=p.slides[0];const a=slide.elements[0];const b=makeTextElement("B");slide.elements.push(b);
  p=applyCommand(p,{type:"batch",commands:groupCommands(slide,[a.id,b.id],"group-1")});
  assert.equal(p.slides[0].elements.find(e=>e.id===a.id).groupId,"group-1");
  assert.equal(p.slides[0].elements.find(e=>e.id===b.id).groupId,"group-1");
  p=applyCommand(p,{type:"batch",commands:ungroupCommands(p.slides[0],[a.id])});
  assert.equal(p.slides[0].elements.find(e=>e.id===a.id).groupId,undefined);
  assert.equal(p.slides[0].elements.find(e=>e.id===b.id).groupId,undefined);
});

test("Phase 8 align commands align multiple selected elements without changing size",()=>{
  let p=project();const slide=p.slides[0];const a=slide.elements[0];a.rect={x:100,y:100,width:200,height:100,rotation:0};const b=makeTextElement("B");b.rect={x:500,y:250,width:300,height:120,rotation:0};slide.elements.push(b);
  const widths=slide.elements.map(e=>e.rect.width);
  p=applyCommand(p,{type:"batch",commands:alignCommands(slide,[a.id,b.id],"centerX")});
  const [na,nb]=p.slides[0].elements;
  assert.equal(na.rect.x+na.rect.width/2,nb.rect.x+nb.rect.width/2);
  assert.deepEqual(p.slides[0].elements.map(e=>e.rect.width),widths);
});

test("Phase 8 distribute commands create even center spacing",()=>{
  let p=project();const slide=p.slides[0];slide.elements=[];
  for(const x of [100,420,1000]){const e=makeTextElement(String(x));e.rect={x,y:100,width:100,height:80,rotation:0};slide.elements.push(e);}
  p=applyCommand(p,{type:"batch",commands:distributeCommands(slide,slide.elements.map(e=>e.id),"horizontal")});
  const centers=p.slides[0].elements.sort((a,b)=>a.rect.x-b.rect.x).map(e=>e.rect.x+e.rect.width/2);
  assert.equal(centers[1]-centers[0],centers[2]-centers[1]);
});

import { analyzeLessonContent, createLessonStoryboard, buildLessonCommands } from "../dist/src/core/contentIntelligence.js";

test("content intelligence recognizes Arabic lesson structure", () => {
  const source=`الدرس الثالث: بناء الدولة\n\nأولًا: أسباب الضعف\n- ضعف الحكام\n- كثرة النزاعات\n\nثانيًا: النتائج\n1. تراجع الاستقرار\n2. ضعف الإدارة\n\nسؤال: ما نتيجة كثرة النزاعات؟\nأ. زيادة الاستقرار\nب. ضعف الدولة\nالإجابة: ضعف الدولة`;
  const blueprint=analyzeLessonContent(source,"exact");
  assert.match(blueprint.title,/الدرس الثالث/);
  assert.equal(blueprint.sections.length,2);
  assert.equal(blueprint.stats.bullets,4);
  assert.equal(blueprint.stats.questions,1);
  assert.equal(blueprint.stats.choices,2);
  assert.ok(blueprint.confidence>=70);
});

test("lesson storyboard changes density without changing source blocks", () => {
  const source=`الدرس: اختبار الكثافة\nأولًا: الأفكار\n- واحد\n- اثنان\n- ثلاثة\n- أربعة\n- خمسة\n- ستة\n- سبعة`;
  const blueprint=analyzeLessonContent(source,"exact");
  const compact=createLessonStoryboard(blueprint,{density:"compact",style:"auto",sourcePolicy:"exact"});
  const detailed=createLessonStoryboard(blueprint,{density:"detailed",style:"auto",sourcePolicy:"exact"});
  assert.ok(detailed.cards.length>compact.cards.length);
  assert.equal(compact.cards[0].type,"cover");
  const compactIds=new Set(compact.cards.flatMap(card=>card.sourceBlockIds));
  const detailedIds=new Set(detailed.cards.flatMap(card=>card.sourceBlockIds));
  assert.deepEqual([...compactIds].sort(),[...detailedIds].sort());
});

test("lesson builder produces command batch with provenance and section", () => {
  const blueprint=analyzeLessonContent(`الدرس: مصر الحديثة\nأولًا: الأسباب\n- سبب أول\n- سبب ثان`,"exact");
  const storyboard=createLessonStoryboard(blueprint,{density:"balanced",style:"history",sourcePolicy:"exact"});
  const built=buildLessonCommands(blueprint,storyboard,1);
  assert.equal(built.command.type,"batch");
  const p=applyCommand(project(),built.command);
  assert.equal(p.slides.length,1+storyboard.cards.length);
  assert.ok(p.sections.some(section=>section.slideIds.length===storyboard.cards.length));
  const generated=p.slides[1];
  assert.equal(generated.contentLink.blueprintId,blueprint.id);
  assert.ok(generated.elements.every(element=>element.contentSource?.generatedBy==="content-intelligence-v1"));
});

import { CURRENT_SCHEMA_VERSION, migrateProjectData, parseProjectText, serializeProject } from "../dist/src/core/projectFormat.js";
import { ENGINE_VERSION } from "../dist/src/core/version.js";
import { analyzeAssets, removeUnusedAssetCommands } from "../dist/src/core/assetManager.js";
import { runProjectHealthCheck } from "../dist/src/core/healthCheck.js";

test("Phase 10+ new projects use the current stable ECS schema contract",()=>{
  const p=project();
  assert.equal(p.format,"ecs-project");
  assert.equal(p.schemaVersion,CURRENT_SCHEMA_VERSION);
  assert.equal(p.metadata.engineVersion,ENGINE_VERSION);
});

test("Phase 10 migrates ECS schema v1 projects without dropping slides",()=>{
  const original=project();
  const legacy=structuredClone(original);
  delete legacy.format;
  legacy.schemaVersion=1;
  delete legacy.metadata.engineVersion;
  const result=migrateProjectData(legacy);
  assert.equal(result.migrated,true);
  assert.equal(result.fromVersion,1);
  assert.equal(result.project.schemaVersion,CURRENT_SCHEMA_VERSION);
  assert.equal(result.project.format,"ecs-project");
  assert.equal(result.project.slides.length,original.slides.length);
  assert.equal(result.project.metadata.migratedFromSchema,1);
});

test("Phase 10 project format rejects unknown future schemas explicitly",()=>{
  const future={...project(),schemaVersion:99};
  assert.throws(()=>migrateProjectData(future),/غير مدعوم/);
});

test("Phase 10 serialized projects round-trip through the migration boundary",()=>{
  const p=project();
  const parsed=parseProjectText(serializeProject(p));
  assert.equal(parsed.migrated,false);
  assert.equal(parsed.project.id,p.id);
  assert.equal(parsed.project.schemaVersion,CURRENT_SCHEMA_VERSION);
});

test("v1.15.5 serialization strips transient browser Blob URLs",()=>{
  const p=project();
  p.assets.push({id:"blob-asset",kind:"image",fileName:"a.png",mimeType:"image/png",embedded:true,dataUrl:"data:image/png;base64,AAAA",runtimeUrl:"blob:https://preview.invalid/temporary"});
  const text=serializeProject(p);
  assert.equal(text.includes("blob:https://preview.invalid/temporary"),false);
  assert.equal(text.includes("data:image/png;base64,AAAA"),true);
});

test("Phase 10 asset manager reports used, unused and missing references",()=>{
  let p=project();
  const slideId=p.slides[0].id;
  const used={id:"asset-used",kind:"image",fileName:"used.png",dataUrl:"data:image/png;base64,AA=="};
  const unused={id:"asset-unused",kind:"audio",fileName:"unused.mp3",dataUrl:"data:audio/mpeg;base64,AA=="};
  p=applyCommand(p,{type:"asset.add",asset:used});
  p=applyCommand(p,{type:"asset.add",asset:unused});
  p=applyCommand(p,{type:"element.add",slideId,element:makeImageElement(used.id)});
  p=applyCommand(p,{type:"element.add",slideId,element:makeVideoElement("missing-video")});
  const analysis=analyzeAssets(p);
  assert.equal(analysis.total,2);
  assert.equal(analysis.used,1);
  assert.equal(analysis.unused[0].id,"asset-unused");
  assert.equal(analysis.missingReferences[0].assetId,"missing-video");
});

test("Phase 10 unused asset cleanup is command-driven and undoable",()=>{
  const store=new ProjectStore(project());
  store.dispatch({type:"asset.add",asset:{id:"dead",kind:"image",fileName:"dead.png"}});
  const commands=removeUnusedAssetCommands(store.get());
  assert.equal(commands.length,1);
  store.dispatch({type:"batch",commands});
  assert.equal(store.get().assets.length,0);
  store.undo();
  assert.equal(store.get().assets.some(asset=>asset.id==="dead"),true);
});

test("Phase 10 health check detects broken media, overflow and timing problems",()=>{
  let p=project();
  const slide=p.slides[0];
  const q=makeQuestionElement();q.correctIndex=50;q.rect.x=1500;
  const video=makeVideoElement("missing");video.timelineStartMs=9000;video.startAt=0;video.endAt=4;
  slide.elements.push(q,video);
  const report=runProjectHealthCheck(p);
  assert.ok(report.errors>=2);
  assert.ok(report.warnings>=2);
  assert.ok(report.issues.some(issue=>issue.title==="Asset مفقود"));
  assert.ok(report.issues.some(issue=>issue.title==="عنصر خارج حدود الشريحة"));
  assert.ok(report.issues.some(issue=>issue.title==="Media أطول من الشريحة"));
  assert.ok(report.score<100);
});


import { clipDurationMs, normalizedEnvelopeGain, validateMediaEnvelope, waveformBars } from "../dist/src/core/mediaTimeline.js";

test("Phase 11 schema v2 migrates to v3 with non-destructive media defaults",()=>{
  const legacy=project();
  legacy.schemaVersion=2;
  legacy.metadata.engineVersion="1.2.0-phase10-hardening";
  const video=makeVideoElement("asset-v");
  delete video.fadeInMs; delete video.fadeOutMs; delete video.playbackRate;
  const audio=makeAudioElement("asset-a");
  delete audio.fadeInMs; delete audio.fadeOutMs; delete audio.trackRole; delete audio.duckUnderVoiceOver;
  legacy.slides[0].elements.push(video,audio);
  legacy.slides[0].voiceOver={assetId:"voice",autoplay:true,loop:false,startAt:0,volume:1};
  const result=migrateProjectData(legacy);
  assert.equal(result.project.schemaVersion,CURRENT_SCHEMA_VERSION);
  const migratedVideo=result.project.slides[0].elements.find(e=>e.type==="video");
  const migratedAudio=result.project.slides[0].elements.find(e=>e.type==="audio");
  assert.equal(migratedVideo.fadeInMs,0);
  assert.equal(migratedVideo.playbackRate,1);
  assert.equal(migratedAudio.trackRole,"generic");
  assert.equal(migratedAudio.duckUnderVoiceOver,false);
  assert.equal(result.project.slides[0].voiceOver.fadeOutMs,0);
});

test("Phase 11 media fades and audio roles are command-driven",()=>{
  let p=project(); const slide=p.slides[0];
  const video=makeVideoElement("v"); const audio=makeAudioElement("a");
  slide.elements.push(video,audio);
  p=applyCommand(p,{type:"batch",commands:[
    {type:"video.setFade",slideId:slide.id,elementId:video.id,fadeInMs:500,fadeOutMs:900},
    {type:"video.setPlaybackRate",slideId:slide.id,elementId:video.id,playbackRate:1.25},
    {type:"audio.setFade",slideId:slide.id,elementId:audio.id,fadeInMs:300,fadeOutMs:700},
    {type:"audio.setTrackRole",slideId:slide.id,elementId:audio.id,trackRole:"music"},
    {type:"audio.setDuckUnderVoiceOver",slideId:slide.id,elementId:audio.id,duckUnderVoiceOver:true}
  ]});
  const pv=p.slides[0].elements.find(e=>e.id===video.id);
  const pa=p.slides[0].elements.find(e=>e.id===audio.id);
  assert.equal(pv.fadeInMs,500); assert.equal(pv.playbackRate,1.25);
  assert.equal(pa.fadeOutMs,700); assert.equal(pa.trackRole,"music"); assert.equal(pa.duckUnderVoiceOver,true);
});

test("Phase 11 media envelope helpers validate trim and calculate gain",()=>{
  const media={startAt:2,endAt:6,timelineStartMs:1000,fadeInMs:1000,fadeOutMs:1000};
  assert.equal(clipDurationMs(media),4000);
  assert.ok(normalizedEnvelopeGain(2.5,media)>0.49 && normalizedEnvelopeGain(2.5,media)<0.51);
  assert.equal(normalizedEnvelopeGain(4,media),1);
  assert.ok(normalizedEnvelopeGain(5.5,media)>0.49 && normalizedEnvelopeGain(5.5,media)<0.51);
  assert.deepEqual(validateMediaEnvelope({...media,endAt:1}),["Clip Out يجب أن يكون بعد Clip In."]);
});

test("Phase 11 waveform downsampling stays normalized and bounded",()=>{
  const bars=waveformBars({waveform:Array.from({length:200},(_,i)=>(i%20)/10)},40);
  assert.equal(bars.length,40);
  assert.ok(bars.every(v=>v>=0&&v<=1));
});


test("Phase 11 health check warns on invalid trim/fade envelopes",()=>{
  const p=project();
  const slide=p.slides[0];
  const audio=makeAudioElement("asset-a");
  audio.startAt=0; audio.endAt=1; audio.fadeInMs=800; audio.fadeOutMs=800;
  slide.elements.push(audio);
  p.assets.push({id:"asset-a",kind:"audio",fileName:"a.wav",durationMs:1000});
  const report=runProjectHealthCheck(p);
  assert.ok(report.issues.some(issue=>issue.title==="إعداد Trim/Fade يحتاج مراجعة"));
});


import { createMasterFromSelection, masterUsage } from "../dist/src/core/masters.js";
import { resolveMasterForSlide, themePresets } from "../dist/src/core/themeSystem.js";
import { createReusableComponent, instantiateComponentCommands, componentPortableJson, parsePortableComponent } from "../dist/src/core/components.js";

test("Phase 12 schema v3 migrates to v4 with masters and component collections",()=>{
  const legacy=project();
  legacy.schemaVersion=3;
  delete legacy.masters; delete legacy.components; delete legacy.defaultMasterId;
  legacy.metadata.engineVersion="1.3.0-phase11-advanced-media";
  const result=migrateProjectData(legacy);
  assert.equal(result.project.schemaVersion,CURRENT_SCHEMA_VERSION);
  assert.deepEqual(result.project.masters,[]);
  assert.deepEqual(result.project.components,[]);
  assert.equal(result.migrated,true);
});

test("Phase 12 master resolution respects slide then section then project default",()=>{
  let p=project();
  const slide=p.slides[0];
  const a=createMasterFromSelection(p,slide.id,[],"A",true);
  const b=createMasterFromSelection(p,slide.id,[],"B",true);
  const c=createMasterFromSelection(p,slide.id,[],"C",true);
  p.masters.push(a,b,c);p.defaultMasterId=a.id;
  p.sections.push({id:"sec",name:"Section",slideIds:[slide.id],masterId:b.id});
  assert.equal(resolveMasterForSlide(p,slide)?.id,b.id);
  slide.masterId=c.id;
  assert.equal(resolveMasterForSlide(p,slide)?.id,c.id);
  delete slide.masterId;
  p.sections[0].masterId=undefined;
  assert.equal(resolveMasterForSlide(p,slide)?.id,a.id);
});

test("Phase 12 master commands are persistent and usage-aware",()=>{
  let p=project(); const slide=p.slides[0];
  const text=makeTextElement("Footer");text.rect.y=820;slide.elements.push(text);
  const master=createMasterFromSelection(p,slide.id,[text.id],"Brand Footer",true);
  p=applyCommand(p,{type:"master.add",master});
  p=applyCommand(p,{type:"master.setDefault",masterId:master.id});
  assert.equal(p.masters.length,1);
  assert.equal(p.defaultMasterId,master.id);
  assert.equal(masterUsage(p,master.id).length,1);
  p=applyCommand(p,{type:"master.remove",masterId:master.id});
  assert.equal(p.masters.length,0);
  assert.equal(p.defaultMasterId,undefined);
});

test("Phase 12 reusable component captures media and instantiates safely",()=>{
  let p=project(); const slide=p.slides[0];
  const asset={id:"component-image",kind:"image",fileName:"hero.png",dataUrl:"data:image/png;base64,AA=="};
  p.assets.push(asset);
  const image=makeImageElement(asset.id,320,180); const text=makeTextElement("عنوان");
  slide.elements.push(image,text);
  const component=createReusableComponent(p,slide.id,[image.id,text.id],"Hero Block","branding");
  assert.equal(component.elements.length,2);assert.equal(component.assets.length,1);
  const commands=instantiateComponentCommands(p,slide.id,component,400,220);
  p=applyCommand(p,{type:"batch",commands});
  assert.equal(p.slides[0].elements.length,5);
  assert.equal(p.assets.length,1,"existing identical asset should be reused");
  const inserted=p.slides[0].elements.slice(-2);
  assert.ok(inserted.every(e=>e.groupId));
  assert.equal(new Set(inserted.map(e=>e.groupId)).size,1);
});

test("Phase 12 component export/import remains portable",()=>{
  const p=project(); const slide=p.slides[0]; const text=makeTextElement("Portable");slide.elements.push(text);
  const component=createReusableComponent(p,slide.id,[text.id],"Portable Card","custom");
  const parsed=parsePortableComponent(componentPortableJson(component));
  assert.equal(parsed.name,"Portable Card");
  assert.equal(parsed.elements[0].text,"Portable");
  assert.notEqual(parsed.id,component.id);
});

test("Phase 12 theme application can restyle existing project through one command",()=>{
  let p=project(); const slide=p.slides[0];
  const text=makeTextElement("عنوان");slide.elements.push(text);
  const preset=themePresets.find(x=>x.id==="sandstone-history");
  p=applyCommand(p,{type:"project.setTheme",theme:preset.theme,restyle:true});
  assert.equal(p.theme.id,preset.theme.id);
  assert.equal(p.slides[0].background.value,preset.theme.colors.background);
  const styled=p.slides[0].elements.find(e=>e.id===text.id);
  assert.equal(styled.style.color,preset.theme.colors.text);
});

test("Phase 12 portable slides carry their resolved master across projects",()=>{
  let p=project(); const slide=p.slides[0];
  const footer=makeTextElement("Teacher");footer.rect.y=820;slide.elements.push(footer);
  const master=createMasterFromSelection(p,slide.id,[footer.id],"Global Footer",true);
  p.masters.push(master);p.defaultMasterId=master.id;
  const payload=portableSlide(p,slide.id);
  assert.equal(payload.master.name,"Global Footer");
  const materialized=materializePortableSlide(payload);
  assert.ok(materialized.master);
  assert.equal(materialized.slide.masterId,materialized.master.id);
  assert.notEqual(materialized.master.id,master.id);
});

import { buildAiContextSnapshot, commandApiManifest, createCommandPlan, parseCommandPlanText, projectRevision, reviewCommandPlan, serializeCommandPlan } from "../dist/src/core/commandApi.js";

test("Phase 13 command manifest exposes the complete atomic command surface",()=>{
  const manifest=commandApiManifest();
  assert.equal(manifest.protocol,"ecs-command-plan");
  assert.equal(manifest.protocolVersion,1);
  assert.equal(manifest.projectSchema,5);
  assert.equal(manifest.supportedCommands.length,106);
  assert.ok(manifest.supportedCommands.includes("slide.rename"));
  assert.ok(manifest.supportedCommands.includes("project.setTheme"));
  assert.equal(manifest.execution.atomicBatch,true);
  assert.equal(manifest.execution.stalePlanProtection,true);
});

test("Phase 13 valid command plan dry-runs before apply",()=>{
  const p=project(); const slide=p.slides[0];
  const plan=createCommandPlan(p,"Rename",[{type:"slide.rename",slideId:slide.id,name:"API Slide"}],"api");
  const review=reviewCommandPlan(p,plan);
  assert.equal(review.valid,true);
  assert.equal(review.stale,false);
  assert.equal(review.summary.commands,1);
  assert.equal(review.summary.affectedSlides,1);
  assert.equal(review.projectedProject.slides[0].name,"API Slide");
  assert.equal(p.slides[0].name,"الغلاف","dry-run must not mutate the source project");
});

test("Phase 13 stale plan protection rejects a changed project",()=>{
  const p=project(); const slide=p.slides[0];
  const plan=createCommandPlan(p,"Rename",[{type:"slide.rename",slideId:slide.id,name:"Planned"}],"ai");
  const changed=applyCommand(p,{type:"slide.rename",slideId:slide.id,name:"User Edit"});
  assert.notEqual(projectRevision(changed),plan.base.revision);
  const review=reviewCommandPlan(changed,plan);
  assert.equal(review.valid,false);
  assert.equal(review.stale,true);
  assert.ok(review.issues.some(issue=>issue.code==="STALE_PLAN"));
});

test("Phase 13 rejects unsupported command types from external JSON",()=>{
  const p=project();
  const plan=createCommandPlan(p,"Unsafe",[{type:"slide.rename",slideId:p.slides[0].id,name:"ok"}],"api");
  const raw=JSON.parse(serializeCommandPlan(plan));
  raw.commands=[{type:"system.runShell",command:"rm -rf /"}];
  const parsed=parseCommandPlanText(JSON.stringify(raw));
  const review=reviewCommandPlan(p,parsed);
  assert.equal(review.valid,false);
  assert.ok(review.issues.some(issue=>issue.code==="UNSUPPORTED_COMMAND"));
});

test("Phase 13 catches referential/type errors during sequential dry-run",()=>{
  const p=project();
  const plan=createCommandPlan(p,"Bad target",[{type:"text.setContent",slideId:p.slides[0].id,elementId:"missing-element",text:"Hello"}],"ai");
  const review=reviewCommandPlan(p,plan);
  assert.equal(review.valid,false);
  assert.ok(review.issues.some(issue=>issue.code==="COMMAND_REJECTED"));
});

test("Phase 13 classifies destructive plans and exposes AI context with exact IDs",()=>{
  const p=project(); const slide=p.slides[0]; const element=slide.elements[0];
  const plan=createCommandPlan(p,"Delete element",[{type:"element.delete",slideId:slide.id,elementId:element.id}],"ai");
  const review=reviewCommandPlan(p,plan);
  assert.equal(review.valid,true);
  assert.equal(review.risk,"high");
  assert.equal(review.summary.destructive,1);
  assert.ok(review.issues.some(issue=>issue.code==="DESTRUCTIVE_CHANGES"));
  const context=buildAiContextSnapshot(p,slide.id,[element.id]);
  assert.equal(context.contract.protocol,"ecs-command-plan");
  assert.equal(context.activeSlide.id,slide.id);
  assert.ok(context.activeSlide.elements.some(item=>item.id===element.id&&item.selected===true));
});

test("Phase 13 runtime shape validation blocks type-confused JSON before reducer execution",()=>{
  const p=project();
  const plan=createCommandPlan(p,"Bad primitive",[{type:"slide.rename",slideId:p.slides[0].id,name:"ok"}],"api");
  const raw=JSON.parse(serializeCommandPlan(plan));
  raw.commands=[{type:"element.move",slideId:p.slides[0].id,elementId:p.slides[0].elements[0].id,x:"500",y:200}];
  const review=reviewCommandPlan(p,parseCommandPlanText(JSON.stringify(raw)));
  assert.equal(review.valid,false);
  assert.ok(review.issues.some(issue=>issue.code==="INVALID_COMMAND_SHAPE"));
});

test("Phase 13 rejects malformed object payloads and unknown element kinds",()=>{
  const p=project();
  const plan=createCommandPlan(p,"Bad element",[{type:"slide.rename",slideId:p.slides[0].id,name:"ok"}],"plugin");
  const raw=JSON.parse(serializeCommandPlan(plan));
  raw.commands=[{type:"element.add",slideId:p.slides[0].id,element:{id:"x",name:"bad",type:"script",rect:{x:0,y:0,width:100,height:100,rotation:0}}}];
  const review=reviewCommandPlan(p,parseCommandPlanText(JSON.stringify(raw)));
  assert.equal(review.valid,false);
  assert.ok(review.issues.some(issue=>issue.code==="INVALID_COMMAND_SHAPE"));
});

import { copilotManifest, planLocalCopilot } from "../dist/src/core/copilot.js";

test("Phase 14 copilot manifest keeps review-first safety contract",()=>{
  const manifest=copilotManifest();
  assert.equal(manifest.protocol,"ecs-copilot");
  assert.equal(manifest.protocolVersion,1);
  assert.equal(manifest.safety.autoApply,false);
  assert.equal(manifest.safety.stalePlanProtection,true);
  assert.equal(manifest.safety.unsupportedIntentPolicy,"surface-not-guess");
  assert.ok(manifest.localCapabilities.includes("smart-layout"));
});

test("Phase 14 local copilot turns a compound Arabic request into a valid command plan",()=>{
  const p=project();const slide=p.slides[0];
  const result=planLocalCopilot(p,{text:"كبّر العنوان ورتّب الشريحة وطبّق ثيم تاريخي على المشروع",scope:"slide",activeSlideId:slide.id,selectedElementIds:[]});
  assert.ok(result.plan);
  assert.ok(result.understood.length>=3);
  assert.ok(result.plan.commands.some(c=>c.type==="text.setFontSize"));
  assert.ok(result.plan.commands.some(c=>c.type==="project.setTheme"));
  assert.ok(result.plan.commands.some(c=>c.type==="element.move"));
  const review=reviewCommandPlan(p,result.plan);
  assert.equal(review.valid,true);
  assert.equal(review.risk,"medium");
});

test("Phase 14 selection-to-comparison is explicit and reviewed as destructive",()=>{
  const p=project();const slide=p.slides[0];
  const a=makeTextElement("أسباب القوة");a.name="الأسباب";
  const b=makeTextElement("نتائج القوة");b.name="النتائج";b.rect.x=900;
  slide.elements.push(a,b);
  const result=planLocalCopilot(p,{text:"حوّل التحديد إلى مقارنة",scope:"selection",activeSlideId:slide.id,selectedElementIds:[a.id,b.id]});
  assert.ok(result.plan);
  assert.ok(result.plan.commands.some(c=>c.type==="element.add"&&c.element.type==="comparison"));
  assert.equal(result.plan.commands.filter(c=>c.type==="element.delete").length,2);
  const review=reviewCommandPlan(p,result.plan);
  assert.equal(review.valid,true);
  assert.equal(review.risk,"high");
  assert.equal(review.summary.destructive,2);
});

test("Phase 14 local copilot creates a portable default footer master",()=>{
  const p=project();
  const result=planLocalCopilot(p,{text:'اعمل فوتر "أ/ إسلام" على كل الشرائح',scope:"project",activeSlideId:p.slides[0].id,selectedElementIds:[]});
  assert.ok(result.plan);
  assert.ok(result.plan.commands.some(c=>c.type==="master.add"));
  assert.ok(result.plan.commands.some(c=>c.type==="master.setDefault"));
  const review=reviewCommandPlan(p,result.plan);
  assert.equal(review.valid,true);
  assert.equal(review.projectedProject.masters.length,1);
  assert.ok(review.projectedProject.defaultMasterId);
});

test("Phase 14 unsupported local intent is surfaced instead of guessed",()=>{
  const p=project();
  const result=planLocalCopilot(p,{text:"ابحث في الإنترنت عن أفضل صورة وخليها سينمائية",scope:"slide",activeSlideId:p.slides[0].id,selectedElementIds:[]});
  assert.equal(result.plan,undefined);
  assert.equal(result.understood.length,0);
  assert.ok(result.unsupported.length>0);
  assert.ok(result.confidence<0.5);
});

test("Phase 14 generated plans still inherit stale-plan protection",()=>{
  const p=project();const slide=p.slides[0];
  const result=planLocalCopilot(p,{text:"كبّر العنوان",scope:"slide",activeSlideId:slide.id,selectedElementIds:[]});
  assert.ok(result.plan);
  const changed=applyCommand(p,{type:"slide.rename",slideId:slide.id,name:"تعديل يدوي"});
  const review=reviewCommandPlan(changed,result.plan);
  assert.equal(review.valid,false);
  assert.equal(review.stale,true);
  assert.ok(review.issues.some(i=>i.code==="STALE_PLAN"));
});

test("Phase 14 selected text formatting only targets the selected text",()=>{
  const p=project();const slide=p.slides[0];
  const a=makeTextElement("A"),b=makeTextElement("B");slide.elements.push(a,b);
  const result=planLocalCopilot(p,{text:"خلّي لون التحديد أحمر",scope:"selection",activeSlideId:slide.id,selectedElementIds:[b.id]});
  assert.ok(result.plan);
  const colors=result.plan.commands.filter(c=>c.type==="text.setColor");
  assert.equal(colors.length,1);
  assert.equal(colors[0].elementId,b.id);
  assert.equal(colors[0].color,"#B42318");
});

import { materializeExactReferenceHtml } from "../dist/src/import/exactLegacy.js";

test("Phase 15 ZIP reader repairs valid UTF-8 names even when the UTF-8 flag is missing", async()=>{
  const original=tinyStoredZip("modules/01_مقدمة/index.html","<h1>مرحبا</h1>");
  const bytes=new Uint8Array(original.slice(0));const view=new DataView(bytes.buffer);
  // Clear bit 11 in local + central flags to mimic real Windows ZIPs that contain UTF-8 Arabic names without the flag.
  view.setUint16(6,0,true);
  const nameLen=view.getUint16(26,true);const localLen=30+nameLen+new TextEncoder().encode("<h1>مرحبا</h1>").length;
  view.setUint16(localLen+8,0,true);
  const archive=ZipArchive.fromArrayBuffer(bytes.buffer);
  assert.equal(archive.list()[0].name,"modules/01_مقدمة/index.html");
  assert.equal(archive.list()[0].nameEncoding,"utf8-unflagged");
  assert.equal(await archive.text("modules/01_مقدمة/index.html"),"<h1>مرحبا</h1>");
});

test("Phase 15 exact reference materializes project-level asset tokens without duplicating stored media",()=>{
  const p=project();
  p.assets.push({id:"a1",kind:"image",fileName:"map.png",sourcePath:"pkg/assets/map.png",embedded:true,dataUrl:"data:image/png;base64,AAAA"});
  const ref={kind:"exact-html",label:"Exact",exact:true,sourcePath:"pkg/modules/01/index.html",html:'<!doctype html><img src="ecs-asset://pkg%2Fassets%2Fmap.png">'};
  const html=materializeExactReferenceHtml(ref,p);
  assert.match(html,/data:image\/png;base64,AAAA/);
  assert.doesNotMatch(html,/ecs-asset:\/\//);
});

test("Phase 15 preserve-original-layout metadata survives portable slide copy",()=>{
  const p=project();const slide=p.slides[0];
  slide.source={kind:"legacy-html",origin:"package.zip",preserveOriginalLayout:true,fidelity:{score:100,grade:"HIGH",matchedSignals:["original DOM/CSS"],warnings:[],reference:{kind:"exact-html",label:"Exact",html:"<!doctype html><div>same</div>",exact:true,sourcePath:"pkg/module/index.html"}}};
  const copy=materializePortableSlide(portableSlide(p,slide.id)).slide;
  assert.equal(copy.source.preserveOriginalLayout,true);
  assert.equal(copy.source.fidelity.reference.kind,"exact-html");
  assert.equal(copy.source.fidelity.reference.exact,true);
});

import { resolveLegacyDna } from "../dist/src/import/hybridDna.js";

test("Phase 15.2 hybrid DNA uses fast path for known screen decks",()=>{
  const html=`<html><body><section class="screen"><div class="reveal">A</div></section><section class="screen">B</section><script>function next(){} function render(){}</script></body></html>`;
  const result=resolveLegacyDna(html);
  assert.equal(result.tier,"fast");
  assert.equal(result.profile,"verbal-screen-v1");
  assert.ok(result.confidence>=90);
});

test("Phase 15.2 hybrid DNA expands to common slide variants before deep fallback",()=>{
  const html=`<html><head><style>.slide{color:red}</style></head><body><section class="slide">A</section><section class="slide">B</section><button class="next">التالي</button></body></html>`;
  const result=resolveLegacyDna(html);
  assert.equal(result.tier,"extended");
  assert.equal(result.screenSelector,".slide");
  assert.ok(result.confidence>=70&&result.confidence<90);
});

test("Phase 15.2 hybrid DNA falls back to deep exact analysis instead of rejecting unknown HTML",()=>{
  const html=`<html><head><style>body{background:#123}</style></head><body><custom-view><canvas></canvas><p>محتوى</p></custom-view></body></html>`;
  const result=resolveLegacyDna(html);
  assert.equal(result.tier,"deep");
  assert.equal(result.profile,"generic-exact");
  assert.ok(result.criticalMissing.length>0);
});


test("Phase 15.3 exact legacy edits are stored as non-destructive patches",()=>{
  let p=project(); const slide=p.slides[0];
  slide.source={kind:"legacy-html",origin:"legacy.html",preserveOriginalLayout:true,legacyPatches:[]};
  const patch={id:"legacy-n1-text-value",nodeId:"n1",kind:"text",value:"عنوان معدل"};
  p=applyCommand(p,{type:"legacy.patchUpsert",slideId:slide.id,patch});
  assert.equal(p.slides[0].source.legacyPatches.length,1);
  assert.equal(p.slides[0].source.legacyPatches[0].value,"عنوان معدل");
  p=applyCommand(p,{type:"legacy.patchUpsert",slideId:slide.id,patch:{...patch,value:"عنوان نهائي"}});
  assert.equal(p.slides[0].source.legacyPatches.length,1);
  assert.equal(p.slides[0].source.legacyPatches[0].value,"عنوان نهائي");
  p=applyCommand(p,{type:"legacy.patchRemoveNode",slideId:slide.id,nodeId:"n1"});
  assert.equal(p.slides[0].source.legacyPatches.length,0);
});

test("Phase 15.3 schema v4 migrates to v5 and initializes patch collections",()=>{
  const legacy=structuredClone(project());
  legacy.schemaVersion=4;
  legacy.slides[0].source={kind:"legacy-html",origin:"old.html",preserveOriginalLayout:true};
  const result=migrateProjectData(legacy);
  assert.equal(result.fromVersion,4);
  assert.equal(result.project.schemaVersion,5);
  assert.deepEqual(result.project.slides[0].source.legacyPatches,[]);
});

test("Phase 15.3 portable exact slides carry replacement assets and remap patch references",()=>{
  let p=project(); const slide=p.slides[0];
  slide.source={kind:"legacy-html",origin:"legacy.html",preserveOriginalLayout:true,legacyPatches:[]};
  const asset={id:"legacy-replacement",kind:"image",fileName:"new.png",dataUrl:"data:image/png;base64,AA=="};
  p=applyCommand(p,{type:"asset.add",asset});
  p=applyCommand(p,{type:"legacy.patchUpsert",slideId:slide.id,patch:{id:"p",nodeId:"n2",kind:"attribute",property:"src",value:"ecs-project-asset://legacy-replacement",assetId:"legacy-replacement"}});
  const copy=materializePortableSlide(portableSlide(p,slide.id));
  const copiedPatch=copy.slide.source.legacyPatches[0];
  assert.notEqual(copiedPatch.assetId,"legacy-replacement");
  assert.equal(copiedPatch.value,`ecs-project-asset://${copiedPatch.assetId}`);
  assert.ok(copy.assets.some(a=>a.id===copiedPatch.assetId));
});


test("Phase 15.3 command API rejects malformed legacy patch payloads",()=>{
  const p=project();const slide=p.slides[0];slide.source={kind:"legacy-html",origin:"legacy.html",preserveOriginalLayout:true,legacyPatches:[]};
  const plan=createCommandPlan(p,"bad patch",[{type:"legacy.patchUpsert",slideId:slide.id,patch:{id:"x",nodeId:"n1",kind:"script",value:"oops"}}],"api");
  const review=reviewCommandPlan(p,plan);
  assert.equal(review.valid,false);
  assert.ok(review.issues.some(issue=>issue.code==="INVALID_COMMAND_SHAPE"));
});

test("Phase 15.3 asset manager keeps image replacements referenced by exact patches",()=>{
  let p=project();const slide=p.slides[0];slide.source={kind:"legacy-html",origin:"legacy.html",preserveOriginalLayout:true,legacyPatches:[]};
  const asset={id:"patch-image",kind:"image",fileName:"r.png",dataUrl:"data:image/png;base64,AA=="};
  p=applyCommand(p,{type:"asset.add",asset});
  p=applyCommand(p,{type:"legacy.patchUpsert",slideId:slide.id,patch:{id:"replace",nodeId:"n2",kind:"attribute",property:"src",value:"ecs-project-asset://patch-image",assetId:"patch-image"}});
  const analysis=analyzeAssets(p);
  assert.equal(analysis.unused.some(a=>a.id==="patch-image"),false);
  assert.equal(analysis.usages.get("patch-image")?.[0].role,"legacyPatch");
});

import { probeDesktopRuntime, getDesktopCapabilities } from "../dist/src/desktop/bridge.js";

test("desktop bridge validates the native protocol before trusting runtime data", async()=>{
  const fake=async(command)=>{
    if(command==="desktop_runtime_info")return {runtime:"tauri",nativeCoreVersion:"1.9.0",os:"windows",arch:"x86_64",bridgeProtocol:5,projectSchema:5,securityMode:"secured"};
    throw new Error("unexpected command");
  };
  const info=await probeDesktopRuntime(fake);
  assert.equal(info.runtime,"tauri");
  assert.equal(info.bridgeProtocol,5);
});

test("desktop bridge exposes native secured-container capabilities", async()=>{
  const fake=async(command)=>{
    if(command==="desktop_capabilities")return {nativeFileSystem:true,nativeZipImport:true,encryptedProjectContainers:true,licensing:true,sessionEntitlements:true,teacherRuntime:true,licensingConfigured:false};
    throw new Error("unexpected command");
  };
  const caps=await getDesktopCapabilities(fake);
  assert.equal(caps.nativeFileSystem,true);
  assert.equal(caps.nativeZipImport,true);
  assert.equal(caps.encryptedProjectContainers,true);
  assert.equal(caps.licensing,true);
  assert.equal(caps.sessionEntitlements,true);
  assert.equal(caps.licensingConfigured,false);
});


test("native-backed exact assets materialize runtime URLs without requiring embedded Base64",()=>{
  const p=project();
  p.assets.push({id:"native-map",kind:"image",fileName:"map.png",sourcePath:"pkg/assets/map.png",embedded:false,runtimeUrl:"asset://localhost/native/map.png",nativeCachePath:"C:/cache/map.png"});
  const ref={kind:"exact-html",label:"Exact",exact:true,sourcePath:"pkg/index.html",html:'<!doctype html><img src="ecs-asset://pkg%2Fassets%2Fmap.png">'};
  const html=materializeExactReferenceHtml(ref,p);
  assert.match(html,/asset:\/\/localhost\/native\/map\.png/);
  assert.doesNotMatch(html,/ecs-asset:\/\//);
});

test("desktop native file commands stay behind grants and keep unfinished security capabilities disabled",async()=>{
  const calls=[];
  const fake=async(command,args)=>{
    calls.push([command,args]);
    if(command==="native_pick_import_file")return {grantId:"grant-1",fileName:"lesson.zip",extension:"zip",sizeBytes:1234};
    if(command==="native_open_zip")return {packageId:"package-1",fileName:"lesson.zip",sizeBytes:1234,entries:[]};
    throw new Error("unexpected command "+command);
  };
  const {pickNativeImportFile,openNativeZip}=await import("../dist/src/desktop/bridge.js");
  const selected=await pickNativeImportFile("zip",fake);
  assert.equal(selected.grantId,"grant-1");
  const opened=await openNativeZip(selected.grantId,fake);
  assert.equal(opened.packageId,"package-1");
  assert.deepEqual(calls.map(c=>c[0]),["native_pick_import_file","native_open_zip"]);
  assert.deepEqual(calls[1][1],{grantId:"grant-1"});
});


import { activateLicense, getSecurityStatus, requireSecurityCapability, startLicensedSession } from "../dist/src/desktop/security.js";

test("desktop security bridge keeps license verification in native commands", async()=>{
  const calls=[];
  const fake=async(command,args)=>{
    calls.push([command,args]);
    if(command==="security_status")return {configured:true,sessionValid:false,debugBypass:false,onlineVerificationRequired:true,secondsRemaining:0,features:[]};
    if(command==="security_start_session")return {configured:true,sessionValid:true,debugBypass:false,onlineVerificationRequired:false,licenseId:"LIC-1",sessionId:"S-1",generation:2,issuedAt:100,expiresAt:200,licenseExpiresAt:1000,secondsRemaining:100,features:["*"]};
    if(command==="security_require_capability")return true;
    throw new Error("unexpected "+command);
  };
  assert.equal((await getSecurityStatus(fake)).sessionValid,false);
  assert.equal((await startLicensedSession(fake)).sessionValid,true);
  assert.equal(await requireSecurityCapability("import",fake),true);
  assert.deepEqual(calls.map(x=>x[0]),["security_status","security_start_session","security_require_capability"]);
  assert.deepEqual(calls[2][1],{capability:"import"});
});

test("desktop security activation sends only the license code to native core", async()=>{
  const calls=[];
  const fake=async(command,args)=>{
    calls.push([command,args]);
    if(command!=="security_activate")throw new Error("unexpected");
    return {status:{configured:true,sessionValid:true,debugBypass:false,onlineVerificationRequired:false,licenseId:"L",sessionId:"S",generation:1,issuedAt:1,expiresAt:2,licenseExpiresAt:3,secondsRemaining:1,features:["*"]},replacedPreviousDevice:true};
  };
  const result=await activateLicense("  CODE-123456  ",fake);
  assert.equal(result.status.sessionValid,true);
  assert.deepEqual(calls[0],["security_activate",{licenseCode:"CODE-123456"}]);
});

test("desktop security capability union rejects invalid values at TypeScript boundary by contract",()=>{
  const source=readFileSync(new URL("../src/desktop/security.ts",import.meta.url),"utf8");
  for(const name of ["open","save","import","present","decrypt_asset","authoring","content_builder","ai"]){assert.match(source,new RegExp(`\\| \\\"${name}\\\"|= \\\"${name}\\\"`));}
  assert.doesNotMatch(source,/private[_ -]?key/i);
});

test("secured desktop bridge opens encrypted ECS projects only through native core", async()=>{
  const {openNativeEcsProject}=await import("../dist/src/desktop/bridge.js");
  const calls=[];
  const fake=async(command,args)=>{calls.push([command,args]);if(command==="native_open_ecs_project")return {grantId:"ecs-project-1",fileName:"درس.ecsproj",kind:"project",projectJson:"{}"};throw new Error(command);};
  const result=await openNativeEcsProject(fake);
  assert.equal(result.fileName,"درس.ecsproj");
  assert.deepEqual(calls,[['native_open_ecs_project',undefined]]);
});

test("secured desktop bridge saves project through native core and keeps the grant for later saves", async()=>{
  const {saveNativeEcsProject}=await import("../dist/src/desktop/bridge.js");
  const calls=[];
  const fake=async(command,args)=>{calls.push([command,args]);if(command==="native_save_ecs_project")return {grantId:"ecs-project-2",fileName:"درس.ecsproj",nativePath:"C:/Lessons/درس.ecsproj",sizeBytes:2048};throw new Error(command);};
  const result=await saveNativeEcsProject('{"format":"ecs-project"}',"درس","ecs-project-2",fake);
  assert.equal(result.grantId,"ecs-project-2");
  assert.equal(calls[0][0],"native_save_ecs_project");
  assert.equal(calls[0][1].grantId,"ecs-project-2");
  assert.equal(calls[0][1].suggestedName,"درس");
});


import { compilePublishedShow, parsePublishedShowText, serializePublishedShow } from "../dist/src/runtime/publishedShow.js";

test("published show compiler strips editor-only data and flattens runtime dependencies",()=>{
  let p=project();
  p.components=[{id:"comp-x",name:"Editor only",elements:[],assets:[],createdAt:new Date().toISOString()}];
  const slide=p.slides[0];
  slide.notes="ملاحظة للمدرس";
  slide.elements[0].contentSource={kind:"manual",sourceBlockIds:["b1"]};
  slide.elements[0].groupId="group-editor";
  const compiled=compilePublishedShow(p,new Date("2026-09-10T10:00:00Z")).show;
  assert.equal(compiled.format,"ecs-show");
  assert.equal(compiled.slides.length,1);
  assert.equal(compiled.slides[0].notes,"ملاحظة للمدرس");
  assert.equal("contentSource" in compiled.slides[0].elements[0],false);
  assert.equal("groupId" in compiled.slides[0].elements[0],false);
  assert.equal("components" in compiled,false);
  assert.equal("masters" in compiled,false);
});

test("published show preserves exact legacy runtime and patches without fidelity diagnostics",()=>{
  let p=project();
  const slide=p.slides[0];
  slide.source={kind:"legacy-html",origin:"legacy.html",preserveOriginalLayout:true,legacyPatches:[{id:"p1",nodeId:"n1",kind:"text",value:"معدل"}],fidelity:{score:92,grade:"HIGH",signals:["x"],warnings:["editor diagnostic"],reference:{kind:"exact-html",label:"Original",html:"<!doctype html><p>قديم</p>",exact:true,sourcePath:"legacy.html"}}};
  const show=compilePublishedShow(p).show;
  assert.equal(show.slides[0].legacy?.patches.length,1);
  assert.match(show.slides[0].legacy?.reference.html??"",/قديم/);
  assert.equal("source" in show.slides[0],false);
  assert.doesNotMatch(JSON.stringify(show),/editor diagnostic/);
});

test("published show includes only assets required by runtime",()=>{
  let p=project();
  const used={id:"used-a",kind:"image",fileName:"used.png",dataUrl:"data:image/png;base64,AA=="};
  const unused={id:"unused-a",kind:"image",fileName:"unused.png",dataUrl:"data:image/png;base64,AA=="};
  p=applyCommand(p,{type:"asset.add",asset:used});p=applyCommand(p,{type:"asset.add",asset:unused});
  p=applyCommand(p,{type:"element.add",slideId:p.slides[0].id,element:makeImageElement(used.id,200,100)});
  const show=compilePublishedShow(p).show;
  assert.deepEqual(show.assets.map(a=>a.id),["used-a"]);
});

test("published show serialization round-trips through runtime parser",()=>{
  const show=compilePublishedShow(project()).show;
  const parsed=parsePublishedShowText(serializePublishedShow(show));
  assert.equal(parsed.format,"ecs-show");
  assert.equal(parsed.runtimeVersion,1);
  assert.equal(parsed.slides.length,show.slides.length);
});

test("Phase 18 history grouping preserves every click state under one slide", async()=>{
  const {groupHistorySteps}=await import("../dist/src/import/legacyStandalone.js");
  const groups=groupHistorySteps([
    {_slide:1,title:"A",mainLines:["base"]},
    {_slide:1,title:"A",mainLines:["click 1"]},
    {_slide:1,title:"A",mainLines:["click 2"]},
    {_slide:2,title:"B",mainLines:["next"]},
  ]);
  assert.equal(groups.length,2);
  assert.equal(groups[0].length,3);
  assert.equal(groups[0][0].mainLines[0],"base");
  assert.equal(groups[0][2].mainLines[0],"click 2");
});

test("Phase 18 state-scoped legacy patches do not leak into neighboring click states", async()=>{
  const {statePatches}=await import("../dist/src/core/legacyInteractions.js");
  const patches=[
    {id:"global",nodeId:"n1",kind:"style",property:"color",value:"red"},
    {id:"s1",nodeId:"n1",kind:"text",value:"one",stateId:"state-1"},
    {id:"s2",nodeId:"n1",kind:"text",value:"two",stateId:"state-2"},
  ];
  assert.deepEqual(statePatches(patches,"state-1").map(p=>p.id),["global","s1"]);
  assert.deepEqual(statePatches(patches,"state-2").map(p=>p.id),["global","s2"]);
});

test("Phase 18 published shows retain compact interaction states and their required source asset",()=>{
  const p=project();
  const slide=p.slides[0];
  p.assets.push({id:"page-a",kind:"image",fileName:"page.png",dataUrl:"data:image/png;base64,AA=="});
  slide.source={kind:"legacy-html",origin:"legacy.html",preserveOriginalLayout:true,legacyPatches:[],legacyInteraction:{
    version:1,
    template:{kind:"exact-html",label:"Exact",html:'<!doctype html><img data-ecs-node-id="n1" src="ecs-project-asset://page-a">',exact:true,sourcePath:"legacy.html"},
    initialStateId:"state-0",
    states:[
      {id:"state-0",label:"الحالة الأساسية",order:0,trigger:"initial",snapshot:{title:"A"}},
      {id:"state-1",label:"بعد الضغطة 1",order:1,trigger:"click",snapshot:{title:"B",sourceAssetToken:"ecs-project-asset://page-a"}},
    ],
  },fidelity:{score:100,grade:"HIGH",signals:["exact"],warnings:[],reference:{kind:"exact-html",label:"Original",html:"<!doctype html><p>base</p>",exact:true,sourcePath:"legacy.html"}}};
  const show=compilePublishedShow(p).show;
  assert.equal(show.slides[0].legacy?.interaction?.states.length,2);
  assert.equal(show.slides[0].legacy?.interaction?.initialStateId,"state-0");
  assert.ok(show.assets.some(asset=>asset.id==="page-a"));
});

test("Phase 18 portable slides carry and remap interaction-only assets",()=>{
  const p=project(),slide=p.slides[0];
  const asset={id:"interaction-asset",kind:"image",fileName:"page.png",dataUrl:"data:image/png;base64,AA=="};p.assets.push(asset);
  slide.source={kind:"legacy-html",legacyInteraction:{version:1,template:{kind:"exact-html",label:"Exact",html:'<img src="ecs-project-asset://interaction-asset">',exact:true},initialStateId:"s0",states:[{id:"s0",label:"base",order:0,trigger:"initial",snapshot:{sourceAssetToken:"ecs-project-asset://interaction-asset"}}]}};
  const payload=portableSlide(p,slide.id);assert.equal(payload.assets.length,1);
  const materialized=materializePortableSlide(payload);const newId=materialized.assets[0].id;
  assert.notEqual(newId,"interaction-asset");
  assert.match(materialized.slide.source.legacyInteraction.template.html,new RegExp(`ecs-project-asset://${newId}`));
  assert.equal(materialized.slide.source.legacyInteraction.states[0].snapshot.sourceAssetToken,`ecs-project-asset://${newId}`);
});

test("Phase 18 asset cleanup protects media referenced only by interaction templates", async()=>{
  const {analyzeAssets}=await import("../dist/src/core/assetManager.js");
  const p=project(),slide=p.slides[0];
  p.assets.push({id:"interaction-only",kind:"image",fileName:"page.png",dataUrl:"data:image/png;base64,AA=="});
  slide.source={kind:"legacy-html",legacyInteraction:{version:1,template:{kind:"exact-html",label:"Exact",html:'<img src="ecs-project-asset://interaction-only">',exact:true},initialStateId:"s0",states:[{id:"s0",label:"base",order:0,trigger:"initial",snapshot:{}}]}};
  const analysis=analyzeAssets(p);assert.equal(analysis.unused.some(asset=>asset.id==="interaction-only"),false);
});

test("Phase 18 interaction timing command supports click, with/after previous and automatic delay",()=>{
  let p=project();
  const slide=p.slides[0];
  slide.source={kind:"legacy-html",legacyInteraction:{version:1,template:{kind:"exact-html",label:"Exact",html:"<p>base</p>",exact:true},initialStateId:"s0",states:[
    {id:"s0",label:"base",order:0,trigger:"initial",snapshot:{}},
    {id:"s1",label:"one",order:1,trigger:"click",snapshot:{}},
    {id:"s2",label:"two",order:2,trigger:"click",snapshot:{}},
  ]}};
  p=applyCommand(p,{type:"legacy.interactionStateUpdate",slideId:slide.id,stateId:"s1",trigger:"with-previous"});
  assert.equal(p.slides[0].source.legacyInteraction.states[1].trigger,"with-previous");
  p=applyCommand(p,{type:"legacy.interactionStateUpdate",slideId:slide.id,stateId:"s2",trigger:"auto",delayMs:1250});
  assert.equal(p.slides[0].source.legacyInteraction.states[2].trigger,"auto");
  assert.equal(p.slides[0].source.legacyInteraction.states[2].delayMs,1250);
  p=applyCommand(p,{type:"legacy.interactionStateUpdate",slideId:slide.id,stateId:"s2",trigger:"after-previous",atMs:4321});
  assert.equal(p.slides[0].source.legacyInteraction.states[2].trigger,"after-previous");
  assert.equal(p.slides[0].source.legacyInteraction.states[2].delayMs,undefined);
  assert.equal(p.slides[0].source.legacyInteraction.states[2].atMs,4321);
  p=applyCommand(p,{type:"legacy.interactionStateUpdate",slideId:slide.id,stateId:"s2",trigger:"click",atMs:null});
  assert.equal(p.slides[0].source.legacyInteraction.states[2].atMs,undefined);
});


test("Phase 18B legacy runtime signal detection identifies script-driven interactions", async()=>{
  const {legacyRuntimeSignals}=await import("../dist/src/core/legacyCapture.js");
  const signals=legacyRuntimeSignals('<button onclick="nextStep()">التالي</button><script>function nextStep(){}</script>');
  assert.equal(signals.interactive,true);
  assert.equal(signals.scripts,1);
  assert.equal(signals.inlineHandlers,1);
});

test("Phase 18B published shows include assets referenced only by captured interaction DOM",()=>{
  const p=project(),slide=p.slides[0];
  p.assets.push({id:"captured-only",kind:"image",fileName:"captured.png",dataUrl:"data:image/png;base64,AA=="});
  slide.source={kind:"legacy-html",origin:"legacy.html",preserveOriginalLayout:true,legacyPatches:[],legacyInteraction:{
    version:1,
    template:{kind:"exact-html",label:"Exact",html:'<!doctype html><main data-ecs-node-id="root">Base</main>',exact:true,sourcePath:"legacy.html"},
    initialStateId:"capture-0",
    states:[
      {id:"capture-0",label:"الحالة الأساسية",order:0,trigger:"initial",snapshot:{capturedBodyHtml:'<main>Base</main>'}},
      {id:"capture-1",label:"بعد الضغطة 1",order:1,trigger:"click",snapshot:{capturedBodyHtml:'<main><img src="ecs-project-asset://captured-only"></main>'}},
    ],
  },fidelity:{score:100,grade:"HIGH",signals:["exact"],warnings:[],reference:{kind:"exact-html",label:"Original",html:"<!doctype html><main>Base</main>",exact:true,sourcePath:"legacy.html"}}};
  const show=compilePublishedShow(p).show;
  assert.ok(show.assets.some(asset=>asset.id==="captured-only"));
  assert.match(show.slides[0].legacy.interaction.states[1].snapshot.capturedBodyHtml,/captured-only/);
});

test("Phase 18B portable slides remap captured DOM and authoring capture source assets",()=>{
  const p=project(),slide=p.slides[0];
  p.assets.push({id:"capture-asset",kind:"image",fileName:"capture.png",dataUrl:"data:image/png;base64,AA=="});
  slide.source={kind:"legacy-html",legacyCaptureSource:{kind:"exact-html",label:"Capture",html:'<img src="ecs-project-asset://capture-asset"><script>void 0</script>',exact:true},legacyInteraction:{
    version:1,template:{kind:"exact-html",label:"Exact",html:"<main>base</main>",exact:true},initialStateId:"s0",states:[
      {id:"s0",label:"base",order:0,trigger:"initial",snapshot:{capturedBodyHtml:'<img src="ecs-project-asset://capture-asset">'}},
    ],
  }};
  const payload=portableSlide(p,slide.id);
  assert.equal(payload.assets.length,1);
  const materialized=materializePortableSlide(payload);
  const newId=materialized.assets[0].id;
  assert.notEqual(newId,"capture-asset");
  assert.match(materialized.slide.source.legacyInteraction.states[0].snapshot.capturedBodyHtml,new RegExp(`ecs-project-asset://${newId}`));
  assert.match(materialized.slide.source.legacyCaptureSource.html,new RegExp(`ecs-project-asset://${newId}`));
});

test("Phase 18B captured interaction replacement is atomic through the command reducer",()=>{
  let p=project();
  const slide=p.slides[0];
  const interaction={version:1,template:{kind:"exact-html",label:"Exact",html:"<main>base</main>",exact:true},initialStateId:"c0",states:[
    {id:"c0",label:"base",order:0,trigger:"initial",snapshot:{capturedBodyHtml:"<main>base</main>"}},
    {id:"c1",label:"click",order:1,trigger:"click",snapshot:{capturedBodyHtml:"<main>changed</main>"}},
  ]};
  p=applyCommand(p,{type:"legacy.interactionReplace",slideId:slide.id,interaction});
  assert.equal(p.slides[0].source.legacyInteraction.states.length,2);
  assert.match(p.slides[0].source.legacyInteraction.states[1].snapshot.capturedBodyHtml,/changed/);
});


test("Phase 18B capture sanitization strips executable markup even outside a browser DOM", async()=>{
  const {sanitizeCapturedBodyHtml}=await import("../dist/src/core/legacyCapture.js");
  const safe=sanitizeCapturedBodyHtml('<script>alert(1)</script><button onclick="evil()">ok</button><a href="javascript:evil()">x</a><object data="x">bad</object>',[]);
  assert.doesNotMatch(safe,/<script\b/i);
  assert.doesNotMatch(safe,/\son[a-z]+\s*=/i);
  assert.doesNotMatch(safe,/javascript:/i);
  assert.doesNotMatch(safe,/<object\b/i);
  assert.match(safe,/>ok</);
});

test("Phase 19 scene assistant parses a multi-line native scene scenario into one reviewable plan", async()=>{
  const {makeImageElement}=await import("../dist/src/core/factory.js");
  const p=project(),slide=p.slides[0],title=slide.elements[0];
  title.name="العنوان";
  p.assets.push({id:"img-p19",kind:"image",fileName:"scene.png",dataUrl:"data:image/png;base64,AA=="});
  const image=makeImageElement("img-p19");image.name="الصورة";slide.elements.push(image);
  const result=planLocalCopilot(p,{text:"العنوان حجم 48 في المنتصف ولونه أبيض ويظهر من البداية\nالصورة يمين وكبّرها وتظهر بعد الضغطة الثانية",scope:"slide",activeSlideId:slide.id,selectedElementIds:[]});
  assert.ok(result.plan);
  assert.ok(result.plan.commands.some(c=>c.type==="text.setFontSize"&&c.elementId===title.id&&c.fontSize===48));
  assert.ok(result.plan.commands.some(c=>c.type==="text.setColor"&&c.elementId===title.id&&c.color==="#FFFFFF"));
  assert.ok(result.plan.commands.some(c=>c.type==="element.move"&&c.elementId===image.id));
  assert.ok(result.plan.commands.some(c=>c.type==="element.resize"&&c.elementId===image.id));
  assert.ok(result.plan.commands.some(c=>c.type==="element.setAnimation"&&c.elementId===image.id&&c.enabled&&c.revealOrder===2));
  const review=reviewCommandPlan(p,result.plan);assert.equal(review.valid,true);
});

test("Phase 19 locks preserve content and design while allowing interaction changes",()=>{
  const p=project(),slide=p.slides[0],title=slide.elements[0];
  const beforeSize=title.style.fontSize;
  const result=planLocalCopilot(p,{text:'العنوان: "عنوان جديد" حجم 72 ويظهر بعد الضغطة الثالثة',scope:"slide",activeSlideId:slide.id,locks:{content:true,design:true}});
  assert.ok(result.plan);
  assert.equal(result.plan.commands.some(c=>c.type==="text.setContent"),false);
  assert.equal(result.plan.commands.some(c=>c.type==="text.setFontSize"),false);
  const reveal=result.plan.commands.find(c=>c.type==="element.setAnimation"&&c.elementId===title.id);
  assert.ok(reveal);assert.equal(reveal.revealOrder,3);
  const applied=applyCommand(p,{type:"batch",commands:result.plan.commands});
  const after=applied.slides[0].elements.find(e=>e.id===title.id);
  assert.equal(after.style.fontSize,beforeSize);
});

test("Phase 19 exact legacy selected-node scenario emits state-aware patches and reveal assignment",()=>{
  const p=project(),slide=p.slides[0];
  slide.source={kind:"legacy-html",preserveOriginalLayout:true,legacyInteraction:{version:1,template:{kind:"exact-html",label:"Exact",html:'<div data-ecs-node-id="n1">قديم</div>',exact:true},initialStateId:"s0",states:[
    {id:"s0",label:"Base",order:0,trigger:"initial",snapshot:{}},
    {id:"s1",label:"Click 1",order:1,trigger:"click",snapshot:{}},
    {id:"s2",label:"Click 2",order:2,trigger:"click",snapshot:{}},
  ]}};
  const result=planLocalCopilot(p,{text:'النص: "الجديد" حجم 46 لونه أبيض ويظهر بعد الضغطة الثانية',scope:"selection",activeSlideId:slide.id,activeStateId:"s0",legacyNodeId:"n1"});
  assert.ok(result.plan);
  assert.ok(result.plan.commands.some(c=>c.type==="legacy.patchUpsert"&&c.patch.kind==="text"&&c.patch.value==="الجديد"));
  assert.ok(result.plan.commands.some(c=>c.type==="legacy.patchUpsert"&&c.patch.kind==="style"&&c.patch.property==="font-size"&&c.patch.value==="46px"));
  const vis=result.plan.commands.filter(c=>c.type==="legacy.patchUpsert"&&c.patch.kind==="visibility");
  assert.equal(vis.length,3);
  assert.equal(vis.find(c=>c.patch.stateId==="s0").patch.value,"hidden");
  assert.equal(vis.find(c=>c.patch.stateId==="s1").patch.value,"hidden");
  assert.equal(vis.find(c=>c.patch.stateId==="s2").patch.value,"visible");
  assert.equal(reviewCommandPlan(p,result.plan).valid,true);
});

test("Phase 19 assistant can edit the current interaction-state trigger without guessing DOM changes",()=>{
  const p=project(),slide=p.slides[0];
  slide.source={kind:"legacy-html",legacyInteraction:{version:1,template:{kind:"exact-html",label:"Exact",html:"<main>x</main>",exact:true},initialStateId:"s0",states:[
    {id:"s0",label:"Base",order:0,trigger:"initial",snapshot:{}},
    {id:"s1",label:"Step",order:1,trigger:"click",snapshot:{}},
  ]}};
  const result=planLocalCopilot(p,{text:"خلي الحالة الحالية تلقائي بعد 2 ثانية",scope:"state",activeSlideId:slide.id,activeStateId:"s1"});
  assert.ok(result.plan);
  const timing=result.plan.commands.find(c=>c.type==="legacy.interactionStateUpdate");
  assert.ok(timing);assert.equal(timing.trigger,"auto");assert.equal(timing.delayMs,2000);
});

test("Phase 19 explain-scene is read-only and produces no command plan",()=>{
  const p=project(),slide=p.slides[0];
  const result=planLocalCopilot(p,{text:"اشرح لي الشريحة الحالية",scope:"slide",activeSlideId:slide.id});
  assert.equal(result.plan,undefined);
  assert.ok(result.understood.some(line=>line.includes("الشريحة")));
  assert.ok(result.notes.some(line=>line.includes("Read-only")));
});

test("Phase 19 native title scenario can create a reviewable background shape with independent text color",()=>{
  const p=project(),slide=p.slides[0],title=slide.elements[0];
  title.name="العنوان";
  const result=planLocalCopilot(p,{text:"العنوان في المنتصف خلفيته كحلي والنص بلون أبيض",scope:"slide",activeSlideId:slide.id});
  assert.ok(result.plan);
  const bg=result.plan.commands.find(c=>c.type==="element.add"&&c.element.type==="shape"&&c.element.name==="خلفية العنوان");
  assert.ok(bg);assert.equal(bg.element.fill,"#0F2747");
  assert.ok(result.plan.commands.some(c=>c.type==="text.setColor"&&c.elementId===title.id&&c.color==="#FFFFFF"));
  assert.ok(result.plan.commands.some(c=>c.type==="text.setAlign"&&c.elementId===title.id&&c.align==="center"));
  assert.equal(reviewCommandPlan(p,result.plan).valid,true);
});

test("Phase 19 locks also block exact legacy text/style patches at the final command gate",()=>{
  const p=project(),slide=p.slides[0];
  slide.source={kind:"legacy-html",preserveOriginalLayout:true,legacyInteraction:{version:1,template:{kind:"exact-html",label:"Exact",html:'<div data-ecs-node-id="n1">قديم</div>',exact:true},initialStateId:"s0",states:[{id:"s0",label:"Base",order:0,trigger:"initial",snapshot:{}}]}};
  const result=planLocalCopilot(p,{text:'النص: "جديد" حجم 70 ولونه أبيض',scope:"selection",activeSlideId:slide.id,legacyNodeId:"n1",locks:{content:true,design:true}});
  assert.equal(result.plan,undefined);
  assert.ok(result.notes.some(line=>line.includes("Locks")));
});

import { directLessonStoryboard, recomputeCoverage } from "../dist/src/core/lessonDirector.js";

test("Phase 20 Lesson Director keeps complete source coverage",()=>{
  const source=`الدرس: التحولات الكبرى\nأولًا: المجتمع\nينقسم إلى:\n- الإدارة\n- الجيش\n- الحياة اليومية\n\nثانيًا: النتائج\n- زيادة الاستقرار\n- نمو التجارة`;
  const blueprint=analyzeLessonContent(source,"exact");
  const storyboard=directLessonStoryboard(blueprint,{density:"balanced",style:"history",sourcePolicy:"exact",visualDiversity:"balanced",interactionPreference:"guided-clicks",mediaPreference:"balanced"});
  assert.equal(storyboard.director.coverage.coveragePercent,100);
  assert.equal(storyboard.director.coverage.uncovered,0);
  assert.equal(storyboard.director.coverage.mustKeepUncovered,0);
  assert.ok(storyboard.cards.every(card=>card.director));
});

test("Phase 20 recognizes division content as branch-map recipe",()=>{
  const blueprint=analyzeLessonContent(`الدرس: المجتمع\nأولًا: عناصر المجتمع\nينقسم إلى:\n- سكان المدن\n- سكان الريف\n- البدو`,"exact");
  const storyboard=directLessonStoryboard(blueprint,{density:"balanced",style:"auto",sourcePolicy:"exact",visualDiversity:"balanced",interactionPreference:"progressive",mediaPreference:"balanced"});
  const branch=storyboard.cards.find(card=>card.director?.recipeId==="branch-map");
  assert.ok(branch);
  assert.equal(branch.items.length,3);
  assert.deepEqual(branch.director.revealGroups,[[0],[1],[2]]);
});

test("Phase 20 guided clicks group teaching items instead of forcing one click per DOM item",()=>{
  const blueprint=analyzeLessonContent(`الدرس: الأسباب\nأولًا: أسباب التغير\n- السبب الأول\n- السبب الثاني\n- السبب الثالث\n- السبب الرابع`,"exact");
  const storyboard=directLessonStoryboard(blueprint,{density:"balanced",style:"auto",sourcePolicy:"exact",interactionPreference:"guided-clicks",visualDiversity:"balanced",mediaPreference:"text-first"});
  const card=storyboard.cards.find(item=>item.type==="bullets");
  assert.ok(card?.director);
  assert.deepEqual(card.director.revealGroups,[[0,1],[2,3]]);
});

test("Phase 20 generated point scenes use independently editable reveal elements",()=>{
  const blueprint=analyzeLessonContent(`الدرس: نتائج\nأولًا: النتائج\n- نتيجة أولى\n- نتيجة ثانية\n- نتيجة ثالثة`,"exact");
  const storyboard=directLessonStoryboard(blueprint,{density:"balanced",style:"auto",sourcePolicy:"exact",interactionPreference:"progressive",visualDiversity:"balanced",mediaPreference:"text-first"});
  const card=storyboard.cards.find(item=>item.type==="bullets");
  card.director.recipeId="points-stack";
  const built=buildLessonCommands(blueprint,storyboard,0);
  const p=applyCommand(project(),built.command);
  const slide=p.slides.find(item=>item.elements.some(element=>element.name.startsWith("نقطة ")));
  assert.ok(slide);
  const pointElements=slide.elements.filter(element=>element.name.startsWith("نقطة "));
  assert.equal(pointElements.length,3);
  assert.deepEqual(pointElements.map(element=>element.animation.revealOrder),[1,2,3]);
  assert.ok(pointElements.every(element=>element.contentSource?.generatedBy==="lesson-director-v2"));
});

test("Phase 20 deleting storyboard content updates coverage and protects Must Keep",()=>{
  const blueprint=analyzeLessonContent(`الدرس: حماية المصدر\nأولًا: الأساس\n★ معلومة أساسية\n- نقطة إضافية`,"exact");
  const mustKeep=blueprint.sections.flatMap(s=>s.blocks).find(b=>b.mustKeep);
  assert.ok(mustKeep);
  const storyboard=directLessonStoryboard(blueprint,{density:"balanced",style:"auto",sourcePolicy:"exact"});
  storyboard.cards=storyboard.cards.filter(card=>!card.sourceBlockIds.includes(mustKeep.id));
  const coverage=recomputeCoverage(blueprint,storyboard);
  assert.equal(coverage.mustKeepUncovered,1);
  assert.ok(coverage.coveragePercent<100);
});

import { gridRects, splitMediaLayout, branchLayout, withinCanvas } from "../dist/src/core/constraintLayout.js";
import { extractDocxText } from "../dist/src/import/documentText.js";

test("Phase 20 Constraint Layout keeps generated recipe rectangles inside the lesson canvas",()=>{
  const rects=[...gridRects(6,3),...splitMediaLayout(5).contentRects,splitMediaLayout(5).mediaRect,...branchLayout(4).children];
  assert.ok(rects.length>10);
  assert.ok(rects.every(rect=>withinCanvas(rect)));
});

test("Phase 20 DOCX ingestion extracts paragraphs and list items locally",async()=>{
  const file=readFileSync(new URL("../examples/phase20-docx-sample.docx",import.meta.url));
  const buffer=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength);
  const result=await extractDocxText(buffer,"lesson.docx");
  assert.equal(result.kind,"docx");
  assert.match(result.text,/الدرس الثالث/);
  assert.match(result.text,/- السبب الأول/);
  assert.ok(result.confidence>=90);
});

import { resolveLessonDirectorBrief } from "../dist/src/core/lessonDirector.js";

test("Phase 20 Arabic director brief overrides deterministic planning controls",()=>{
  const parsed=resolveLessonDirectorBrief({density:"balanced",style:"auto",sourcePolicy:"exact",visualDiversity:"balanced",interactionPreference:"guided-clicks",mediaPreference:"balanced"},"خلي كل نقطة تظهر بضغطة، تنوع بصري كبير، الصور مهمة، والشرح تفصيلي تاريخي");
  assert.equal(parsed.options.interactionPreference,"progressive");
  assert.equal(parsed.options.visualDiversity,"high");
  assert.equal(parsed.options.mediaPreference,"visual-first");
  assert.equal(parsed.options.density,"detailed");
  assert.equal(parsed.options.style,"history");
  assert.ok(parsed.understood.length>=4);
});

test("Phase 20 guided reveal groups compile into shared reveal orders",()=>{
  const blueprint=analyzeLessonContent(`الدرس: التدرج\nأولًا: النقاط\n- واحد\n- اثنان\n- ثلاثة\n- أربعة`,"exact");
  const storyboard=directLessonStoryboard(blueprint,{density:"balanced",style:"auto",sourcePolicy:"exact",interactionPreference:"guided-clicks",mediaPreference:"text-first",visualDiversity:"balanced"});
  const card=storyboard.cards.find(item=>item.type==="bullets");
  card.director.recipeId="points-stack";
  const built=buildLessonCommands(blueprint,storyboard,0);
  const p=applyCommand(project(),built.command);
  const slide=p.slides.find(item=>item.elements.some(element=>element.name==="نقطة 4"));
  const orders=slide.elements.filter(element=>element.name.startsWith("نقطة ")).map(element=>element.animation.revealOrder);
  assert.deepEqual(orders,[1,1,2,2]);
});


test("v1.15.3 slide revision counters follow undo and redo without serializing the slide",()=>{
  const store=new ProjectStore(project());
  const slideId=store.get().slides[0].id;
  const elementId=store.get().slides[0].elements[0].id;
  assert.equal(store.getSlideRevision(slideId),0);
  store.dispatch({type:"element.move",slideId,elementId,x:321,y:222});
  const changed=store.getSlideRevision(slideId);
  assert.ok(changed>0);
  store.undo();
  assert.equal(store.getSlideRevision(slideId),0);
  store.redo();
  assert.equal(store.getSlideRevision(slideId),changed);
});

test("v1.15.3 text auto-fit is an explicit command and remains undoable",()=>{
  const store=new ProjectStore(project());
  const slideId=store.get().slides[0].id;
  const text=makeTextElement("نص طويل");
  store.dispatch({type:"element.add",slideId,element:text});
  store.dispatch({type:"text.setAutoFit",slideId,elementId:text.id,autoFit:true});
  assert.equal(store.get().slides[0].elements.find(e=>e.id===text.id).autoFit,true);
  store.undo();
  assert.equal(store.get().slides[0].elements.find(e=>e.id===text.id).autoFit,undefined);
});

test("v1.15.3 slide.replace recovery command changes one slide without touching siblings",()=>{
  let p=project();
  const second=makeSlide("Sibling");
  p=applyCommand(p,{type:"slide.add",slide:second});
  const first=p.slides[0];
  const replacement=structuredClone(first);replacement.name="Draft replacement";
  const next=applyCommand(p,{type:"slide.replace",slideId:first.id,slide:replacement});
  assert.equal(next.slides[0].name,"Draft replacement");
  assert.equal(next.slides[1].name,"Sibling");
});

test("v1.15.4 interaction timing history stores only the touched legacy state",()=>{
  const p=project();
  const slide=p.slides[0];
  const huge="<div>"+"x".repeat(220_000)+"</div>";
  slide.source={kind:"legacy-html",legacyInteraction:{version:1,template:{kind:"html",label:"legacy",html:"<!doctype html><body></body>",exact:false},initialStateId:"s0",states:Array.from({length:10},(_,i)=>({id:`s${i}`,label:`S${i}`,order:i,trigger:i===0?"initial":"click",snapshot:{capturedBodyHtml:huge+String(i)}}))}};
  const store=new ProjectStore(p);
  store.dispatch({type:"legacy.interactionStateUpdate",slideId:slide.id,stateId:"s5",trigger:"auto",delayMs:500,atMs:1200});
  const diag=store.getHistoryDiagnostics();
  assert.ok(diag.undoBytes<1_500_000,`history unexpectedly cloned the complete interaction: ${diag.undoBytes}`);
  assert.equal(store.get().slides[0].source.legacyInteraction.states[5].trigger,"auto");
  store.undo();
  assert.equal(store.get().slides[0].source.legacyInteraction.states[5].trigger,"click");
});

test("v1.15.4 history has a hard memory budget for repeated large legacy edits",()=>{
  const p=project();
  const slide=p.slides[0];
  const body="<section>"+"y".repeat(350_000)+"</section>";
  slide.source={kind:"legacy-html",legacyInteraction:{version:1,template:{kind:"html",label:"legacy",html:"<!doctype html><body></body>",exact:false},initialStateId:"s0",states:[{id:"s0",label:"Base",order:0,trigger:"initial",snapshot:{capturedBodyHtml:body}},{id:"s1",label:"Click",order:1,trigger:"click",snapshot:{capturedBodyHtml:body+"1"}}]}};
  const store=new ProjectStore(p);
  for(let i=0;i<120;i++)store.dispatch({type:"legacy.interactionStateUpdate",slideId:slide.id,stateId:"s1",trigger:i%2?"click":"auto",delayMs:i*10,atMs:i*100});
  const diag=store.getHistoryDiagnostics();
  assert.ok(diag.undoBytes<=50*1024*1024,`history budget exceeded: ${diag.undoBytes}`);
  assert.ok(diag.undoEntries<=50);
});

test("v1.15.4 compact captured target DOM keeps assets in publish, copy and cleanup", async()=>{
  const {analyzeAssets}=await import("../dist/src/core/assetManager.js");
  const p=project(),slide=p.slides[0];
  p.assets.push({id:"target-only",kind:"image",fileName:"target.png",dataUrl:"data:image/png;base64,AA=="});
  slide.source={kind:"legacy-html",preserveOriginalLayout:true,fidelity:{score:100,grade:"HIGH",signals:["exact"],warnings:[],reference:{kind:"exact-html",label:"Original",html:'<div class="screen ecs-exact-target">base</div>',exact:true}},legacyInteraction:{version:1,template:{kind:"exact-html",label:"Exact",html:'<div class="screen ecs-exact-target">base</div>',exact:true},initialStateId:"s0",states:[
    {id:"s0",label:"base",order:0,trigger:"initial",snapshot:{capturedTargetHtml:'<div class="screen ecs-capture-target">base</div>'}},
    {id:"s1",label:"click",order:1,trigger:"click",snapshot:{capturedTargetHtml:'<div class="screen ecs-capture-target"><img src="ecs-project-asset://target-only"></div>'}},
  ]}};
  const analysis=analyzeAssets(p);
  assert.equal(analysis.unused.some(asset=>asset.id==="target-only"),false);
  const show=compilePublishedShow(p).show;
  assert.ok(show.assets.some(asset=>asset.id==="target-only"));
  assert.match(show.slides[0].legacy.interaction.states[1].snapshot.capturedTargetHtml,/target-only/);
  const payload=portableSlide(p,slide.id);
  assert.equal(payload.assets.length,1);
  const materialized=materializePortableSlide(payload);
  const remapped=materialized.assets[0].id;
  assert.notEqual(remapped,"target-only");
  assert.match(materialized.slide.source.legacyInteraction.states[1].snapshot.capturedTargetHtml,new RegExp(`ecs-project-asset://${remapped}`));
});

test("v1.15.4 oversized single history checkpoint is dropped instead of exceeding the memory cap",()=>{
  const p=project();
  const slide=p.slides[0];
  const huge="<main>"+"z".repeat(52*1024*1024)+"</main>";
  slide.source={kind:"legacy-html",legacyInteraction:{version:1,template:{kind:"html",label:"legacy",html:"<main>base</main>",exact:false},initialStateId:"s0",states:[{id:"s0",label:"base",order:0,trigger:"initial",snapshot:{capturedTargetHtml:"<main>base</main>"}},{id:"s1",label:"click",order:1,trigger:"click",snapshot:{capturedTargetHtml:huge}}]}};
  const store=new ProjectStore(p);
  store.dispatch({type:"legacy.interactionStateUpdate",slideId:slide.id,stateId:"s1",trigger:"auto",delayMs:100});
  const diag=store.getHistoryDiagnostics();
  assert.equal(diag.undoEntries,0);
  assert.equal(diag.undoBytes,0);
  assert.equal(store.get().slides[0].source.legacyInteraction.states[1].trigger,"auto");
});

test("v1.15.5 published show parser rejects duplicate slide ids and unsafe geometry", () => {
  const p=makeProject("show safety");
  const {show}=compilePublishedShow(p);
  const duplicate=structuredClone(show); duplicate.slides.push(structuredClone(duplicate.slides[0]));
  assert.throws(()=>parsePublishedShowText(JSON.stringify(duplicate)),/Slide ID/);
  const bad=structuredClone(show); bad.slides[0].elements=[{id:"bad",type:"Text",name:"bad",rect:{x:0,y:0,width:-1,height:10,rotation:0},rotation:0,opacity:1,zIndex:1,locked:false,visible:true,text:"x",fontFamily:"Cairo",fontSize:20,fontWeight:400,color:"#fff",align:"right",lineHeight:1.2,autoFit:false}];
  assert.throws(()=>parsePublishedShowText(JSON.stringify(bad)),/هندسة عنصر/);
});

test("v1.15.5 published show parser rejects excessive interaction states", () => {
  const p=makeProject("show states");
  const {show}=compilePublishedShow(p);
  show.slides[0].legacy={reference:{kind:"exact-html",label:"x",html:"<main></main>",exact:true},patches:[],interaction:{version:1,template:{kind:"exact-html",label:"x",html:"<main></main>",exact:true},initialStateId:"s0",states:Array.from({length:2001},(_,i)=>({id:`s${i}`,label:`S${i}`,order:i,trigger:i?"click":"initial",snapshot:{}}))}};
  assert.throws(()=>parsePublishedShowText(JSON.stringify(show)),/حالات التفاعل/);
});
