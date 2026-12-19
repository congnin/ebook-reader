import {beginPdfPan,stepPdfPan,movePdfViewport} from './pdf-pan.mjs?v=1';
export async function runPdfPanLayoutTests(){
 const check=(ok,message)=>{if(!ok)throw Error('PDF pan layout: '+message)};
 const response=await fetch(new URL('../pdf.html',import.meta.url),{cache:'no-store'});
 if(!response.ok)throw Error('Cannot load reader CSS');
 const source=new DOMParser().parseFromString(await response.text(),'text/html');
 const css=[...source.querySelectorAll('style')].map(x=>x.outerHTML).join('');
 const header=source.querySelector('header').outerHTML;
 let passes=0;
 for(const width of [390,740]){
  for(const mode of ['page','scroll']){
   const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-same-origin');
   frame.style.cssText='position:fixed;left:-20000px;top:0;border:0;pointer-events:none;width:'+width+'px;height:650px';
   const loaded=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('PDF pan test frame timed out')),8000);frame.onload=()=>{clearTimeout(timeout);resolve()};frame.onerror=()=>{clearTimeout(timeout);reject(Error('PDF pan test frame failed'))}});
   const zoomWidth=width*2,root=mode==='page'?'<div id="page" class="zoomed" style="width:'+zoomWidth+'px;height:1600px"><div class="textLayer">Synthetic page</div></div>':'<div id="continuousPages" style="width:'+zoomWidth+'px">'+[1,2,3].map(n=>'<section class="scrollSlot"><span class="scrollPageLabel">Page '+n+'</span><div class="scrollPage" style="width:'+zoomWidth+'px;height:1600px"><div class="textLayer">Synthetic PDF</div></div></section>').join('')+'</div>';
   frame.srcdoc='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+css+'</head><body class="reader-active '+(mode==='scroll'?'scroll-reader':'')+'" data-toolbar="sticky">'+header+'<main class="pdf-touch-pan">'+root+'</main></body></html>';
   document.body.append(frame);
   try{
    await loaded;const d=frame.contentDocument,w=frame.contentWindow,surface=d.querySelector('main'),page=d.querySelector('#page,.scrollPage');
    const leftBound=surface.getBoundingClientRect().left+surface.clientLeft;
    const rightBound=leftBound+surface.clientWidth;
    surface.scrollLeft=0;w.scrollTo(0,100);
    check(page.getBoundingClientRect().left>=leftBound-1,mode+' '+width+'px: left edge is clipped');
    check(surface.scrollWidth>surface.clientWidth,mode+' '+width+'px: no horizontal range');
    check(w.getComputedStyle(page).touchAction==='pinch-zoom',mode+' '+width+'px: wrong touch mode');
    const gesture=beginPdfPan({identifier:1,clientX:300,clientY:400},0);
    const step=stepPdfPan(gesture,{identifier:1,clientX:200,clientY:300},60);
    movePdfViewport(surface,w,step.delta);
    check(Math.abs(surface.scrollLeft-100)<=1&&Math.abs(w.scrollY-200)<=1,mode+' '+width+'px: diagonal did not move both axes');
    surface.scrollLeft=surface.scrollWidth;
    check(page.getBoundingClientRect().right<=rightBound+1,mode+' '+width+'px: right edge is clipped');
    d.body.classList.add('browser-zoomed');surface.classList.remove('pdf-touch-pan');
    check(w.getComputedStyle(page).touchAction.includes('pan-x')||['auto','manipulation'].includes(w.getComputedStyle(page).touchAction),mode+' '+width+'px: browser pinch pan is blocked');
    passes++;
   }finally{frame.remove()}
  }
 }
 return 'PDF pan layout: '+passes+' real browser cases passed (Page/Scroll, portrait/landscape, both edges and diagonal drag).'
}
