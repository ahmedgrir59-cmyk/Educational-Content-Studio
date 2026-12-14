export type DnaResolutionTier = "fast"|"extended"|"deep";
export type DnaResolution = {
  tier:DnaResolutionTier;
  profile:"verbal-screen-v1"|"history-module-v1"|"generic-exact";
  confidence:number;
  signals:string[];
  criticalMissing:string[];
  screenSelector?:string;
};

function hasFunction(html:string,name:string){return new RegExp(`(?:function\\s+${name}\\s*\\(|(?:const|let|var)\\s+${name}\\s*=|${name}\\s*:)`).test(html);}
function count(re:RegExp,html:string){return [...html.matchAll(re)].length;}
function has(re:RegExp,html:string){return re.test(html);}

export function resolveLegacyDna(html:string):DnaResolution{
  const screenCount=count(/class\s*=\s*["'][^"']*\bscreen\b[^"']*["']/gi,html);
  if(screenCount){
    const revealCount=count(/class\s*=\s*["'][^"']*\breveal\b[^"']*["']/gi,html);
    const signals=[`.screen:${screenCount}`,revealCount?`reveal:${revealCount}`:"",hasFunction(html,"next")?"next()":"",hasFunction(html,"prev")?"prev()":"",hasFunction(html,"render")?"render()":""].filter(Boolean);
    return {tier:"fast",profile:"verbal-screen-v1",confidence:revealCount||hasFunction(html,"render")?96:90,signals,criticalMissing:[],screenSelector:".screen"};
  }
  if(/(?:const|let)\s+(?:rawSteps|steps)\s*=\s*\[/m.test(html)){
    const signals=["steps/rawSteps",hasFunction(html,"advance")?"advance()":"",/id\s*=\s*["']frame["']/i.test(html)?"#frame":""].filter(Boolean) as string[];
    return {tier:"fast",profile:"history-module-v1",confidence:96,signals,criticalMissing:[]};
  }

  const variants:[string,RegExp][]=[
    ["[data-screen]",/data-screen\s*=\s*["'][^"']+["']/gi],
    ["[data-slide]",/data-slide\s*=\s*["'][^"']+["']/gi],
    [".slide",/class\s*=\s*["'][^"']*\bslide\b[^"']*["']/gi],
    [".page",/class\s*=\s*["'][^"']*\bpage\b[^"']*["']/gi],
  ];
  for(const [selector,re] of variants){
    const n=count(re,html);
    if(n>1){
      const hasNav=has(/data-(?:next|prev)|class\s*=\s*["'][^"']*\b(?:next|prev)\b|<button\b/i,html);
      const hasVisual=has(/<style\b|rel\s*=\s*["']stylesheet["']|<(?:img|video|svg|canvas)\b/i,html);
      const confidence=Math.min(89,68+(hasNav?10:0)+(hasVisual?8:0)+Math.min(3,n));
      return {tier:"extended",profile:"verbal-screen-v1",confidence,signals:[`${selector}:${n}`,hasNav?"navigation-like controls":"",hasVisual?"visual styling/media":""].filter(Boolean),criticalMissing:[],screenSelector:selector};
    }
  }

  const tagCount=count(/<(?!\/|!|\?)[a-z][^>]*>/gi,html);
  const styleSignals=count(/<style\b|rel\s*=\s*["']stylesheet["']/gi,html);
  const mediaSignals=count(/<(?:img|video|audio|svg|canvas)\b/gi,html);
  return {tier:"deep",profile:"generic-exact",confidence:Math.min(69,35+Math.min(15,tagCount)+Math.min(10,styleSignals*3)+Math.min(9,mediaSignals)),signals:[`nodes~:${tagCount}`,styleSignals?`style-sources:${styleSignals}`:"",mediaSignals?`media:${mediaSignals}`:""].filter(Boolean),criticalMissing:["known screen/step boundary"]};
}
