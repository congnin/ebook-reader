import {capturePageAnchor,anchorScrollTop,viewportReadingLine,preserveViewportPosition} from './scroll-anchor.mjs?v=2';
const check=(ok,message)=>{if(!ok)throw Error('Toolbar layout: '+message)};
export async function runToolbarLayoutTests(){
 // Render the actual reader's CSS and toolbar markup with synthetic pages in an isolated iframe.
 // Do not execute reader scripts or touch the real library, localStorage, or cloud metadata.
 const reply=await fetch(new URL('../pdf.html',import.meta.url),{cache:'no-store'});
 if(!reply.ok)throw Error('Cannot load reader layout');
 const source=new DOMParser().parseFromString(await reply.text(),'text/html');
 const style=[...source.querySelectorAll('style')].map(x=>x.outerHTML).join('');
 const header=source.querySelector('header').outerHTML;
 let checks=0;
 for(const [width,height] of [[1100,780],[390,740],[740,390]]){
  const frame=document.createElement('iframe');
  frame.setAttribute('sandbox','allow-same-origin');
  frame.style.cssText='position:fixed;left:-20000px;top:0;border:0;pointer-events:none;width:'+width+'px;height:'+height+'px';
  const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Toolbar test frame timed out')),8000);frame.onload=()=>{clearTimeout(timer);resolve()};frame.onerror=()=>{clearTimeout(timer);reject(Error('Toolbar test frame failed'))}});
  const pages=[950,650,1200,500,1100,700,850].map((h,i)=>'<section class="scrollSlot"><span class="scrollPageLabel">Page '+(i+1)+'</span><div class="scrollPage" style="width:'+Math.min(900,width-24)+'px;height:'+h+'px">Sample PDF</div></section>').join('');
  frame.srcdoc='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+style+'</head><body class="reader-active scroll-reader" data-toolbar="full">'+header+'<main><div id="hint">Sample reading position</div><div id="continuousPages">'+pages+'</div></main></body></html>';
  document.body.append(frame);
  try{
   await loaded;
   const w=frame.contentWindow,d=frame.contentDocument,slots=[...d.querySelectorAll('.scrollSlot')],line=()=>viewportReadingLine(w.innerHeight);
   const measuredHeight=new Set();
   for(const position of [{page:3,offset:.43},{page:4,offset:.012},{page:4,offset:1,gap:8},{page:6,offset:.88}]){
    w.scrollTo({top:anchorScrollTop(position,slots[position.page-1],line(),w.scrollY),behavior:'auto'});
    const before=capturePageAnchor(slots,line()),slot=slots[before.page-1],top=slot.getBoundingClientRect().top;
    check(before.page===position.page,width+'px: could not set test page '+position.page);
    for(const mode of ['compact','hide','full','sticky','hide','compact','full','hide','sticky','full']){
     preserveViewportPosition(slot,()=>{d.body.dataset.toolbar=mode},w);
     const after=capturePageAnchor(slots,line()),actual=slot.getBoundingClientRect().top;
     measuredHeight.add(Math.round(d.querySelector('header').getBoundingClientRect().height));
     check(after.page===before.page,width+'px: '+mode+' changed page '+before.page+' to '+after.page);
     check(Math.abs(actual-top)<=1.5,width+'px: '+mode+' moved page by '+(actual-top)+'px');
     checks++;
    }
   }
   check(measuredHeight.size>=3,width+'px: toolbar did not change layout heights');
  }finally{frame.remove()}
 }
 return 'Toolbar layout: '+checks+' real browser transitions passed (desktop, mobile, landscape; mixed page heights, page boundary and inter-page gap).'
}
