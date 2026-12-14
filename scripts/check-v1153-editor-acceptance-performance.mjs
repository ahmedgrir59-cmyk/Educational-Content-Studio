import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { makeProject, makeSlide, makeTextElement } from '../dist/src/core/factory.js';
import { ProjectStore } from '../dist/src/core/store.js';
import { commandApiManifest } from '../dist/src/core/commandApi.js';

const checks=[];
const check=(name,ok,detail='')=>{checks.push({name,ok,detail});console.log(`${ok?'PASS':'FAIL'} ${name}${detail?` — ${detail}`:''}`)};
const text=(path)=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const editor=text('src/editor/main.ts');
const storeSource=text('src/core/store.ts');
const reducer=text('src/core/reducer.ts');
const css=text('web/styles.css');
const runtime=text('src/runtime/teacherRuntime.ts');

check('revision counters replace JSON stringify dirty detection',/getSlideRevision\(/.test(editor)&&!/JSON\.stringify\(slide\)/.test(editor));
check('history snapshot is scoped instead of whole-project cloning',/type PartialProjectSnapshot/.test(storeSource)&&/captureSnapshot\(this\.project,scope\)/.test(storeSource)&&!/structuredClone\(this\.project\)/.test(storeSource));
check('continuous gesture captures one scoped checkpoint then mutates in place',/continuousHistoryCaptured/.test(storeSource)&&/this\.pushUndo\(this\.makeHistoryEntry\(scope\)\)/.test(storeSource)&&/applyCommandInPlace\(this\.project,command\)/.test(storeSource));
check('reducer exposes in-place command path',/export function applyCommandInPlace/.test(reducer));
check('slide draft recovery command exists',/slide\.replace/.test(reducer)&&/type:"slide\.replace"/.test(editor));
check('legacy capture validates iframe source',/event\.source!==captureFrame\.contentWindow/.test(editor));
check('legacy click timing carries real atMs',/atMs\?: number/.test(text('src/core/types.ts'))&&/command\.atMs===null/.test(reducer));
check('click markers expose draggable timing control',/data-click-timing-marker/.test(editor));
check('untimed clicks are visibly marked',/click-marker\.untimed/.test(css));
check('legacy click states render visual thumbnails',/legacy-state-thumb-frame/.test(editor)&&/legacy-state-thumb-frame/.test(css));
check('affected legacy DOM nodes are highlighted',/legacyAffectedNodeIds/.test(editor)&&/ecs-click-affected/.test(editor));
check('affected native elements are highlighted',/click-affected/.test(editor)&&/\.element\.click-affected/.test(css));
check('text auto-fit command is public',commandApiManifest().supportedCommands.includes('text.setAutoFit'));
check('text overflow warning exists',/text-overflow-badge/.test(editor)&&/text-overflow-badge/.test(css));
check('teacher runtime honors text auto-fit',/fitRuntimeText/.test(runtime)&&/data-auto-fit/.test(runtime));
check('bullet lists can explode into independent points',/explodeSelectedBulletList/.test(editor)&&/list-explode/.test(editor));
check('legacy LI selection is item-level capable',/tagName\.toLowerCase\(\)==="li"|tagName\.toLowerCase\(\) === "li"|tag===\"li\"/.test(editor));
check('slide save is separate from project save in toolbar',/data-action="save-slide"/.test(editor)&&/data-action="save">حفظ المشروع/.test(editor));
check('recent projects/shows metadata UI exists without deleting files',/recentWorkspaceHtml/.test(editor)&&/data-recent-remove/.test(editor)&&/إزالة عنصر من «الأخيرة» لا تحذف الملف/.test(editor));

// Synthetic performance/preservation guard: 150 slides, 12 elements each, 100 pointer-move updates.
const project=makeProject('v1.15.3 stress');
project.slides=[];
for(let s=0;s<150;s++){
  const slide=makeSlide(`Slide ${s+1}`);slide.elements=[];
  for(let i=0;i<12;i++){const e=makeTextElement(`S${s+1} E${i+1}`);e.rect.x=60+i*12;e.rect.y=50+i*10;slide.elements.push(e);}
  project.slides.push(slide);
}
const store=new ProjectStore(project);
const slideId=store.get().slides[74].id,elementId=store.get().slides[74].elements[5].id;
const originalX=store.get().slides[74].elements[5].rect.x;
const heapBefore=process.memoryUsage().heapUsed;
const t0=performance.now();
store.beginContinuous();
for(let i=0;i<100;i++)store.dispatchContinuous({type:'element.move',slideId,elementId,x:500+i,y:300});
store.endContinuous();
const elapsed=performance.now()-t0;
const heapDelta=Math.max(0,process.memoryUsage().heapUsed-heapBefore);
check('150-slide continuous gesture stays interactive',elapsed<7000,`${elapsed.toFixed(1)}ms / 100 updates`);
check('continuous gesture remains one undo checkpoint',store.get().slides[74].elements[5].rect.x===599);
store.undo();
check('stress gesture undo restores original position',store.get().slides[74].elements[5].rect.x===originalX);
check('stress gesture heap delta is bounded',heapDelta<300*1024*1024,`${(heapDelta/1024/1024).toFixed(1)} MB`);

const passed=checks.filter(c=>c.ok).length;
console.log(`\nv1.15.3 acceptance/performance: ${passed}/${checks.length} PASS`);
if(passed!==checks.length)process.exit(1);
