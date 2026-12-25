import {focusRequest} from './explanation-focus.mjs?v=1';
import { plain, safeKey, validateCloud, emptyCloud, writeStorageBatch, resolveNoteKey, isArticleBook, validArticleNoteAnchor, hasBilingual, equalCloud } from './core.mjs?v=2';

export const METADATA_KEYS=Object.freeze({notes:'pdf-notes-v1',inbox:'reading-ai-inbox-v1',history:'pdf-reading-history-v1',cloud:'reader-cloud-replica-v1'});
// Keep legacy keys and JSON shapes. A future IndexedDB adapter will replace this boundary.
export class LocalMetadataRepository {
 constructor(storage){this.storage=storage;this.baseline=new Map();this.failed=false}
 load(){
  if(this.baseline.size)throw Error('Metadata already loaded');
  const out={};
  for(const [name,key] of Object.entries(METADATA_KEYS)){
   const raw=this.storage.getItem(key);this.baseline.set(key,raw);
   try{const value=raw===null?(name==='inbox'?[]:name==='cloud'?emptyCloud():{}):JSON.parse(raw);
    if(name==='inbox'?!Array.isArray(value):!plain(value))throw Error('Invalid shape');
    if(name==='cloud')validateCloud(value);
    out[name]=value
   }catch(e){this.failed=true;throw Error('Cannot read '+key+'; original data retained.',{cause:e})}
  }return out
 }
 assertCurrent(){
  if(this.failed||this.baseline.size!==Object.keys(METADATA_KEYS).length)throw Error('Metadata unavailable. Reload or recover your backup.');
  for(const [key,raw] of this.baseline)if(this.storage.getItem(key)!==raw)throw Error('Data changed in another tab. Reload before editing or syncing.')
 }
 commit(fields,positions=[]){
  this.assertCurrent();
  const writes=[];
  for(const [name,value] of Object.entries(fields)){
   if(!Object.hasOwn(METADATA_KEYS,name))throw Error('Unknown metadata field');
   if(name==='inbox'?!Array.isArray(value):!plain(value))throw Error('Invalid metadata shape');
   if(name==='cloud')validateCloud(value);
   const key=METADATA_KEYS[name],raw=JSON.stringify(value);if(this.baseline.get(key)!==raw)writes.push([key,raw])
  }
  for(const [id,page] of positions){if(!safeKey(id)||!Number.isInteger(page)||page<1)throw Error('Invalid PDF position');const key='pdf-position-'+id,raw=String(page);if(this.storage.getItem(key)!==raw)writes.push([key,raw])}
  if(!writes.length)return;
  try{writeStorageBatch(this.storage,writes)}catch(e){
   // A failed rollback must never allow another write from an uncertain snapshot.
   if(/rollback failed/i.test(e.message))this.failed=true;
   for(const [key,raw] of this.baseline)if(this.storage.getItem(key)!==raw)this.failed=true;
   throw e
  }
  for(const [key,raw] of writes)if(this.baseline.has(key))this.baseline.set(key,raw)
 }
 saveVocabulary(notes,inbox){this.commit({notes,inbox})}
 saveInbox(inbox){this.commit({inbox})}
 saveHistory(history,positions=[]){this.commit({history},positions)}
 saveCloud(cloud){this.commit({cloud})}
 saveMerged(notes,inbox,history,cloud,positions){this.commit({notes,inbox,history,cloud},positions)}
 position(id){return Number(this.storage.getItem('pdf-position-'+id))||0}
}
export function stageQueue(notes,inbox,item,newId,now){
 const unchanged={notes,inbox,added:false,changed:false};
 if(!item?.phrase||!safeKey(item.book))return unchanged;
 const article=isArticleBook(item.book);
 if(article&&(!validArticleNoteAnchor(item.anchor)||item.phrase.length!==item.anchor.end-item.anchor.start))throw Error('Invalid article selection');
 if(!article&&(!Number.isInteger(item.page)||item.page<1))throw Error('Invalid PDF page');
 const all=notes[item.book]||{},key=resolveNoteKey(item,all),prior=all[key];
 const duplicate=inbox.some(x=>x.book===item.book&&(article?x.noteKey===key:x.page===item.page&&(x.noteKey?x.noteKey===key:x.phrase===item.phrase&&x.context===item.context)));
 if(article&&(duplicate||hasBilingual(prior)))return unchanged;
 let nextNotes=notes,nextInbox=inbox,request=null,mark=prior;
 if(!duplicate){request={id:newId(),book:item.book,noteKey:key,phrase:item.phrase,context:item.context,...(focusRequest(item.focus)?{focus:item.focus}:{}),...(article?{anchor:item.anchor,articleTitle:item.articleTitle}:{page:item.page}),createdAt:now};nextInbox=[...inbox,request]}
 if(article||(!prior?.meaning&&item.rects?.length)){
  mark={...prior,...(!prior&&item.focus==='translation'?{translationOnly:true}:{}),phrase:item.phrase,context:item.context,...(article?{anchor:item.anchor,articleTitle:item.articleTitle,rects:[]}:{page:item.page,rects:item.rects}),meaning:prior?.meaning||'',pending:true,createdAt:prior?.createdAt||prior?.updatedAt||now,updatedAt:now};
  nextNotes={...notes,[item.book]:{...all,[key]:mark}}
 }
 return {notes:nextNotes,inbox:nextInbox,added:!duplicate,changed:nextNotes!==notes||nextInbox!==inbox,request,mark,key}
}
export function stageQuickUndo(notes,inbox,book,key,mark,request){
 const current=notes[book]?.[key],queued=request&&inbox.find(x=>x.id===request.id);
 if(!mark||!equalCloud(current,mark)||!request||!equalCloud(queued,request))throw Error('This note or request has changed; Undo is no longer safe.');
 const nextBook={...notes[book]};delete nextBook[key];
 return {notes:{...notes,[book]:nextBook},inbox:inbox.filter(x=>x.id!==request.id)}
}
export function stageInboxIds(inbox,newId){let changed=false;const next=inbox.map(item=>{if(item.id)return item;changed=true;return {...item,id:newId()}});return changed?next:inbox}
export function stageIssueNumbers(inbox,assignments){let changed=false;const next=inbox.map(item=>{const number=assignments.get(item.id);if(!Number.isInteger(number)||number<1||number===item.issueNumber)return item;changed=true;return {...item,issueNumber:number}});return changed?next:inbox}

export function stageRegenerate(notes,inbox,book,key,newId,now,focus){
 const all=notes[book],n=all?.[key];
 if(!hasBilingual(n))throw Error('Open a translated note first.');
 if(inbox.some(x=>x.book===book&&resolveNoteKey(x,all)===key))return {inbox,added:false};
 const request={id:newId(),book,noteKey:key,phrase:n.phrase,context:n.context||'',regenerate:true,createdAt:now,...(focusRequest(focus)?{focus}:{}),
  ...(isArticleBook(book)?{anchor:n.anchor,articleTitle:n.articleTitle}:{page:n.page})};
 return {inbox:[...inbox,request],added:true}
}
