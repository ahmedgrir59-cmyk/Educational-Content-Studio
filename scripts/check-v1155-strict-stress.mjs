import {performance} from 'node:perf_hooks';
import {makeProject,makeSlide,makeTextElement} from '../dist/src/core/factory.js';
import {ProjectStore} from '../dist/src/core/store.js';
import {createCommandPlan,reviewCommandPlan} from '../dist/src/core/commandApi.js';

function fail(msg){console.error('FAIL ',msg);process.exit(1)}
function pass(msg,detail=''){console.log('PASS ',msg,detail?`— ${detail}`:'')}

const p=makeProject('strict stress');
for(let i=1;i<300;i++)p.slides.push(makeSlide(`S${i+1}`));
for(const slide of p.slides){
  for(let i=0;i<20;i++){const e=makeTextElement('س'.repeat(4000));e.name=`E${i}`;e.rect.x=i*4;e.rect.y=i*3;slide.elements.push(e);}
}
const commands=p.slides.slice(0,220).map((slide,i)=>({type:'slide.rename',slideId:slide.id,name:`R${i}`}));
const plan=createCommandPlan(p,'strict-220',commands);
const before=process.memoryUsage().heapUsed,t0=performance.now();
const review=reviewCommandPlan(p,plan,{includeProjectedProject:false});
const elapsed=performance.now()-t0,heap=(process.memoryUsage().heapUsed-before)/1024/1024;
if(!review.valid||review.projectedProject!==undefined)fail('220-command review invalid/retained projected project');
if(elapsed>5000)fail(`220-command review too slow: ${elapsed.toFixed(1)}ms`);
if(heap>160)fail(`220-command review heap delta too high: ${heap.toFixed(1)}MB`);
pass('300-slide / 220-command review bounded',`${elapsed.toFixed(1)}ms / ${heap.toFixed(1)}MB heap delta`);

const gestureProject=makeProject('gesture');for(let i=1;i<200;i++)gestureProject.slides.push(makeSlide(`G${i+1}`));
const target=makeTextElement('move');gestureProject.slides[0].elements.push(target);const store=new ProjectStore(gestureProject);
const origin=store.get().slides[0].elements.find(e=>e.id===target.id);
if(!origin)fail('continuous gesture target missing before test');
const originX=origin.rect.x,originY=origin.rect.y;
store.beginContinuous();const g0=performance.now();for(let i=0;i<1000;i++)store.dispatchContinuous({type:'element.move',slideId:gestureProject.slides[0].id,elementId:target.id,x:i,y:i});store.endContinuous();const ge=performance.now()-g0;
const diag=store.getHistoryDiagnostics();if(diag.undoEntries!==1||diag.undoBytes>48*1024*1024)fail(`continuous gesture history bad: ${JSON.stringify(diag)}`);
store.undo();const restored=store.get().slides[0].elements.find(e=>e.id===target.id);if(!restored||restored.rect.x!==originX||restored.rect.y!==originY)fail(`continuous gesture undo did not restore origin: expected ${originX},${originY} got ${restored?.rect.x},${restored?.rect.y}`);
pass('1000-step gesture is one bounded undo',`${ge.toFixed(1)}ms / ${(diag.undoBytes/1024).toFixed(1)}KB history`);

const legacy=makeProject('legacy history');const slide=legacy.slides[0];
const states=Array.from({length:80},(_,i)=>({id:`st-${i}`,label:i?'click':'base',order:i,trigger:i?'click':'initial',snapshot:{capturedTargetHtml:`<section>${'x'.repeat(220_000)}${i}</section>`}}));
slide.source={kind:'legacy-html',preserveOriginalLayout:true,legacyInteraction:{version:1,template:{kind:'exact-html',label:'x',html:'<!doctype html><body></body>',exact:true},initialStateId:states[0].id,states}};
const ls=new ProjectStore(legacy);const l0=performance.now();for(let i=0;i<260;i++){const st=states[1+(i%79)];ls.dispatch({type:'legacy.interactionStateUpdate',slideId:slide.id,stateId:st.id,trigger:'click',atMs:i*100});}const le=performance.now()-l0;const ld=ls.getHistoryDiagnostics();
if(ld.undoEntries>50||ld.undoBytes>48*1024*1024)fail(`legacy history cap exceeded: ${JSON.stringify(ld)}`);
pass('Legacy heavy-state history obeys caps',`${le.toFixed(1)}ms / ${ld.undoEntries} entries / ${(ld.undoBytes/1024/1024).toFixed(1)}MB`);

console.log('\nv1.15.5 strict stress: PASS');
