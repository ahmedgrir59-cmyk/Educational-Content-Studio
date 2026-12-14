import type { Asset, LegacyReference } from "./types.js";
import { prepareLegacyReferenceHtmlFromAssets } from "./legacyPatches.js";

export const ECS_LEGACY_CAPTURE_MESSAGE = "ecs-legacy-capture" as const;
const ECS_LEGACY_CAPTURE_CHILD = "ecs-legacy-capture-child" as const;

export type LegacyCapturedMediaState = {
  kind: "audio" | "video";
  src: string;
  id?: string;
  nodeId?: string;
  currentTime: number;
  duration?: number;
  paused: boolean;
  volume: number;
  loop: boolean;
  autoplay: boolean;
};

export type LegacyCaptureMessage = {
  type: typeof ECS_LEGACY_CAPTURE_MESSAGE;
  channel: string;
  reason: "initial" | "click" | "settled" | "mutation" | "media";
  /** Full-body fallback for arbitrary legacy documents without a .screen target. */
  bodyHtml?: string;
  /** Compact target-screen snapshot used by multi-screen lessons. */
  targetHtml?: string;
  title?: string;
  elapsedMs?: number;
  media?: LegacyCapturedMediaState[];
};

/**
 * Keep the complete legacy runtime DOM so its JavaScript can continue to resolve
 * sibling screens/global counters. We only mark the requested screen as the
 * capture target instead of deleting the rest of the presentation.
 */
export function isolateLegacyCaptureScreenReference(reference:LegacyReference,screenIndex:number,label?:string):LegacyReference{
  if(typeof DOMParser==="undefined")return {...reference,label:label??reference.label};
  const doc=new DOMParser().parseFromString(reference.html,"text/html");
  const screens=Array.from(doc.querySelectorAll<HTMLElement>(".screen"));
  const target=screens[screenIndex];
  if(!target)return {...reference,label:label??reference.label};
  screens.forEach((screen,index)=>{
    screen.classList.toggle("ecs-capture-target",index===screenIndex);
    if(index===screenIndex){screen.classList.add("active");screen.classList.remove("hidden","hide","is-hidden");screen.removeAttribute("hidden");screen.style.removeProperty("display");screen.style.removeProperty("visibility");screen.style.removeProperty("opacity");}
    else screen.classList.remove("active");
  });
  doc.body.setAttribute("data-ecs-capture-screen-index",String(screenIndex));
  const style=doc.createElement("style");
  style.setAttribute("data-ecs-capture-target","1");
  style.textContent=`.screen.ecs-capture-target{opacity:1!important;visibility:visible!important}`;
  doc.head.appendChild(style);
  return {...reference,label:label??reference.label,html:"<!doctype html>"+doc.documentElement.outerHTML};
}

export function legacyRuntimeSignals(html:string){
  if(typeof DOMParser==="undefined"){
    const scripts=(html.match(/<script\b/gi)??[]).length;
    const inlineHandlers=(html.match(/\son[a-z]+\s*=/gi)??[]).length;
    return {scripts,inlineHandlers,interactive:scripts>0||inlineHandlers>0};
  }
  const doc=new DOMParser().parseFromString(html,"text/html");
  const scripts=doc.querySelectorAll("script").length;
  let inlineHandlers=0;
  doc.querySelectorAll("*").forEach(el=>{for(const attr of Array.from(el.attributes))if(/^on/i.test(attr.name))inlineHandlers++;});
  return {scripts,inlineHandlers,interactive:scripts>0||inlineHandlers>0};
}

