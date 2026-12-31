// Presentation only: no reader state, storage, network calls or listeners.
// The app owns preferences, navigation and anchor-preserving transitions.
export const toolbarCycle={full:'compact',compact:'sticky',sticky:'hide',hide:'full'};
const toolbarNames={full:'Full',compact:'Compact',sticky:'Compact · Sticky',hide:'Immersive'};
const toolbarShort={full:'Full',compact:'Compact',sticky:'Pinned',hide:'Show'};
export function normalizeToolbarMode(value){
 if(value==='min')return 'sticky';
 if(value==='max')return 'full';
 return Object.hasOwn(toolbarCycle,value)?value:'sticky';
}
export function renderToolbar(document,toolbarMode){
 const $=id=>document.getElementById(id);
 document.body.dataset.toolbar=toolbarMode;$('articleScreen').dataset.toolbar=toolbarMode;
 $('toolbarDisplaySetting').value=toolbarMode;$('articleToolbarMode').value=toolbarMode;
 for(const id of ['toolbarToggle','articleToolbarToggle']){const b=$(id);b.textContent=toolbarShort[toolbarMode];b.title=toolbarNames[toolbarMode]+' → '+toolbarNames[toolbarCycle[toolbarMode]];b.setAttribute('aria-label',b.title)}
}
export function renderReaderTheme(document,readerTheme){const $=id=>document.getElementById(id);document.body.dataset.readerTheme=readerTheme;$('readerTheme').value=readerTheme;$('articleTheme').value=readerTheme;$('articleScreen').dataset.theme=readerTheme}
export function pdfToolbarOffset(document,toolbarMode){if(toolbarMode==='hide')return 0;const r=document.querySelector('header').getBoundingClientRect();return toolbarMode==='compact'?Math.max(0,Math.min(r.height,r.bottom)):r.height}

export function renderReaderSettings(document,readingMode,prefs,toolbarMode){const $=id=>document.getElementById(id);document.body.classList.toggle('scroll-reader',readingMode==='scroll');renderToolbar(document,toolbarMode);$('readingModeSetting').value=readingMode;$('modeBtn').textContent=readingMode==='scroll'?'↕ Scroll':'▣ Page';$('modeBtn').setAttribute('aria-pressed',String(readingMode==='scroll'));$('quickMode').textContent=prefs.quickAdd?'⚡ Quick Add on':'⚡ Quick Add off';$('quickMode').setAttribute('aria-pressed',String(prefs.quickAdd));$('quickModeSetting').checked=prefs.quickAdd;$('compactQuick').setAttribute('aria-pressed',String(prefs.quickAdd));$('compactQuick').title=prefs.quickAdd?'Quick Add on':'Quick Add off';const h=$('toggleHighlights');h.textContent=prefs.highlights?'Highlight on':'Highlight off';h.setAttribute('aria-pressed',String(prefs.highlights));$('highlightSetting').checked=prefs.highlights;$('swipeSetting').disabled=readingMode==='scroll';$('swipeSetting').checked=prefs.swipe;$('fitWidth').setAttribute('aria-pressed',String(prefs.zoom===1));$('page').classList.toggle('zoomed',prefs.zoom>1.001)}
export function setReadingTitle(document,id,value,visible=true){
 const $=id=>document.getElementById(id);
 const b=$(id);const name=String(value||'').trim();if(b.textContent!==name)b.textContent=name;b.title=name;b.setAttribute('aria-label',name?(id==='articleReadingTitle'?'Currently reading: ':'Contents: ')+name:'Current reading title');b.hidden=!visible||!name
}
export function updateArticleViewport(document,window){
 const $=id=>document.getElementById(id);
 const root=$('articleScreen'), viewport=window.visualViewport;
 if(!viewport||root.hidden||!root.classList.contains('article-reading'))return;
 const offset=viewport.scale>1.01?0:Math.max(0,Math.ceil(viewport.offsetTop));
 root.style.setProperty('--visible-article-top',offset+'px')
}
