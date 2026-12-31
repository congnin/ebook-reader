// Owns PDF canvas/text rendering, virtual scroll pages and viewport anchors.
// App supplies live reader state and lifecycle callbacks. No notes/cloud writes here.
import {capturePageAnchor,anchorScrollTop,readValidScrollAnchor,viewportReadingLine} from '../data/scroll-anchor.mjs?v=2';
export function createPdfReader({state,pdfjsLib,hideSelectionMenu,recordReading,drawHighlights,updateNav,syncPdfPanMode,pdfToolbarOffset,captureSelection}){
 const $=id=>document.getElementById(id);
 let renderPending=false;
 async function render(){if(!state.doc||!$('libraryScreen').hidden)return;if(state.rendering){renderPending=true;return}state.rendering=true;try{do{renderPending=false;if(state.readingMode==='scroll')await renderContinuous();else{clearContinuous();$('continuousPages').hidden=true;$('page').hidden=false;await renderPage()}}while(renderPending)}finally{state.rendering=false;updateNav();syncPdfPanMode()}}
 function populateText(layer,text,cssViewport,scale){
  for(const item of text.items){if(!item.str)continue;const tx=pdfjsLib.Util.transform(cssViewport.transform,item.transform);const span=document.createElement('span');span.textContent=item.str;span.style.left=tx[4]+'px';span.style.top=(tx[5]-Math.hypot(tx[2],tx[3]))+'px';span.style.fontSize=Math.hypot(tx[2],tx[3])+'px';span.style.fontFamily=item.fontName||'sans-serif';layer.append(span);const measured=span.getBoundingClientRect().width;if(measured>0&&item.width>0)span.style.transform='scaleX('+(item.width*scale/measured)+')'}
 }
 async function renderPage(){if(!state.doc)return;hideSelectionMenu(true);const p=await state.doc.getPage(state.pageNum);const main=document.querySelector('main'),style=getComputedStyle(main);const available=Math.max(100,main.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));const natural=p.getViewport({scale:1});const scale=available/natural.width*state.zoom;const outputScale=Math.min(devicePixelRatio||1,3);const viewport=p.getViewport({scale:scale*outputScale});const cssViewport=p.getViewport({scale});const canvas=$('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.width=cssViewport.width+'px';canvas.style.height=cssViewport.height+'px';$('page').style.width=cssViewport.width+'px';$('page').style.height=cssViewport.height+'px';await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
 const layer=$('textLayer');layer.replaceChildren();layer.style.width=cssViewport.width+'px';layer.style.height=cssViewport.height+'px';
 const text=await p.getTextContent();populateText(layer,text,cssViewport,scale)
 $('counter').textContent=state.pageNum+' / '+state.doc.numPages;await recordReading();drawHighlights();updateNav()}

 // Continuous Scroll: light page placeholders, with canvas/text rendered only near viewport.
 let scrollToken=0,scrollSlots=[],scrollRendered=new Set(),scrollRendering=new Map(),scrollFrame=0,scrollWidth=0;
 let scrollLayoutPdf=null,scrollPlaced=false,scrollRatios=new Map(),scrollAnchorMemory=null,scrollAnchorWriteAt=0;
 const scrollAnchorKey=id=>'reader-scroll-anchor-v1:'+id;
 function clearContinuous(){
  scrollToken++;scrollPlaced=false;scrollSlots=[];scrollRendered.clear();scrollRendering.clear();
  $('continuousPages').replaceChildren()
 }
 function readingLine(){return viewportReadingLine(innerHeight)}
 function currentScrollAnchor(){
  if(state.readingMode!=='scroll'||!state.doc||scrollLayoutPdf!==state.doc||!scrollPlaced||!$('libraryScreen').hidden)return null;
  return capturePageAnchor(scrollSlots,readingLine())
 }
 function rawScrollAnchor(id){
  let value=scrollAnchorMemory?.id===id?scrollAnchorMemory.value:null;
  if(!value)try{value=JSON.parse(localStorage.getItem(scrollAnchorKey(id))||'null')}catch{}
  return value
 }
 function savedScrollAnchor(id,page){
  return readValidScrollAnchor(rawScrollAnchor(id),page,state.history(id)?.progressAt??0)
 }
 function rememberScrollAnchor(anchor,force=false){
  if(!anchor||!state.fileId)return;
  const now=Date.now(),previous=scrollAnchorMemory;
  const value={...anchor,at:now,basePage:state.position(state.fileId)||state.history(state.fileId)?.page||1,baseProgressAt:state.history(state.fileId)?.progressAt??0};
  scrollAnchorMemory={id:state.fileId,value};
  if(force||previous?.id!==state.fileId||previous.value.page!==value.page||now-scrollAnchorWriteAt>=120){
   try{localStorage.setItem(scrollAnchorKey(state.fileId),JSON.stringify(value));scrollAnchorWriteAt=now}catch{}
  }
 }
 function forgetScrollAnchor(id){
  if(scrollAnchorMemory?.id===id)scrollAnchorMemory=null;
  try{localStorage.removeItem(scrollAnchorKey(id))}catch{}
 }
 function placeScrollAnchor(anchor){
  const slot=scrollSlots[anchor.page-1];if(!slot)return;
  const top=anchorScrollTop(anchor,slot,readingLine(),window.scrollY);
  if(Math.abs(top-window.scrollY)>.5)window.scrollTo({top,behavior:'auto'})
 }
 function flushScrollPosition(){
  if(state.readingMode!=='scroll'||!state.doc||state.rendering||state.openingBook||state.cloudApplying||state.metadataSuspended)return;
  const anchor=currentScrollAnchor();if(!anchor)return;
  setCurrentPage(anchor.page);rememberScrollAnchor(anchor,true)
 }
 function setCurrentPage(n){
  if(!state.doc||n<1||n>state.doc.numPages)return;
  if(n!==state.pageNum){state.pageNum=n;recordReading()}
  updateNav()
 }
 function scrollToReaderPage(n,anchor=null){
  const slot=scrollSlots[n-1];if(!slot)return;
  if(anchor)placeScrollAnchor(anchor);
  else{
   const toolbarHeight=state.toolbarMode!=='compact'?pdfToolbarOffset():0;
   const top=window.scrollY+slot.getBoundingClientRect().top-toolbarHeight-12;
   window.scrollTo({top:Math.max(0,top),behavior:'auto'})
  }
  scrollPlaced=true;setCurrentPage(n);
  const actual=currentScrollAnchor();rememberScrollAnchor(actual?.page===n?actual:anchor||{page:n,offset:0},true);
  maintainScrollPages()
 }
 function sizeScrollPage(n,height){
  const root=scrollSlots[n-1]?.querySelector('.scrollPage');if(!root)return;
  const old=parseFloat(root.style.height);if(Math.abs(old-height)<.1)return;
  const anchor=currentScrollAnchor();
  root.style.height=height+'px';
  // Correct the viewport immediately when a previously estimated page changes height.
  if(anchor&&n<=anchor.page)placeScrollAnchor(anchor)
 }
 function unloadScrollPage(n){
  const root=scrollSlots[n-1]?.querySelector('.scrollPage');root?.replaceChildren();scrollRendered.delete(n)
 }
 async function ensureScrollPage(n,token){
  if(scrollRendered.has(n))return;
  if(scrollRendering.has(n))return scrollRendering.get(n);
  const pdf=state.doc,slot=scrollSlots[n-1];if(!pdf||!slot)return;
  const task=(async()=>{
   const p=await pdf.getPage(n);
   if(token!==scrollToken||state.doc!==pdf||state.readingMode!=='scroll')return;
   const natural=p.getViewport({scale:1}),zoom=scrollWidth/natural.width;
   const css=p.getViewport({scale:zoom}),pixel=Math.min(devicePixelRatio||1,1.75,Math.sqrt(6000000/(css.width*css.height))),viewport=p.getViewport({scale:zoom*pixel});
   const root=slot.querySelector('.scrollPage');
   scrollRatios.set(n,natural.height/natural.width);
   root.style.width=css.width+'px';sizeScrollPage(n,css.height);
   const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.width=css.width+'px';canvas.style.height=css.height+'px';
   const layer=document.createElement('div');layer.className='textLayer';layer.style.width=css.width+'px';layer.style.height=css.height+'px';
   root.replaceChildren(canvas,layer);
   await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   if(token!==scrollToken||state.doc!==pdf||state.readingMode!=='scroll')return;
   const text=await p.getTextContent();
   populateText(layer,text,css,zoom)
   if(token!==scrollToken)return;
   scrollRendered.add(n);
   if(Math.abs(n-state.pageNum)>2)unloadScrollPage(n);else drawHighlights()
  })().catch(e=>{console.warn('Continuous page render failed',n,e);if(token===scrollToken){const root=slot.querySelector('.scrollPage');if(root)root.textContent='Unable to render page '+n}})
  .finally(()=>{if(scrollRendering.get(n)===task)scrollRendering.delete(n)});
  scrollRendering.set(n,task);return task
 }
 function maintainScrollPages(){
  if(state.readingMode!=='scroll'||!state.doc||!scrollSlots.length)return;
  const token=scrollToken;
  if(!captureSelection()&&!state.selectionDraft)for(const n of [...scrollRendered])if(Math.abs(n-state.pageNum)>2)unloadScrollPage(n);
  for(let n=Math.max(1,state.pageNum-2);n<=Math.min(state.doc.numPages,state.pageNum+2);n++)void ensureScrollPage(n,token)
 }
 function updateActiveScrollPage(force=false){
  if(state.rendering||state.openingBook||state.cloudApplying||state.metadataSuspended||!$('flowView').hidden)return;
  const anchor=currentScrollAnchor();if(!anchor)return;
  setCurrentPage(anchor.page);rememberScrollAnchor(anchor,force);maintainScrollPages()
 }
 function scheduleScrollUpdate(){
  if(state.readingMode!=='scroll'||scrollFrame)return;
  scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;updateActiveScrollPage()})
 }
 async function renderContinuous(){
  const pdf=state.doc,target=state.pageNum,anchor=savedScrollAnchor(state.fileId,target);
  const main=document.querySelector('main'),container=$('continuousPages'),p=await pdf.getPage(1);
  if(state.readingMode!=='scroll'||state.doc!==pdf)return;
  const style=getComputedStyle(main),available=Math.max(100,main.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));
  const natural=p.getViewport({scale:1});scrollWidth=Math.min(900,available)*state.zoom;
  if(scrollLayoutPdf!==pdf){scrollLayoutPdf=pdf;scrollRatios=new Map()}
  scrollRatios.set(1,natural.height/natural.width);
  // Obtain actual dimensions around the resume target before placing the viewport.
  const nearby=Array.from({length:Math.min(pdf.numPages,target+2)-Math.max(1,target-2)+1},(_,i)=>Math.max(1,target-2)+i);
  await Promise.all(nearby.map(async n=>{if(scrollRatios.has(n))return;try{const page=await pdf.getPage(n),v=page.getViewport({scale:1});scrollRatios.set(n,v.height/v.width)}catch{}}));
  if(state.readingMode!=='scroll'||state.doc!==pdf)return;
  clearContinuous();const token=scrollToken;
  $('page').hidden=true;container.hidden=false;
  // Keep the entire zoomed page width inside the horizontal scroll area. Centering an
  // oversized child in a viewport-width slot clips its left edge beyond scrollLeft=0.
  container.style.width=Math.ceil(Math.max(available,scrollWidth))+'px';
  const fragment=document.createDocumentFragment();
  for(let n=1;n<=state.doc.numPages;n++){
   const slot=document.createElement('section');slot.className='scrollSlot';slot.dataset.page=String(n);
   const label=document.createElement('span');label.className='scrollPageLabel';label.textContent='Page '+n;
   const root=document.createElement('div');root.className='scrollPage';root.dataset.page=String(n);
   root.style.width=scrollWidth+'px';root.style.height=scrollWidth*(scrollRatios.get(n)??natural.height/natural.width)+'px';
   slot.append(label,root);fragment.append(slot);scrollSlots.push(slot)
  }
  container.replaceChildren(fragment);
  await ensureScrollPage(target,token);
  if(token!==scrollToken||state.doc!==pdf||state.readingMode!=='scroll')return;
  scrollToReaderPage(target,anchor);maintainScrollPages()
 }


 function slot(page){return scrollSlots[page-1]}
 function renderedRoots(){return [...scrollRendered].map(n=>slot(n)?.querySelector('.scrollPage')).filter(Boolean)}
 function ensurePage(page){return ensureScrollPage(page,scrollToken)}
 function ensureNearbyPages(page){const token=scrollToken;return Promise.all(Array.from({length:Math.min(state.doc.numPages,page+2)-Math.max(1,page-2)+1},(_,i)=>ensureScrollPage(Math.max(1,page-2)+i,token)))}
 return Object.freeze({render,populateText,clearContinuous,currentScrollAnchor,rawScrollAnchor,forgetScrollAnchor,flushScrollPosition,setCurrentPage,scrollToReaderPage,updateActiveScrollPage,scheduleScrollUpdate,slot,renderedRoots,ensurePage,ensureNearbyPages});
}