function bridgeSource(channel:string,nested:boolean){
  return `(()=>{\nconst CHANNEL=${JSON.stringify(channel)},TYPE=${JSON.stringify(ECS_LEGACY_CAPTURE_MESSAGE)},CHILD=${JSON.stringify(ECS_LEGACY_CAPTURE_CHILD)},NESTED=${nested?"true":"false"};\nconst START=performance.now();let last='',timer=0;const trackedMedia=new Set(),childBodies=new Map(),childMedia=new Map();\nconst normalizeTarget=()=>{try{const target=document.querySelector('.screen.ecs-capture-target');if(!target)return;document.querySelectorAll('.screen.active').forEach(el=>{if(el!==target)el.classList.remove('active')});target.classList.add('active');target.classList.remove('hidden','hide','is-hidden');target.removeAttribute('hidden');}catch{}};\nconst mediaState=m=>{try{const src=m.currentSrc||m.getAttribute?.('src')||m.querySelector?.('source')?.getAttribute('src')||m.src||'';return {kind:(m.tagName||'audio').toLowerCase()==='video'?'video':'audio',src:String(src||''),id:m.id||undefined,nodeId:m.getAttribute?.('data-ecs-node-id')||undefined,currentTime:Number.isFinite(m.currentTime)?m.currentTime:0,duration:Number.isFinite(m.duration)?m.duration:undefined,paused:!!m.paused,volume:Number.isFinite(m.volume)?m.volume:1,loop:!!m.loop,autoplay:!!m.autoplay}}catch{return null}};\nconst track=m=>{try{if(m&&typeof m.play==='function')trackedMedia.add(m)}catch{}return m};\ntry{const NativeAudio=window.Audio;const WrappedAudio=function(src){const m=src===undefined?new NativeAudio():new NativeAudio(src);return track(m)};WrappedAudio.prototype=NativeAudio.prototype;Object.setPrototypeOf(WrappedAudio,NativeAudio);window.Audio=WrappedAudio}catch{}\ntry{const nativePlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(...args){track(this);return nativePlay.apply(this,args)}}catch{}\nconst frameIndexForSource=source=>{try{return [...document.querySelectorAll('iframe')].findIndex(f=>f.contentWindow===source)}catch{return -1}};\nconst serializeFrames=(node,clone)=>{try{const srcFrames=[...node.querySelectorAll('iframe')],dstFrames=[...clone.querySelectorAll('iframe')];srcFrames.forEach((frame,i)=>{const out=dstFrames[i];if(!out)return;let nestedHtml='';try{const d=frame.contentDocument;if(d)nestedHtml='<!doctype html>'+d.documentElement.outerHTML}catch{}if(!nestedHtml){const frameIndex=frameIndexForSource(frame.contentWindow);nestedHtml=childBodies.get(frameIndex)||childBodies.get(i)||''}if(nestedHtml){out.removeAttribute('src');out.setAttribute('srcdoc',nestedHtml)}})}catch{}};\nconst serializeBody=()=>{try{const body=document.body;if(!body)return '';const clone=body.cloneNode(true);serializeFrames(body,clone);return clone.innerHTML}catch{return document.body?document.body.innerHTML:''}};\nconst serializeTarget=()=>{try{const target=document.querySelector('.screen.ecs-capture-target');if(!target)return '';const clone=target.cloneNode(true);serializeFrames(target,clone);return clone.outerHTML||''}catch{return ''}};\nconst collectMedia=()=>{const out=[];try{document.querySelectorAll('audio,video').forEach(m=>track(m));trackedMedia.forEach(m=>{const state=mediaState(m);if(state)out.push(state)});for(const arr of childMedia.values())for(const state of arr||[])out.push(state)}catch{}const seen=new Set();return out.filter(m=>{const k=[m.kind,m.src,m.id||'',m.nodeId||'',Math.round((m.currentTime||0)*10),m.paused].join('|');if(seen.has(k))return false;seen.add(k);return true})};\nconst payload=reason=>{normalizeTarget();const targetHtml=serializeTarget();return {reason,targetHtml:targetHtml||undefined,bodyHtml:targetHtml?'':serializeBody(),media:collectMedia(),elapsedMs:Math.max(0,Math.round(performance.now()-START))}};\nconst send=(reason,force=false)=>{try{const data=payload(reason),sig=(data.targetHtml||data.bodyHtml||'')+'\\n'+JSON.stringify(data.media.map(m=>[m.kind,m.src,m.paused,Math.round((m.currentTime||0)*10),m.volume]));if(!force&&sig===last)return;last=sig;if(NESTED){parent.postMessage({type:CHILD,channel:CHANNEL,...data},'*')}else{parent.postMessage({type:TYPE,channel:CHANNEL,title:document.title||'',...data},'*')}}catch{}};\nconst schedule=(reason='mutation',delay=70)=>{clearTimeout(timer);timer=setTimeout(()=>send(reason),delay)};\nwindow.addEventListener('message',e=>{const d=e.data;if(!d||d.type!==CHILD||d.channel!==CHANNEL)return;const i=frameIndexForSource(e.source);if(i>=0){const childHtml=typeof d.targetHtml==='string'&&d.targetHtml?d.targetHtml:(typeof d.bodyHtml==='string'?d.bodyHtml:'');if(childHtml)childBodies.set(i,'<!doctype html><html><body>'+childHtml+'</body></html>');if(Array.isArray(d.media))childMedia.set(i,d.media)}if(NESTED)schedule('settled',20);else schedule('settled',25)});\nwindow.addEventListener('load',()=>setTimeout(()=>{normalizeTarget();document.querySelectorAll('audio,video').forEach(track);send('initial',true)},35),{once:true});\nfor(const ev of ['click','change','input','keyup'])document.addEventListener(ev,()=>{schedule(ev==='click'?'click':'settled',10);schedule('settled',180)},true);\nfor(const ev of ['play','pause','ended','loadedmetadata','seeked','volumechange'])document.addEventListener(ev,e=>{track(e.target);schedule('media',30)},true);\nconst installObserver=()=>{try{if(!document.body)return;new MutationObserver(()=>schedule('mutation',75)).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style','hidden','src','aria-hidden']})}catch{}};\nif(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installObserver,{once:true});else installObserver();\n})();`;
}

/** Browser-test/diagnostic hook. The returned script contains no project data. */
export function legacyCaptureBridgeScript(channel:string,nested=false){return bridgeSource(channel,nested);}

