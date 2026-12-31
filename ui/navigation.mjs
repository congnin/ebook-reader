// Navigation owns browser history and overlay back priority, not feature internals.
export const NAV_MARK='reading-space-stack-v2';
export function planNavigation(prior,next){
 let common=0;while(common<prior.length&&common<next.length&&prior[common]===next[common])common++;
 return common<prior.length?{back:common-prior.length,push:[]}:{back:0,push:next.slice(common).map((_,i)=>next.slice(0,common+i+1))}
}
export function createNavigation({document,window,history,MutationObserver,queueMicrotask,state,hideNote,hideSelectionMenu,learningBack,learningLayers,toast,closeReview,stopArticleTrim,setArticleOptions,closeFlow,openLibraryExplicit}){
 const $=id=>document.getElementById(id);
 let navClosing=false,navScheduled=false;
 function navVisible(id){const e=$(id);return !!e&&!e.hidden}
 function navBackAction(){
  const modal=[...document.querySelectorAll('dialog[open]')].pop();
  if(modal)return ()=>{if(modal.id==='syncCenter'&&state.syncCenterResolving)return;modal.close()};
  if($('panel').style.display==='block')return hideNote;
  if($('selectionMenu').style.display==='block')return ()=>hideSelectionMenu(true);
  if(navVisible('learningScreen'))return ()=>learningBack();
  if(navVisible('helpScreen'))return ()=>$('closeHelp').click();
  if(navVisible('reviewScreen')){
   if(state.reviewBusy)return ()=>toast('Please wait for review sync to finish.');
   if(navVisible('reviewSession'))return ()=>$('reviewEnd').click();
   if(navVisible('adaptivePanel'))return ()=>{$('adaptivePanel').hidden=true};
   return closeReview;
  }
  if(navVisible('vocabScreen'))return ()=>$('closeVocab').click();
  if(navVisible('aiScreen')){
   if(navVisible('connectionPanel'))return ()=>{$('connectionPanel').hidden=true};
   if(navVisible('syncPanel'))return ()=>{$('syncPanel').hidden=true};
   return ()=>$('closeInbox').click();
  }
  if(navVisible('articleScreen')){
   if(navVisible('articleSettings'))return ()=>{$('articleSettings').hidden=true};
   if($('articleNoteActions').open)return ()=>{$('articleNoteActions').open=false};
   if(!state.articleActive&&navVisible('originalReaderForm'))return ()=>{stopArticleTrim();$('originalReaderForm').hidden=true};
   if(!state.articleActive&&navVisible('articleForm'))return ()=>{$('articleForm').hidden=true};
   if(!state.articleActive&&navVisible('articleChoices'))return ()=>setArticleOptions(false);
   return ()=>$('articleBack').click();
  }
  if(navVisible('flowView'))return closeFlow;
  if(navVisible('readerSettings'))return ()=>{$('readerSettings').hidden=true};
  if($('compactMenu').open)return ()=>{$('compactMenu').open=false};
  if(!navVisible('libraryScreen')&&state.document)return ()=>{if(state.openingBook||state.rendering){toast('Please wait for the book to finish loading.');return}openLibraryExplicit()};
  return null;
 }

 function navLayers(){
  const a=[];
  if(!navVisible('libraryScreen')&&state.document)a.push('pdf');
  if(navVisible('articleScreen')){a.push('articles');if(state.articleActive)a.push('article');if(navVisible('articleForm')&&!state.articleActive)a.push('articleForm');if(navVisible('articleChoices')&&!state.articleActive)a.push('articleChoices');if(navVisible('originalReaderForm')&&!state.articleActive)a.push('originalReaderForm');if(navVisible('articleSettings'))a.push('articleSettings')}
  if(navVisible('aiScreen')){a.push('inbox');if(navVisible('connectionPanel'))a.push('connection');if(navVisible('syncPanel'))a.push('sync')}
  if(navVisible('vocabScreen'))a.push('vocabulary');
  if(navVisible('reviewScreen')){a.push('review');if(navVisible('reviewSession'))a.push('session');else if(navVisible('adaptivePanel'))a.push('adaptive')}
  if(navVisible('helpScreen'))a.push('help');
  a.push(...learningLayers());
  if(navVisible('flowView'))a.push('flow');
  if(navVisible('readerSettings'))a.push('settings');
  if($('compactMenu').open)a.push('menu');
  if($('panel').style.display==='block')a.push('note');
  if($('articleZoom').open)a.push('image');
  if($('readingTitleDialog').open)a.push('readingTitle');
  if($('dataBackupDialog').open)a.push('backup');
  if($('syncCenter').open)a.push('syncCenter');
  return a
 }
 function navReconcile(){
  if(navClosing)return;
  const next=navLayers(),prior=history.state?.[NAV_MARK]||[];
  const plan=planNavigation(prior,next);
  if(plan.back){navClosing=true;history.go(plan.back);return}
  for(const layers of plan.push)history.pushState({[NAV_MARK]:layers},'');
 }
 function navSchedule(){if(navScheduled)return;navScheduled=true;queueMicrotask(()=>{navScheduled=false;navReconcile()})}
 history.replaceState({[NAV_MARK]:[]},'');
 window.addEventListener('popstate',()=>{
  const target=history.state?.[NAV_MARK]||[];
  if(navClosing){navClosing=false;navSchedule();return}
  const current=navLayers();
  if(target.length<current.length){const action=navBackAction();if(action)action()}
  navSchedule()
 });
 const navObserver=new MutationObserver(navSchedule);
 for(const id of ['learningScreen','learningHome','learningCourse','learningReader','flowView','libraryScreen','helpScreen','reviewScreen','reviewSession','adaptivePanel','vocabScreen','aiScreen','connectionPanel','syncPanel','articleScreen','articleSettings','articleForm','articleChoices','originalReaderForm','readerSettings','compactMenu','panel','articleZoom','smartRecallDialog','readingTitleDialog','dataBackupDialog','syncCenter'])navObserver.observe($(id),{attributes:true,attributeFilter:['hidden','open','style','class']});
 document.addEventListener('click',navSchedule,true);


 return Object.freeze({reconcile:navReconcile,schedule:navSchedule});
}
