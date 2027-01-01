import {SYNC_KEY} from '../data/lookup-activity.mjs?v=1';
// Vocabulary screen, filters, selection, chapter cache, review status and delete/undo orchestration.
// Persistence, note navigation and shared application state are supplied by the composition root.
import {normalizeWord,isArticleBook} from '../data/core.mjs?v=5';
import {ARTICLE_CATEGORIES} from '../data/article-validation.mjs?v=1';
import {vocabRef,vocabTime,vocabMemoryMap,buildVocabGroups,collectVocabDeletion,restoreVocabDeletion,chapterAt,validateVocabTracker} from '../data/vocabulary-model.mjs?v=1';
import {appendText as addVocabText} from './dom.mjs?v=1';
export function createVocabulary({activity,priority,onLookupSync,state,pdfjsLib,pdfContentsFor,retrieveBook,vocabEntries,vocabAllEntries,vocabSourceName,vocabTopicFor,persistVocabularyState,openVocabPage,viewSavedNote,toast,hideNote,hideSelectionMenu,navReconcile,loadArticleCache,showLibrary,verifyGitHub,ghRequest,articleJSON,onClose}){
 const $=id=>document.getElementById(id);
 const vocabChapterCache=new Map();let vocabSelecting=false,vocabType='all',vocabLimit=60;const vocabSelectedKeys=new Set(),vocabOpenGroups=new Set();let vocabTracker=null,vocabTrackerLoading=false;const VOCAB_TRACKER_KEY='reader-vocab-review-cache-v1';
 async function vocabChapters(book){
  if(vocabChapterCache.has(book))return vocabChapterCache.get(book);
  let pdf=null,dispose=false;try{
   if(book===state.fileId&&state.doc)pdf=state.doc;
   else{const cached=await retrieveBook(book);if(!cached){vocabChapterCache.set(book,[]);return []}pdf=await pdfjsLib.getDocument({data:new Uint8Array(cached.buffer.slice(0))}).promise;dispose=true}
   const {entries:chapters}=await pdfContentsFor(pdf);
   const ordered=[...chapters];
   ordered.sort((a,b)=>a.page-b.page||a.depth-b.depth);
   vocabChapterCache.set(book,ordered);return ordered
  }catch(e){console.warn('PDF chapter bookmarks unavailable',e);return []}
  finally{if(dispose&&pdf)await pdf.destroy().catch(()=>{})}
 }
 function updateVocabSelection(){
  $('vocabSelect').textContent=vocabSelecting?'Cancel':'Select';
  $('vocabSelect').setAttribute('aria-pressed',String(vocabSelecting));
  $('vocabSelected').hidden=!vocabSelecting;$('vocabDeleteSelected').hidden=!vocabSelecting;
  $('vocabSelected').textContent=vocabSelectedKeys.size+' selected';
  $('vocabDeleteSelected').disabled=!vocabSelectedKeys.size;
 }
 async function deleteVocabOccurrences(refs){
  if(state.openingBook||state.githubBusy||state.cloudRunning){toast('Finish the current action first');return}
  try{const {next,queue,removed,removedQueue}=collectVocabDeletion(state.notes,state.inbox,refs);if(!removed.length)return;
   await persistVocabularyState(next,queue);for(const {book,key} of removed)vocabSelectedKeys.delete(vocabRef(book,key));updateVocabSelection();
   toast('Deleted '+removed.length+' note(s)',async()=>{if(state.githubBusy||state.cloudRunning)throw Error('Finish the current sync first');const restored=restoreVocabDeletion(state.notes,state.inbox,removed,removedQueue,new Date().toISOString());await persistVocabularyState(restored.next,restored.queue)})
  }catch(e){toast('Unable to delete: '+e.message);void renderVocab()}
 }
 function deleteVocabEntries(book,keys){deleteVocabOccurrences(keys.map(k=>vocabRef(book,k)))}
 $('vocabSelect').onclick=()=>{vocabSelecting=!vocabSelecting;vocabSelectedKeys.clear();updateVocabSelection();void renderVocab()};
 $('vocabDeleteSelected').onclick=()=>{if(vocabSelectedKeys.size&&confirm('Delete '+vocabSelectedKeys.size+' selected note occurrences and their highlights? This does not delete the source or review history.'))deleteVocabOccurrences([...vocabSelectedKeys])};
 function vocabFilterState(){return {type:vocabType,source:$('vocabBook').value,topic:$('vocabTopic').value,status:$('vocabMemory').value,repeated:$('vocabDuplicates').checked,pending:$('vocabPending').checked,query:normalizeWord($('vocabSearch').value),sort:$('vocabSort').value,view:$('vocabView').value}}
 function rebuildVocabSourceOptions(){
  const select=$('vocabBook'),prior=select.value;select.replaceChildren();const all=document.createElement('option');all.value='';all.textContent='All sources';select.append(all);
  for(const book of Object.keys(state.notes).filter(b=>vocabEntries(b).length&&(vocabType==='all'||vocabType===(isArticleBook(b)?'articles':'books'))).sort((a,b)=>vocabSourceName(a,vocabEntries(a)[0]?.n).localeCompare(vocabSourceName(b,vocabEntries(b)[0]?.n)))){
   const o=document.createElement('option');o.value=book;o.textContent=(isArticleBook(book)?'Article · ':'Book · ')+vocabSourceName(book,vocabEntries(book)[0]?.n);select.append(o)
  }
  if([...select.options].some(o=>o.value===prior))select.value=prior
 }
 function vocabSpeak(phrase){if(!('speechSynthesis' in window)){toast('Speech unavailable on this device');return}window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(phrase);u.lang='en-US';u.rate=.85;window.speechSynthesis.speak(u)}
 function vocabAction(parent,label,action){const b=addVocabText(parent,'button','',label);b.type='button';b.onclick=action;return b}
 function renderVocabOccurrence(parent,r){
  const {book,key,n,ref}=r,section=addVocabText(parent,'div','vocabOccurrence');const row=addVocabText(section,'div','vocabRow');
  if(vocabSelecting){const pick=document.createElement('input');pick.type='checkbox';pick.className='vocabPick';pick.setAttribute('aria-label','Select '+n.phrase+' from '+r.source);pick.checked=vocabSelectedKeys.has(ref);pick.onchange=()=>{if(pick.checked)vocabSelectedKeys.add(ref);else vocabSelectedKeys.delete(ref);updateVocabSelection()};row.append(pick)}
  const content=addVocabText(row,'div','vocabDetails');const location=isArticleBook(book)?'Section '+n.anchor.blockId:(vocabChapterCache.has(book)&&vocabChapterCache.get(book).length?chapterAt(vocabChapterCache.get(book),n.page)+' · ':'')+'Page '+n.page;
  addVocabText(content,'p','vocabSourceLine',r.source+' · '+location+(r.topic==='unclassified'?'':' · '+(ARTICLE_CATEGORIES[r.topic]||r.topic)));
  addVocabText(content,'p','vocabMeaning',n.pending?'⏳ Waiting for translation':n.en?.meaning||n.meaning||'Personal note');
  if(n.ipa)addVocabText(content,'p','aiSmall',n.ipa);if(n.context)addVocabText(content,'p','vocabContext',n.context);if(n.personalNote)addVocabText(content,'p','vocabContext','My note: '+n.personalNote);
  const actions=addVocabText(content,'div','vocabActions');vocabAction(actions,'Go to word ↗',()=>openVocabPage(book,key));vocabAction(actions,'View note',()=>viewSavedNote(book,key));
  if(!vocabSelecting){const menu=addVocabText(row,'details','vocabMenu'),handle=addVocabText(menu,'summary','','⋮');handle.setAttribute('aria-label','Actions for '+n.phrase);const items=addVocabText(menu,'div','vocabMenuItems');vocabAction(items,'Personal Note',()=>{menu.open=false;viewSavedNote(book,key,true)});const del=vocabAction(items,'Delete',()=>{menu.open=false;deleteVocabEntries(book,[key])});del.className='vocabDanger';menu.ontoggle=()=>{if(menu.open)for(const m of $('vocabList').querySelectorAll('.vocabMenu[open]'))if(m!==menu)m.open=false}}
 }
 function lookupSummary(a){
  return a.count+' lookups · '+a.days.size+' days'+(a.misses?' · '+a.misses+' missed (30d)':'')+(a.explains?' · '+a.explains+' Explain (30d)':'')
 }
 function historyRows(stats,memory,query){
  const list=$('lookupRows');list.replaceChildren();
  const items=[...stats.values()].filter(a=>a.count&&(!query||[...a.forms].some(w=>w.includes(query))||a.key.includes(query)));
  $('lookupCount').textContent='('+items.length+')';
  if(!$('lookupHistory').open)return;
  const sort=$('vocabSort').value;
  const metric=a=>sort==='smart'?priority(a,memory.get(a.key)).score:sort==='lastLookup'?a.last:a.count;
  const sorted=items.sort((a,b)=>sort==='alpha'?a.key.localeCompare(b.key):metric(b)-metric(a)||b.last-a.last);
  let offset=0;
  function append(){
   for(const a of sorted.slice(offset,offset+30)){
    const row=addVocabText(list,'div','lookupRow');
    addVocabText(row,'strong','',[...a.forms].join(' · '));
    const level=priority(a,memory.get(a.key)).label;
    addVocabText(row,'div','aiSmall',(level?level+' · ':'')+lookupSummary(a));
   }
   offset+=30;
   if(offset<sorted.length)vocabAction(list,'Show more',()=>{list.lastElementChild.remove();append()})
  }
  if(!items.length)addVocabText(list,'p','aiSmall','No matching lookups yet.');
  append()
 }
 $('lookupHistory').ontoggle=()=>renderVocab();
 try{$('lookupSync').checked=localStorage.getItem(SYNC_KEY)==='1'}catch{}
 $('lookupSync').onchange=e=>{
  try{localStorage.setItem(SYNC_KEY,e.target.checked?'1':'0');if(e.target.checked)onLookupSync()}
  catch{e.target.checked=!e.target.checked;toast('Could not save lookup sync preference')}
 };
 function renderVocab(){
  if($('vocabScreen').hidden)return;
  const root=$('vocabList'),f=vocabFilterState(),rows=vocabAllEntries().map(r=>({...r,type:isArticleBook(r.book)?'articles':'books',topic:vocabTopicFor(r.book),source:vocabSourceName(r.book,r.n)}));
  const existing=new Set(rows.map(r=>r.ref));for(const ref of vocabSelectedKeys)if(!existing.has(ref))vocabSelectedKeys.delete(ref);
  const stats=activity.index(),memory=vocabMemoryMap(vocabTracker),level=$('lookupLevel').value;
  historyRows(stats,memory,f.query);
  const groups=buildVocabGroups(rows,f,memory).map(g=>{
   const a=stats.get(activity.root(g.word));
   return {...g,activity:a,...priority(a,g.status,g.count)}
  }).filter(g=>!level||g.label===level);
  const metric=g=>f.sort==='smart'?g.score:f.sort==='lookups'?g.activity?.count||0:g.activity?.last||0;
  if(['smart','lookups','lastLookup'].includes(f.sort))groups.sort((a,b)=>
   (f.view==='source'&&(a.rows[0].source.localeCompare(b.rows[0].source)||a.rows[0].book.localeCompare(b.rows[0].book)))||metric(b)-metric(a)||b.time-a.time);
  const total=groups.reduce((n,g)=>n+g.rows.length,0),unique=new Set(groups.map(g=>g.word)).size;
  $('vocabHardOnly').setAttribute('aria-pressed',String(f.status==='hard'));
  $('vocabRepeatedOnly').setAttribute('aria-pressed',String(f.repeated));
  $('vocabPendingOnly').setAttribute('aria-pressed',String(f.pending));
  $('vocabResetFilters').hidden=!(level||f.query||f.type!=='all'||f.source||f.topic||f.status||f.repeated||f.pending);
  $('vocabSummary').textContent=unique+' expressions · '+total+' occurrences'+(vocabSelectedKeys.size?' · selections include other filters':'');$('vocabFilterCount').textContent=[level,f.source,f.topic,f.status,f.repeated,f.pending].filter(Boolean).length?'('+[level,f.source,f.topic,f.status,f.repeated,f.pending].filter(Boolean).length+')':'';updateVocabSelection();root.replaceChildren();
  if(f.status&&!vocabTracker){addVocabText(root,'p','vocabEmpty','Sync review status before filtering by memory.');return}
  if(!groups.length){addVocabText(root,'p','vocabEmpty',rows.length?'No matching expressions.':'Read a book or article and save a word to see it here.');return}
  let previousSource=null;
  for(const g of groups.slice(0,vocabLimit)){
   const first=g.rows[0],n=first.n;
   if(f.view==='source'&&previousSource!==first.book){addVocabText(root,'h3','vocabChapter',first.source);previousSource=first.book}
   const group=addVocabText(root,'details','vocabGroup'),summary=addVocabText(group,'summary',''),main=addVocabText(summary,'div','vocabGroupMain');
   addVocabText(main,'div','vocabGroupTitle',n.phrase);const meanings=[...new Set(g.rows.filter(x=>!x.n.pending).map(x=>x.n.en?.meaning||x.n.meaning).filter(Boolean))];addVocabText(main,'p','vocabGroupPreview',meanings.length>1?meanings[0]+' · More meanings inside':meanings[0]||(g.rows.every(x=>x.n.pending)?'⏳ Waiting for translation':'Personal note'));
   const meta=addVocabText(main,'div','vocabGroupMeta');addVocabText(meta,'span','',g.rows.length===g.count?g.count+' occurrence(s)':g.rows.length+' / '+g.count+' occurrences');const topics=[...new Set(g.rows.map(x=>x.topic).filter(x=>x!=='unclassified'))];if(topics.length)addVocabText(meta,'span','',topics.map(x=>ARTICLE_CATEGORIES[x]||x).join(' · '));else if(g.rows.every(x=>x.book===first.book))addVocabText(meta,'span','',first.source);else addVocabText(meta,'span','',new Set(g.rows.map(x=>x.book)).size+' sources');
   if(g.activity?.count)addVocabText(main,'div','lookupStats',lookupSummary(g.activity));
   if(g.label)addVocabText(meta,'span','vocabBadge','Suggested · '+g.label);
   if(vocabTracker){const badge=addVocabText(meta,'span','vocabBadge',g.status==='untracked'?'Not tracked':g.status==='ignore'?'Ignored':g.status[0].toUpperCase()+g.status.slice(1));badge.dataset.state=g.status}
   if(g.rows.some(x=>x.n.pending))addVocabText(meta,'span','vocabBadge','Pending translation');
   const speak=addVocabText(summary,'button','vocabSpeak','🔊');speak.type='button';speak.setAttribute('aria-label','Pronounce '+n.phrase);speak.onclick=e=>{e.preventDefault();e.stopPropagation();vocabSpeak(n.phrase)};addVocabText(summary,'span','vocabGroupChevron','⌄');
   summary.addEventListener('click',event=>{
    if(!vocabSelecting&&!group.open&&!event.target.closest('button')&&meanings.length)activity.record(n.phrase)
   });
   group.open=vocabSelecting||vocabOpenGroups.has(g.key);group.ontoggle=()=>{if(vocabSelecting)return;if(group.open)vocabOpenGroups.add(g.key);else vocabOpenGroups.delete(g.key)};
   for(const r of g.rows)renderVocabOccurrence(group,r);
  }
  if(groups.length>vocabLimit){const more=vocabAction(root,'Show more ('+(groups.length-vocabLimit)+')',()=>{vocabLimit+=60;renderVocab()});more.className='vocabMore'}
 }
 function updateVocabReviewStatus(message){$('vocabReviewStatus').textContent=message||(!vocabTracker?'Memory tracker not synced':'Cached review status · '+(vocabTracker.updated_at||'date unavailable'));$('vocabReviewSync').disabled=vocabTrackerLoading}
 async function syncVocabReviewStatus(manual=false){
  if(vocabTrackerLoading||state.reviewBusy)return;
  if(!state.githubToken){if(manual)toast('Connect GitHub in Translation Center first');updateVocabReviewStatus(vocabTracker?'Cached review status · connect GitHub to refresh':'Connect GitHub to sync review status');return}
  if(state.githubBusy){if(manual)toast('Finish the current sync first');return}
  const token=state.githubToken;vocabTrackerLoading=true;updateVocabReviewStatus('Syncing review status…');
  try{if(!state.githubVerified)await verifyGitHub(token);const file=await ghRequest('/contents/03-Resources/English/review-tracker.json',{token});const next=validateVocabTracker(articleJSON(file));if(token!==state.githubToken)return;vocabTracker=next;try{localStorage.setItem(VOCAB_TRACKER_KEY,JSON.stringify(next))}catch{}updateVocabReviewStatus('Review status synced · '+(next.updated_at||'date unavailable'));if(!$('vocabScreen').hidden)renderVocab()}
  catch(e){updateVocabReviewStatus('Review sync failed · '+(vocabTracker?'cached status kept':'status unavailable'));if(manual)toast(e.message)}
  finally{vocabTrackerLoading=false;$('vocabReviewSync').disabled=false}
 }
 function resetVocabFilters(){vocabType='all';for(const b of $('vocabSourceTabs').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.vocabType==='all'));rebuildVocabSourceOptions();for(const id of ['lookupLevel','vocabBook','vocabTopic','vocabMemory','vocabSearch'])$(id).value='';$('vocabDuplicates').checked=false;$('vocabPending').checked=false;vocabLimit=60}
 let vocabFocusTimer;
 function focusVocabWord(root,n){
  const boxes=(n.rects||[]).filter(r=>r&&['x','y','w','h'].every(k=>Number.isFinite(r[k]))&&r.w>0&&r.h>0&&r.x>=0&&r.y>=0&&r.x<1&&r.y<1);
  if(!root||!boxes.length)return false;
  clearTimeout(vocabFocusTimer);document.querySelectorAll('.vocabFocus').forEach(el=>el.remove());
  for(const r of boxes){const el=document.createElement('div');el.className='vocabFocus';el.setAttribute('aria-hidden','true');Object.assign(el.style,{left:r.x*100+'%',top:r.y*100+'%',width:r.w*100+'%',height:r.h*100+'%'});root.append(el)}
  const box=root.getBoundingClientRect(),r=boxes[0],header=document.querySelector('header').getBoundingClientRect(),nav=$('readingNav').getBoundingClientRect(),top=Math.max(0,header.bottom),bottom=nav.height?nav.top:innerHeight;
  const anchor=state.readingMode==='scroll'?top+Math.max(80,innerHeight-top)*.36:top+Math.max(40,bottom-top)*.45;
  window.scrollTo({top:Math.max(0,window.scrollY+box.top+(r.y+r.h/2)*box.height-anchor),behavior:'auto'});
  const main=document.querySelector('main'),m=main.getBoundingClientRect();main.scrollLeft+=box.left+(r.x+r.w/2)*box.width-(m.left+m.width/2);
  vocabFocusTimer=setTimeout(()=>document.querySelectorAll('.vocabFocus').forEach(el=>el.remove()),2100);
  return true
 }
 $('vocabBtn').onclick=()=>showVocabulary();
 function showVocabulary(){
  hideNote();hideSelectionMenu(true);$('readerSettings').hidden=true;$('articleSettings').hidden=true;$('vocabScreen').hidden=false;navReconcile();
  $('vocabScreen').scrollTop=0;resetVocabFilters();$('vocabSort').value='smart';$('vocabView').value='words';$('vocabFilterPanel').open=false;
  vocabSelecting=false;vocabSelectedKeys.clear();vocabOpenGroups.clear();updateVocabSelection();
  try{if(!vocabTracker){const cached=JSON.parse(localStorage.getItem(VOCAB_TRACKER_KEY)||'null');if(cached)vocabTracker=validateVocabTracker(cached)}}catch{}
  updateVocabReviewStatus();renderVocab();void loadArticleCache().then(()=>{if(!$('vocabScreen').hidden){rebuildVocabSourceOptions();renderVocab()}});void syncVocabReviewStatus()
 }
 $('closeVocab').onclick=()=>{$('vocabScreen').hidden=true;onClose();if(!$('libraryScreen').hidden&&!$('articleScreen').classList.contains('article-reading'))void showLibrary()};
 for(const b of $('vocabSourceTabs').querySelectorAll('button'))b.onclick=()=>{vocabType=b.dataset.vocabType;for(const x of $('vocabSourceTabs').querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));$('vocabBook').value='';rebuildVocabSourceOptions();vocabLimit=60;renderVocab()};
 for(const id of ['lookupLevel','vocabBook','vocabTopic','vocabMemory','vocabSort','vocabView','vocabDuplicates','vocabPending'])$(id).onchange=()=>{vocabLimit=60;renderVocab();const book=$('vocabBook').value;if(book&&!isArticleBook(book)&&$('vocabView').value==='source'&&!vocabChapterCache.has(book))void vocabChapters(book).then(()=>{if(!$('vocabScreen').hidden&&$('vocabBook').value===book)renderVocab()})};
 $('vocabSearch').oninput=()=>{vocabLimit=60;renderVocab()};
 $('vocabHardOnly').onclick=()=>{
  if(!vocabTracker){$('vocabFilterPanel').open=true;void syncVocabReviewStatus(true);return}
  const field=$('vocabMemory');field.value=field.value==='hard'?'':'hard';field.onchange();
 };
 for(const [button,field] of [['vocabRepeatedOnly','vocabDuplicates'],['vocabPendingOnly','vocabPending']]){
  $(button).onclick=()=>{$(field).checked=!$(field).checked;$(field).onchange()};
 }
 $('vocabResetFilters').onclick=()=>{resetVocabFilters();renderVocab()};
 $('vocabReviewSync').onclick=()=>void syncVocabReviewStatus(true);
 document.addEventListener('pointerdown',e=>{for(const m of $('vocabList').querySelectorAll('.vocabMenu[open]'))if(!m.contains(e.target))m.open=false});


 function cacheReviewStatus(t){vocabTracker=validateVocabTracker(t);try{localStorage.setItem(VOCAB_TRACKER_KEY,JSON.stringify(vocabTracker))}catch{}updateVocabReviewStatus('Review status synced · '+(t.updated_at||'date unavailable'));if(!$('vocabScreen').hidden)renderVocab()}
 return Object.freeze({render:renderVocab,show:showVocabulary,deleteEntries:deleteVocabEntries,focusWord:focusVocabWord,invalidateChapters:book=>vocabChapterCache.delete(book),cacheReviewStatus,isTrackerLoading:()=>vocabTrackerLoading});
}
