import {createActivity,priority,SYNC_KEY} from './lookup-activity.mjs';
import assert from 'node:assert/strict';
import {createVocabulary} from '../ui/vocabulary.mjs';
import {vocabEntries,vocabRef} from './vocabulary-model.mjs';
export async function runVocabularyControllerTests(){
 const savedGlobals=new Map(),nodes=new Map(),messages=[],writes=[],cache=new Map();
 const state={notes:{book:{'1:bright':{phrase:'bright',page:1,meaning:'shining',rects:[]}}},inbox:[{id:'fixture',book:'book',noteKey:'1:bright'}],githubToken:'',githubBusy:false,cloudRunning:false,openingBook:false,reviewBusy:false};
 function node(tag='div'){return {addEventListener(){},tagName:tag.toUpperCase(),children:[],dataset:{},style:{},value:'',textContent:'',hidden:false,checked:false,open:false,attrs:{},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},setAttribute(k,v){this.attrs[k]=v},querySelectorAll(selector){return this.children.filter(x=>selector==='button'?x.tagName==='BUTTON':false)},get options(){return this.children},classList:{contains:()=>false}}}
 function get(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)}
 const document={getElementById:get,createElement:node,addEventListener(){}};
 const old={document,localStorage:{getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v)}};
 for(const [key,value] of Object.entries(old)){savedGlobals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})}
 try{
  for(const kind of ['all','books','articles']){const el=node('button');el.dataset.vocabType=kind;get('vocabSourceTabs').append(el)}
  get('vocabScreen').hidden=true;get('libraryScreen').hidden=true;
  const noop=()=>{};const entries=book=>vocabEntries(state.notes,book);
  const activity=createActivity(old.localStorage,w=>w.toLowerCase(),w=>['swore','sworn'].includes(w)?'swear':w,noop,assert.fail);
  activity.record('Swore');activity.record('sworn');
  assert.equal(activity.index().get('swear').count,1);
  assert.equal(await activity.sync(assert.fail,assert.fail),false);
  old.localStorage.setItem(SYNC_KEY,'1');
  let remote={sha:'test',data:{version:1,events:[1,2].map(d=>[Date.now()-86400000*d,'swear','lookup'])}};
  await activity.sync(async()=>remote,async data=>{remote.data=data});
  await activity.sync(async()=>remote,assert.fail);
  const stats=activity.index().get('swear');
  assert.equal(stats.count,3);assert.equal(priority(stats,'new').label,'Difficult');
  assert.ok(priority(stats,'known').score<0);
  assert.equal(priority({...stats,streak:2},'new').label,'Struggling');
  const controller=createVocabulary({activity,priority,onLookupSync:noop,state,pdfjsLib:{},pdfContentsFor:noop,retrieveBook:noop,vocabEntries:entries,vocabAllEntries:()=>Object.keys(state.notes).flatMap(book=>entries(book).map(({key,n})=>({book,key,n,ref:vocabRef(book,key)}))),vocabSourceName:()=> 'Fixture Book',vocabTopicFor:()=> 'unclassified',persistVocabularyState:async(notes,inbox)=>{writes.push([notes,inbox]);state.notes=notes;state.inbox=inbox},openVocabPage:noop,viewSavedNote:noop,toast:(message,undo)=>messages.push({message,undo}),hideNote:noop,hideSelectionMenu:noop,navReconcile:noop,loadArticleCache:async()=>{},showLibrary:noop,verifyGitHub:noop,ghRequest:noop,articleJSON:x=>x,onClose:noop});
  controller.show();await Promise.resolve();
  assert.equal(get('vocabSummary').textContent,'1 expressions · 1 occurrences');
  get('vocabSearch').value='missing';get('vocabSearch').oninput();assert.match(get('vocabList').children[0].textContent,/No matching/);
  get('vocabResetFilters').onclick();assert.equal(get('vocabSearch').value,'');
  controller.cacheReviewStatus({schema_version:1,updated_at:'2026-12-31',expressions:[{expression:'bright',status:'hard'}]});
  assert.match(get('vocabReviewStatus').textContent,/Review status synced/);assert.equal(JSON.parse(cache.get('reader-vocab-review-cache-v1')).expressions[0].status,'hard');
  state.githubBusy=true;controller.deleteEntries('book',['1:bright']);assert.equal(writes.length,0);state.githubBusy=false;
  controller.deleteEntries('book',['1:bright']);await Promise.resolve();assert.equal(writes.length,1);assert.equal(state.inbox.length,0);assert.equal(state.notes.book['1:bright'],undefined);
  const undo=messages.find(x=>x.undo)?.undo;assert.equal(typeof undo,'function');await undo();assert.equal(writes.length,2);assert.equal(state.notes.book['1:bright'].meaning,'shining');assert.equal(state.inbox[0].id,'fixture');
  controller.render();assert.equal(get('vocabSummary').textContent,'1 expressions · 1 occurrences');get('closeVocab').onclick();assert.equal(get('vocabScreen').hidden,true);
 }finally{for(const [key,desc] of savedGlobals){if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key]}}
 return 'Vocabulary controller: screen filters, review cache, busy guard, delete and undo passed';
}
