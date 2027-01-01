// Article reading surface: content, images, display settings, anchors and scroll lifecycle.
// The app retains catalog, persistence, navigation, notes and translation requests.
import {ARTICLE_CATEGORIES,articleText,safeArticleURL,raster} from '../data/article-validation.mjs?v=1';
import {articleBook,articleNoteKey} from '../data/core.mjs?v=5';
import {savedFocus} from '../data/explanation-focus.mjs?v=1';
export function restoreRich(el){
 const b=el.richBlock;if(!b||!Array.isArray(b.runs)||!b.runs.length)return;
 const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),nodes=[];while(walk.nextNode())nodes.push(walk.currentNode);
 let pos=0,index=0;
 for(const node of nodes){
  const end=pos+node.length,frag=document.createDocumentFragment();
  while(index<b.runs.length&&b.runs[index].end<=pos)index++;
  for(let j=index;j<b.runs.length&&b.runs[j].start<end;j++){
   const r=b.runs[j];if(r.end<=pos)continue;
   if(r.start>pos)frag.append(b.en.slice(pos,r.start));
   let inner=document.createTextNode(b.en.slice(Math.max(pos,r.start),Math.min(end,r.end)));
   for(const m of r.marks){
    const type=({bold:'strong',italic:'em',strike:'s',underline:'u',code:'code'})[m];
    if(typeof type!=='string'&&!safeArticleURL(m))continue;
    const wrap=document.createElement(type||'a');
    if(!type){wrap.href=safeArticleURL(m);wrap.target='_blank';wrap.rel='noopener noreferrer'}
    wrap.append(inner);inner=wrap
   }
   frag.append(inner);pos=Math.min(end,r.end)
  }
  if(pos<end)frag.append(b.en.slice(pos,end));pos=end;node.replaceWith(frag)
 }
}
export function createArticleReader({state,articleAdd,articleLink,articleError,ghRequest,articleEndpoint,articleBytes,syncSmartRecallControls,syncToolbar,applyReaderTheme,saveProgress,queueParagraphTranslation,previewParagraph,toast,openReview,drawArticleMarks}){
 const $=id=>document.getElementById(id);
 let articleURLs=new Set(),articleRenderToken=0,articlePositionTimer=null,articleRestoring=false;
 function articleSelectable(parent,tag,cls,text,id,lang){const el=articleAdd(parent,tag,(cls?cls+' ':'')+'articleSelectable',text);el.dataset.noteBlock=id;el.dataset.noteLang=lang;return el}
 function releaseArticleImages(){articleRenderToken++;if($('articleZoom').open)$('articleZoom').close();$('articleZoomImage').removeAttribute('src');for(const url of articleURLs)URL.revokeObjectURL(url);articleURLs.clear()}
 function articleLanguage(a){return state.mode==='vi'&&articleText(a.vi)?a.vi:a.en}
 function articleCaption(a){return state.mode==='both'&&articleText(a.vi)?a.en+'\n'+a.vi:articleLanguage(a)}
 function articleMime(path){const ext=path.split('.').pop().toLowerCase();return ({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif'})[ext]}
 let articleImageErrorToken=-1;
 async function loadArticleImage(a,i,img,placeholder,token){
  const current=()=>token===articleRenderToken&&img.isConnected;
  const fail=message=>{if(!current())return;if(articleImageErrorToken!==token){articleImageErrorToken=token;articleError('Some images could not be loaded. Use Retry image below the affected photo.',null)}img.hidden=true;placeholder.hidden=false;placeholder.replaceChildren();articleAdd(placeholder,'div','',message);
  const retry=articleAdd(placeholder,'button','','Retry image');retry.type='button';retry.onclick=()=>{articleImageErrorToken=-1;void loadArticleImage(a,i,img,placeholder,token)};
  if(i.url){placeholder.append(document.createTextNode(' · '));articleLink(placeholder,i.url,'Open original image ↗','articleSource')}
  if(i.source_url){placeholder.append(document.createTextNode(' · '));articleLink(placeholder,i.source_url,'Open article source ↗','articleSource')}
  };
  if(!current())return;img.onload=null;img.onerror=null;img.removeAttribute('src');img.hidden=true;placeholder.hidden=false;placeholder.textContent='Loading image…';
  try{let src;if(a.local_original&&raster(i.localBlob)){src=URL.createObjectURL(i.localBlob);articleURLs.add(src)}else if(i.path){if(!state.githubToken)throw Error('Connect GitHub to load this private image');const file=await ghRequest(articleEndpoint(i.path));const bytes=articleBytes(file);if(bytes.length>700000)throw Error('Image exceeds 700 KB');if(!current())return;src=URL.createObjectURL(new Blob([bytes],{type:articleMime(i.path)}));articleURLs.add(src)}else src=safeArticleURL(i.url);
  if(!current())return;if(!src)throw Error('No valid image URL');
  const loaded=()=>{if(current()&&img.naturalWidth>0){img.hidden=false;placeholder.hidden=true}};
  img.onload=loaded;let triedSource=false;img.onerror=()=>{if(!current())return;const fallback=safeArticleURL(i.url);if(!triedSource&&src.startsWith('blob:')&&fallback){triedSource=true;img.src=fallback;return}fail('The browser could not display this image. The source may still open separately.')};
  img.src=src;
  if(img.complete&&img.naturalWidth>0)loaded()
  }catch(e){fail(i.path?'Private image could not be loaded: '+e.message:'Image could not be loaded.')}
 }
 function syncArticlePrefs(){
  const screen=$('articleScreen');screen.style.setProperty('--article-font',state.prefs.font+'px');screen.style.setProperty('--article-line',String(state.prefs.line));
  $('articleFontSize').value=String(state.prefs.font);$('articleFontValue').textContent=state.prefs.font+'px';$('articleLineSpacing').value=String(state.prefs.line);
  $('articleHighlights').checked=state.highlights;syncSmartRecallControls();$('articleShowImages').checked=state.prefs.images;$('articleImages').setAttribute('aria-pressed',String(state.prefs.images));$('articleImages').title=state.prefs.images?'Hide images':'Show images';
  $('articleBilingual').setAttribute('aria-pressed',String(state.mode==='both'));$('articleBilingual').textContent=state.mode==='both'?'Bilingual mode ✓':'Bilingual mode';$('articleLegacyLanguage').value=state.mode;syncToolbar();applyReaderTheme()
 }
 function articleViewportTop(){const screen=$('articleScreen'),r=screen.getBoundingClientRect(),bar=$('articleBack').parentElement.getBoundingClientRect();return r.top+Math.max(0,Math.min(bar.bottom-r.top,bar.height))+8}
 function captureArticleAnchor(){
  if(!state.active||$('articleScreen').hidden)return null;
  const screen=$('articleScreen'),top=articleViewportTop(),children=[...$('articleBody').querySelectorAll('[data-block-id]')].filter(b=>!b.closest('details:not([open])'));const block=children.find(b=>b.getBoundingClientRect().bottom>top)||children.at(-1);
  const r=block?.getBoundingClientRect(),max=Math.max(0,screen.scrollHeight-screen.clientHeight);
  return {blockId:block?.dataset.blockId||null,offset:r?Math.max(0,Math.min(1,(top-r.top)/Math.max(1,r.height))):0,ratio:max>0?Math.max(0,Math.min(1,screen.scrollTop/max)):1,at:Date.now()}
 }
 function restoreArticleAnchor(anchor){
  const screen=$('articleScreen'),active=state.active;if(!active)return;articleRestoring=true;
  requestAnimationFrame(()=>{if(state.active!==active){articleRestoring=false;return}const target=[...$('articleBody').querySelectorAll('[data-block-id]')].find(b=>b.dataset.blockId===anchor?.blockId&&!b.closest('details:not([open])'));
  if(!anchor||anchor.ratio<=0)screen.scrollTop=0;
  else if(target){const r=target.getBoundingClientRect(),top=screen.getBoundingClientRect().top+(['sticky','full'].includes(state.toolbarMode)?$('articleBack').parentElement.clientHeight:0)+8;screen.scrollTop+=r.top-top+Math.min(1,Math.max(0,Number(anchor.offset)||0))*r.height}
  else screen.scrollTop=(Number(anchor.ratio)||0)*Math.max(0,screen.scrollHeight-screen.clientHeight);
  requestAnimationFrame(()=>{articleRestoring=false;updateArticleProgress(false)})
  })
 }
 function updateArticleProgress(save=true){
  if(!state.active||$('articleScreen').hidden)return;const screen=$('articleScreen'),max=screen.scrollHeight-screen.clientHeight;
  const percent=max>0?Math.round(100*screen.scrollTop/max):100;$('articleProgress').textContent=Math.max(0,Math.min(100,percent))+'%';
  if(save&&!articleRestoring){const a=captureArticleAnchor();if(a){const id=state.active.id;saveProgress(id,a)}}
 }
 function changeArticlePrefs(patch,rerender=false){const anchor=captureArticleAnchor();state.updatePrefs(patch);try{localStorage.setItem('reader-article-display-v1',JSON.stringify(state.prefs))}catch{}syncArticlePrefs();if(rerender)renderArticleReader();restoreArticleAnchor(anchor)}
 function renderArticleReader(){
  const a=state.active;if(!a)return;releaseArticleImages();const token=articleRenderToken,root=$('articleBody');root.replaceChildren();
  syncArticlePrefs();
  const headline=articleAdd(root,'h1','',articleLanguage(a.title));
  // Keep the original block ID and character offsets for vocabulary and highlights.
  const normalizeTitle=text=>text.normalize('NFC').replace(/\s+/gu,' ').trim();
  const firstText=a.local_original&&a.blocks.find(b=>!b.caption&&b.role!=='provenance'&&['paragraph','heading','code'].includes(b.type)&&articleText(b.en));
  const titleBlock=firstText&&firstText.type!=='code'&&!firstText.bullet&&!firstText.quote&&
   normalizeTitle(articleLanguage(firstText))===normalizeTitle(headline.textContent)?firstText:null;
  articleAdd(root,'div','articleMeta',[a.source.name,a.source.published_at?.slice(0,10),ARTICLE_CATEGORIES[a.category]].filter(Boolean).join(' · '));if(state.mode==='both'&&articleText(a.title.vi))articleAdd(root,'p','articleTranslation',a.title.vi);
  try{if(state.mode!=='vi'&&!localStorage.getItem('reader-article-hint-v2')){
   toast('Tap a word · Double-tap a paragraph · Hold to select');
   localStorage.setItem('reader-article-hint-v2','1');
  }}catch{}
  const info=$('articleInfoContent');info.replaceChildren();const credits=new Set();const meta=articleAdd(info,'p','articleMeta',a.source.name+(a.source.published_at?' · '+a.source.published_at:'')+(a.kind==='summary'?' · Summary (not full article)':a.kind==='adaptation'?' · English study adaptation (not full translation)':a.kind==='original'?(a.local_original&&!a.sharedOriginal?' · Original text (local only)':' · Original practice reading'):' · Translation'));
  if(a.source.author)articleAdd(info,'p','','Author / credit: '+a.source.author);
  if(a.source.url){meta.append(document.createTextNode(' · '));articleLink(meta,a.source.url,'Read source ↗','articleSource')}
  if(a.source.requested_url&&a.source.requested_url!==a.source.url){const p=articleAdd(info,'p','','Requested source was not used directly. ');articleLink(p,a.source.requested_url,'Requested URL ↗','articleSource')}
  const imageCount=a.blocks.filter(b=>b.type==='image').length;const imageInfo=articleAdd(info,'p','',imageCount===0?'No images supplied for this reading.':imageCount+' image'+(imageCount===1?'':'s')+' supplied · '+(state.prefs.images?'Show images is on':'Show images is off'));if(imageCount&&!state.prefs.images){const show=articleAdd(info,'button','articleSource','Show '+imageCount+' images');show.type='button';show.onclick=()=>{$('articleInfoDialog').close();changeArticlePrefs({images:true},true)}}
  if(a.local_original&&imageCount){const saved=a.blocks.filter(b=>b.type==='image'&&raster(b.image.localBlob)).length;articleAdd(info,'p','',(imageCount-saved)+' linked images · '+saved+' local image files.')}
  if(a.editorial?.note)articleAdd(info,'p','',a.editorial.note);
  if(Array.isArray(a.sources))for(const src of a.sources){if(src?.url&&src.url!==a.source.url){const p=articleAdd(info,'p','');articleLink(p,src.url,src.name||'Additional source','articleSource')}}
  for(const [blockIndex,b] of a.blocks.entries()){if(['paragraph','heading','code'].includes(b.type)){const group=articleAdd(b.role==='provenance'?info:root,'section','articleTextBlock');group.dataset.blockId=b.id;if(b===titleBlock)headline.replaceWith(group);if(b.type==='code'){const pre=articleAdd(group,'pre','articleCode');articleSelectable(pre,'code','',b.en,b.id,'en')}else{const lang=state.mode==='vi'&&articleText(b.vi)?'vi':'en';const richLine=articleSelectable(group,b===titleBlock?'h1':b.type==='heading'?'h2':'p',b===titleBlock?'':b.type==='heading'?'articleHeading':'articleParagraph',articleLanguage(b),b.id,lang);
  if(a.local_original&&lang==='en'&&b!==titleBlock){
   richLine.richBlock=b;
   if(b.caption){richLine.classList.add('articlePhotoCaption');if(Number.isFinite(b.captionSize)&&b.captionSize>=11&&b.captionSize<=18)richLine.style.setProperty('--caption-size',b.captionSize+'px')}
   if(['left','center','right','justify'].includes(b.align))richLine.style.textAlign=b.align;
   if(b.bullet){richLine.classList.add('richItem');richLine.dataset.bullet=b.bullet}
   if(b.quote)richLine.classList.add('richQuote');
   if(b.type==='heading'&&Number.isInteger(b.level)&&b.level>=1&&b.level<=6){richLine.dataset.headingLevel=String(b.level)}
  }
  if(state.mode!=='vi'&&articleText(b.vi)&&!(b===titleBlock&&articleText(a.title.vi)&&normalizeTitle(b.vi)===normalizeTitle(a.title.vi))){
   const vi=articleSelectable(group,'p','articleTranslation',b.vi,b.id,'vi');
   vi.lang='vi';vi.hidden=state.mode!=='both';
   group.translationPanel=vi;
  }
  if(a.local_original&&b!==titleBlock&&!b.caption&&b.type==='paragraph'&&!articleText(b.vi)&&articleText(b.en)){
   const phrase=b.en.trim(),start=b.en.indexOf(phrase),anchor={blockId:b.id,language:'en',start,end:start+phrase.length},book=articleBook(a.id),key=articleNoteKey(anchor,phrase),n=state.notes[book]?.[key],saved=savedFocus(n,'translation');
   const pending=state.inbox.some(x=>x.book===book&&x.noteKey===key);
   group.passageKey=key;group.passageState=JSON.stringify([saved,pending]);
   const vi=articleAdd(group,saved?'p':'div',saved?'articleTranslation':'paragraphPreview');
   group.translationPanel=vi;vi.hidden=!saved||!['both','vi'].includes(state.mode);
   if(saved){vi.lang='vi';vi.textContent=saved.vi.context||saved.vi.meaning}
   else if(pending)vi.textContent='Translation requested · Check Translation Center';
   else{
    const request=async button=>{
     if(!button.isConnected||state.active!==a)return;
     button.disabled=true;
     try{
      const added=await queueParagraphTranslation({book,articleTitle:a.title.en,phrase,context:'',anchor,noteKey:key,focus:'translation'},n);
      toast(added?'Added to Translation Center':'Already queued');
     }catch(e){toast(e.message);button.disabled=false}
    };
    group.preparePreview=()=>previewParagraph(vi,phrase,request);
   }
  }
  if(group.translationPanel){
   richLine.classList.add('paragraphToggle');richLine.tabIndex=0;
   richLine.setAttribute('aria-keyshortcuts','Enter');
   richLine.onkeydown=e=>{if(e.key==='Enter'&&e.target===richLine){e.preventDefault();group.toggleTranslation()}};
   group.toggleTranslation=()=>{
    const panel=group.translationPanel;
    if(panel.hidden&&state.mode==='en')for(const other of root.querySelectorAll('.articleTextBlock'))if(other.translationPanel)other.translationPanel.hidden=true;
    panel.hidden=!panel.hidden;
    if(!panel.hidden&&group.preparePreview){group.preparePreview();group.preparePreview=null}
   };
  }}}
  else if(state.prefs.images){const i=b.image,fig=articleAdd(root,'figure','articleFigure'),placeholder=articleAdd(fig,'div','articleImageMissing','Image unavailable or not loaded'),img=articleAdd(fig,'img','');fig.dataset.blockId=b.id;img.alt=articleLanguage(i.caption);img.hidden=true;img.referrerPolicy='no-referrer';img.decoding='async';img.loading='eager';img.tabIndex=0;
   const zoom=()=>{if(img.hidden||!img.src)return;$('articleZoomImage').src=img.src;$('articleZoomImage').alt=img.alt;$('articleZoomCaption').textContent=articleCaption(i.caption);$('articleZoom').showModal()};img.onclick=zoom;img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();zoom()}};
   const following=a.blocks[blockIndex+1],captionText=articleCaption(i.caption);
   // The caption paragraph already follows the photo; do not render the same caption twice.
   if(a.local_original&&following?.caption)fig.classList.add('hasFollowingCaption');
   // Pasted captions already exist as selectable blocks; alt text is not a visible caption.
   if(i.showCaption!==false&&!(a.local_original&&following?.caption&&(!captionText||captionText==='Article image'||captionText.replace(/\s+/g,' ').trim()===following.en.replace(/\s+/g,' ').trim())))articleAdd(fig,'figcaption','',captionText);
   const creditKey=JSON.stringify([i.credit,i.source_url||'',!!raster(i.localBlob)]);
   if(!a.local_original||!credits.has(creditKey)){
   credits.add(creditKey);
   const credit=articleAdd(a.local_original?info:fig,'div','articleCredit',i.credit+' · '+(a.local_original?(raster(i.localBlob)?'Local image':'Original image link'):i.rights));if(i.source_url){credit.append(document.createTextNode(' · '));articleLink(credit,i.source_url,'Image source ↗','articleSource')}}void loadArticleImage(a,i,img,placeholder,token)}
  }
  if(a.practice){const btn=articleAdd(root,'button','reviewReading','Practice these expressions');btn.type='button';btn.onclick=()=>void openReview(false,a.id)}
  drawArticleMarks()
 }

 function cancelPositionTimer(){clearTimeout(articlePositionTimer)}
 function finishReading(){cancelPositionTimer();if(!articleRestoring)updateArticleProgress();releaseArticleImages();articleRestoring=false}
 function onScroll(){if(!state.active||articleRestoring)return;updateArticleProgress(false);cancelPositionTimer();articlePositionTimer=setTimeout(()=>updateArticleProgress(),150)}
 function onPageHide(){if(!articleRestoring)updateArticleProgress()}
 return Object.freeze({releaseImages:releaseArticleImages,captureAnchor:captureArticleAnchor,restoreAnchor:restoreArticleAnchor,updateProgress:updateArticleProgress,changePrefs:changeArticlePrefs,render:renderArticleReader,cancelPositionTimer,finishReading,onScroll,onPageHide});
}
