import type { LegacyFidelity, LegacyReference } from "../core/types.js";

export type FidelitySignals={
  structured:boolean;
  hasTitle:boolean;
  hasTheme:boolean;
  hasMedia:boolean;
  hasKnownLayout:boolean;
  dynamicState?:boolean;
};

export function scoreFidelity(signals:FidelitySignals){
  let score=15;
  if(signals.structured)score+=30;
  if(signals.hasTitle)score+=15;
  if(signals.hasTheme)score+=15;
  if(signals.hasMedia)score+=10;
  if(signals.hasKnownLayout)score+=15;
  if(signals.dynamicState)score-=25;
  return Math.max(0,Math.min(100,score));
}

export function fidelityGrade(score:number):LegacyFidelity["grade"]{
  return score>=80?"HIGH":score>=55?"MEDIUM":"LOW";
}

function stripDangerous(root:Element){
  root.querySelectorAll("script,iframe,object,embed,link[rel='preload'],link[rel='modulepreload']").forEach(node=>node.remove());
  root.querySelectorAll<HTMLElement>("*").forEach(node=>{
    for(const attr of Array.from(node.attributes)){
      if(/^on/i.test(attr.name))node.removeAttribute(attr.name);
    }
  });
}

function styleText(doc:Document){
  const css=Array.from(doc.querySelectorAll("style")).map(style=>style.textContent??"").join("\n");
  // Avoid duplicating multi-megabyte data-URI artwork into every slide reference.
  // Embedded <img> sources inside the screen itself are preserved; giant CSS data URLs are omitted from the reference only.
  return css.replace(/url\(\s*(["']?)data:[\s\S]*?\1\s*\)/gi,"none");
}


function stripExecutablePreserveFrames(root:Element){
  root.querySelectorAll("script,object,embed,link[rel='preload'],link[rel='modulepreload']").forEach(node=>node.remove());
  root.querySelectorAll<HTMLElement>("*").forEach(node=>{
    for(const attr of Array.from(node.attributes)){
      if(/^on/i.test(attr.name))node.removeAttribute(attr.name);
    }
  });
}

/**
 * Exact standalone reference: keeps the original document/CSS intact and only
 * selects the requested legacy screen. No synthetic stage/layout is created.
 */
export function buildExactStandaloneScreenReference(doc:Document,screenIndex:number,title:string):LegacyReference{
  const sourceScreens=Array.from(doc.querySelectorAll<HTMLElement>(".screen"));
  const sourceScreen=sourceScreens[screenIndex];
  if(!sourceScreen)return buildExactDocumentReference("<!doctype html>"+doc.documentElement.outerHTML,title);

  // Keep the original shell that actually controls sizing/centering (usually
  // .viewport > .stage), but include only the requested screen. This avoids
  // duplicating every screen/media asset inside every slide reference while
  // preserving the original CSS and wrapper geometry.
  const shellSource=sourceScreen.closest(".viewport")||sourceScreen.closest(".stage")||sourceScreen.parentElement||sourceScreen;
  const shell=shellSource.cloneNode(true) as HTMLElement;
  const shellScreens=Array.from(shell.querySelectorAll<HTMLElement>(".screen"));
  const localIndex=Math.max(0,sourceScreens.filter(s=>shellSource.contains(s)).indexOf(sourceScreen));
  shellScreens.forEach((candidate,index)=>{
    if(index!==localIndex){
      // Keep a lightweight sibling placeholder. Removing sibling screens can
      // change :nth-child/grid/flex selectors and move absolute media away from
      // its true legacy position. The placeholder preserves the original DOM
      // geometry/order without duplicating heavy images, video or text.
      candidate.innerHTML="";candidate.classList.remove("active");candidate.classList.add("ecs-exact-placeholder");
      candidate.setAttribute("aria-hidden","true");candidate.style.visibility="hidden";candidate.style.pointerEvents="none";
      return;
    }
    candidate.classList.add("active","ecs-exact-target");
    candidate.style.removeProperty("display");
    candidate.style.removeProperty("visibility");
    candidate.style.removeProperty("opacity");
  });
  stripExecutablePreserveFrames(shell);

  const cloneDoc=document.implementation.createHTMLDocument(title);
  for(const attr of Array.from(doc.documentElement.attributes))cloneDoc.documentElement.setAttribute(attr.name,attr.value);
  cloneDoc.head.innerHTML=doc.head.innerHTML;
  stripExecutablePreserveFrames(cloneDoc.head);
  for(const attr of Array.from(doc.body.attributes))cloneDoc.body.setAttribute(attr.name,attr.value);
  cloneDoc.body.innerHTML="";
  cloneDoc.body.appendChild(cloneDoc.importNode(shell,true));
  const style=cloneDoc.createElement("style");
  style.setAttribute("data-ecs-exact","1");
  style.textContent=`.screen.ecs-exact-target{opacity:1!important;visibility:visible!important;pointer-events:none!important}`;
  cloneDoc.head.appendChild(style);
  return {kind:"exact-html",label:title,html:"<!doctype html>"+cloneDoc.documentElement.outerHTML,exact:true};
}

/** Exact fallback for arbitrary HTML that does not match a known ECS DNA. */
export function buildExactDocumentReference(html:string,title:string):LegacyReference{
  const doc=new DOMParser().parseFromString(html,"text/html");
  stripExecutablePreserveFrames(doc.documentElement);
  return {kind:"exact-html",label:title,html:"<!doctype html>"+doc.documentElement.outerHTML,exact:true};
}
export function buildStandaloneReference(doc:Document,screen:Element,title:string):LegacyReference{
  const clone=screen.cloneNode(true) as Element;
  stripDangerous(clone);
  clone.classList.add("active");
  const topbar=doc.querySelector(".topbar")?.cloneNode(true) as Element|null;
  const bottombar=doc.querySelector(".bottombar")?.cloneNode(true) as Element|null;
  if(topbar)stripDangerous(topbar);if(bottombar)stripDangerous(bottombar);
  const css=styleText(doc);
  const html=`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}\nhtml,body{margin:0;width:100%;height:100%;overflow:hidden;background:#101522}body{display:grid;place-items:center}.stage{position:relative!important;width:100vw!important;height:56.25vw!important;max-height:100vh!important;max-width:177.7778vh!important;overflow:hidden!important}.screen-wrap{position:absolute!important;inset:6.8% 0 6.4%!important}.screen{opacity:1!important;visibility:visible!important;pointer-events:none!important}.screen.active{opacity:1!important;visibility:visible!important}.ecs-ref-badge{position:absolute;left:12px;top:10px;z-index:999999;padding:6px 9px;border-radius:999px;background:rgba(17,24,39,.72);color:#fff;font:700 11px Segoe UI,Tahoma,sans-serif}</style></head><body><div class="stage">${topbar?.outerHTML??""}<div class="screen-wrap">${clone.outerHTML}</div>${bottombar?.outerHTML??""}<div class="ecs-ref-badge">LEGACY REFERENCE</div></div></body></html>`;
  return {kind:"html",label:title,html};
}

function escHtml(value:string){return value.replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));}

export function buildHistoryReference(step:{title?:string;section?:string;main_lines?:string[];bullets?:string[];lead?:string;explain?:string;question?:string;note?:string;scene?:string;image?:string},title:string):LegacyReference{
  const lines=(step.main_lines??step.bullets??[]).filter(Boolean);
  const content=[step.lead,...lines].filter(Boolean) as string[];
  const html=`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:#08131E;color:#EAF1F7;font-family:Segoe UI,Tahoma,Arial,sans-serif}.ref{width:100%;height:100%;padding:5.5% 7%;position:relative;overflow:hidden;background:radial-gradient(circle at 80% 18%,rgba(239,195,111,.10),transparent 32%),#08131E}.tag{display:inline-flex;padding:6px 10px;border:1px solid #29445F;border-radius:999px;color:#8FB4D1;font-size:13px;font-weight:700}.title{margin:20px 0 16px;font-size:42px;line-height:1.3;color:#EFC36F;font-weight:800}.grid{display:grid;grid-template-columns:1.2fr .8fr;gap:24px}.list{display:grid;gap:10px}.item{padding:12px 14px;border-radius:12px;background:#102235;border:1px solid #29445F;font-size:20px;line-height:1.6}.side{display:grid;gap:14px}.card{padding:17px;border-radius:16px;background:#102235;border:1px solid #29445F;border-right:5px solid #EFC36F}.card b{display:block;color:#F3D9A0;margin-bottom:8px}.card p{margin:0;line-height:1.7}.warn{position:absolute;left:16px;bottom:14px;padding:7px 10px;border-radius:999px;background:rgba(239,195,111,.12);color:#EFC36F;border:1px solid rgba(239,195,111,.25);font-size:11px;font-weight:800}</style></head><body><div class="ref">${step.section?`<span class="tag">${escHtml(step.section)}</span>`:""}<div class="title">${escHtml(step.title||title)}</div><div class="grid"><div class="list">${content.map(line=>`<div class="item">${escHtml(line)}</div>`).join("")||`<div class="item">تم استخراج هذه الحالة من steps/rawSteps.</div>`}</div><div class="side">${step.explain?`<div class="card"><b>الشرح</b><p>${escHtml(step.explain)}</p></div>`:""}${step.question?`<div class="card"><b>سؤال</b><p>${escHtml(step.question)}</p></div>`:""}${step.note?`<div class="card"><b>ملاحظة</b><p>${escHtml(step.note)}</p></div>`:""}</div></div><div class="warn">DNA-RECONSTRUCTED REFERENCE · ليس Screenshot Pixel-perfect</div></div></body></html>`;
  return {kind:"dna-reconstruction",label:title,html};
}

export function makeFidelity(signals:FidelitySignals,reference:LegacyReference,warnings:string[]=[],matched:string[]=[]):LegacyFidelity{
  const score=scoreFidelity(signals);
  return {score,grade:fidelityGrade(score),matchedSignals:matched,warnings,reference};
}