function appendCaptureBridge(doc:Document,channel:string,nested=false){
  doc.querySelectorAll('meta[http-equiv="Content-Security-Policy"]').forEach(node=>node.remove());
  const meta=doc.createElement("meta");
  meta.httpEquiv="Content-Security-Policy";
  meta.content="default-src 'none'; img-src data: blob:; media-src data: blob:; font-src data:; style-src 'unsafe-inline' data:; script-src 'unsafe-inline' data:; connect-src 'none'; frame-src data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
  doc.head.prepend(meta);
  const bridge=doc.createElement("script");bridge.setAttribute("data-ecs-capture-bridge","1");bridge.textContent=bridgeSource(channel,nested);doc.head.appendChild(bridge);
}

function injectCaptureBridgeRecursive(doc:Document,channel:string,depth=0){
  if(depth<4){
    for(const frame of Array.from(doc.querySelectorAll<HTMLIFrameElement>('iframe[srcdoc]'))){
      const raw=frame.getAttribute('srcdoc');if(!raw)continue;
      try{const nested=new DOMParser().parseFromString(raw,'text/html');injectCaptureBridgeRecursive(nested,channel,depth+1);frame.setAttribute('srcdoc','<!doctype html>'+nested.documentElement.outerHTML);}catch{}
    }
  }
  appendCaptureBridge(doc,channel,depth>0);
}


function markCaptureTarget(doc:Document,screenIndex:number|undefined){
  if(screenIndex==null)return;
  const screens=Array.from(doc.querySelectorAll<HTMLElement>(".screen"));
  const target=screens[screenIndex];if(!target)return;
  screens.forEach((screen,index)=>{screen.classList.toggle("ecs-capture-target",index===screenIndex);if(index===screenIndex){screen.classList.add("active");screen.classList.remove("hidden","hide","is-hidden");screen.removeAttribute("hidden");}else screen.classList.remove("active");});
  doc.body?.setAttribute("data-ecs-capture-screen-index",String(screenIndex));
}
export function buildLegacyCaptureSandboxHtml(reference:LegacyReference,assets:Asset[],channel:string,screenIndex?:number){
  const materialized=prepareLegacyReferenceHtmlFromAssets(reference,assets,[],false);
  if(typeof DOMParser==="undefined")return materialized;
  const doc=new DOMParser().parseFromString(materialized,"text/html");
  markCaptureTarget(doc,screenIndex);
  injectCaptureBridgeRecursive(doc,channel);
  return "<!doctype html>"+doc.documentElement.outerHTML;
}

function sanitizeNestedSrcdoc(value:string){
  if(typeof DOMParser==="undefined")return value;
  try{const doc=new DOMParser().parseFromString(value,"text/html");sanitizeDocument(doc);return "<!doctype html>"+doc.documentElement.outerHTML;}catch{return value;}
}
function sanitizeDocument(doc:Document){
  doc.querySelectorAll("script,object,embed").forEach(node=>node.remove());
  doc.querySelectorAll<HTMLElement>("*").forEach(el=>{
    for(const attr of Array.from(el.attributes)){
      if(/^on/i.test(attr.name))el.removeAttribute(attr.name);
      else if(/^(?:href|src|action|formaction)$/i.test(attr.name)&&/^\s*javascript:/i.test(attr.value))el.removeAttribute(attr.name);
    }
    if(el instanceof HTMLIFrameElement&&el.getAttribute("srcdoc"))el.setAttribute("srcdoc",sanitizeNestedSrcdoc(el.getAttribute("srcdoc")!));
  });
}
function dematerializeAssetUrls(html:string,assets:Asset[]){
  const candidates=assets.flatMap(asset=>[asset.runtimeUrl,asset.dataUrl].filter((v):v is string=>!!v).map(url=>({url,token:`ecs-project-asset://${encodeURIComponent(asset.id)}`})));
  candidates.sort((a,b)=>b.url.length-a.url.length);let output=html;for(const {url,token} of candidates)output=output.split(url).join(token);return output;
}
function sanitizeHtmlFallback(html:string){return html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,"").replace(/<(?:object|embed)\b[^>]*>[\s\S]*?<\/(?:object|embed)\s*>/gi,"").replace(/<(?:object|embed)\b[^>]*\/?>/gi,"").replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,"").replace(/\s+(href|src|action|formaction)\s*=\s*(["'])\s*javascript:[\s\S]*?\2/gi,"").replace(/\s+(href|src|action|formaction)\s*=\s*javascript:[^\s>]+/gi,"");}
export function sanitizeCapturedBodyHtml(bodyHtml:string,assets:Asset[]){
  const safe=typeof DOMParser==="undefined"?sanitizeHtmlFallback(bodyHtml):(()=>{const doc=new DOMParser().parseFromString(`<body>${bodyHtml}</body>`,"text/html");sanitizeDocument(doc);return doc.body.innerHTML;})();
  return dematerializeAssetUrls(safe,assets);
}
