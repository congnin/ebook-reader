import assert from 'node:assert/strict';
import {createArticleReader} from '../ui/article-reader.mjs';
export async function runArticleReaderControllerTests(){
 const originals=new Map(),nodes=new Map(),frames=[],timers=new Map(),store=new Map(),saved=[],errors=[],queued=[];
 let seq=0,marks=0,resolvePrivate,revoked=[],created=[];
 function element(tag='div',cls='',text=''){
  const classes=new Set(cls.split(' ').filter(Boolean)),attrs=new Map();
  return {tagName:tag.toUpperCase(),className:cls,children:[],dataset:{},style:{setProperty(k,v){this[k]=v}},textContent:text??'',hidden:false,isConnected:true,scrollTop:0,scrollHeight:1000,clientHeight:400,naturalWidth:0,complete:false,rect:{top:0,bottom:100,height:100},
   classList:{add:k=>classes.add(k),contains:k=>classes.has(k)},setAttribute(k,v){attrs.set(k,v)},getAttribute:k=>attrs.get(k),removeAttribute(k){attrs.delete(k);delete this[k]},
   append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},getBoundingClientRect(){return this.rect},closest(){return null},querySelectorAll(){return all(this).filter(n=>n.dataset?.blockId)},
   close(){this.open=false},showModal(){this.open=true}};
 }
 function all(node){return node.children.flatMap(c=>typeof c==='object'?[c,...all(c)]:[])}
 function get(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)}
 const doc={getElementById:get,createTextNode:text=>({textContent:text,children:[]})};
 const noop=()=>{};
 const add=(parent,tag,cls,text)=>{const el=element(tag,cls,text);parent.append(el);return el};
 const state={active:{id:'article1',category:'other',kind:'original',local_original:true,title:{en:'Original'},source:{name:'Fixture'},blocks:[
 {id:'p1',type:'paragraph',en:'Hello world.'},
 {id:'photo',type:'image',image:{caption:{en:'Caption'},credit:'Fixture',rights:'Test',localBlob:new Blob(['image'],{type:'image/png'}),url:'https://example.org/photo.png'}},
 {id:'caption',type:'paragraph',en:'Caption',caption:true}
 ]},mode:'tap',prefs:{font:19,line:1.7,images:true},updatePrefs(patch){this.prefs={...this.prefs,...patch}},highlights:true,toolbarMode:'sticky',githubToken:'fixture',notes:{},inbox:[]};
 const realURL=globalThis.URL;class FakeURL extends realURL{static createObjectURL(){const url='blob:fixture/'+(++seq);created.push(url);return url}static revokeObjectURL(url){revoked.push(url)}}
 try{
  for(const [key,value] of Object.entries({document:doc,URL:FakeURL,localStorage:{setItem:(k,v)=>store.set(k,v)},requestAnimationFrame:fn=>frames.push(fn),setTimeout:fn=>{timers.set(++seq,fn);return seq},clearTimeout:id=>timers.delete(id)})){
   originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  }
  get('articleBack').parentElement=element();get('articleBack').parentElement.rect={top:0,bottom:40,height:40};get('articleBack').parentElement.clientHeight=40;
  const reader=createArticleReader({state,articleAdd:add,articleLink:(p,url,label,cls)=>{const a=add(p,'a',cls,label);a.href=url;return a},articleError:m=>errors.push(m),ghRequest:()=>new Promise(r=>{resolvePrivate=r}),articleEndpoint:x=>x,articleBytes:()=>new Uint8Array([1]),syncSmartRecallControls:noop,syncToolbar:noop,applyReaderTheme:noop,saveProgress:(id,a)=>saved.push({id,a}),previewParagraph:(panel,phrase,request)=>{panel.request=request},queueParagraphTranslation:async item=>{queued.push(item);return true},toast:noop,openReview:noop,drawArticleMarks:()=>marks++});
  reader.render();assert.equal(marks,1);
  const body=get('articleBody'),items=all(body);
  const img=items.find(x=>x.tagName==='IMG'),fig=items.find(x=>x.tagName==='FIGURE'),toggle=items.find(x=>x.passageKey);
  assert.equal(img.src,created[0]);assert.ok(fig.classList.contains('hasFollowingCaption'));assert.equal(all(fig).filter(x=>x.tagName==='FIGCAPTION').length,0);
  img.naturalWidth=20;img.onload();assert.equal(img.hidden,false);
  assert.equal(toggle.translationPanel.hidden,true);
  toggle.toggleTranslation();assert.equal(toggle.translationPanel.hidden,false);assert.equal(queued.length,0);
  await toggle.translationPanel.request({isConnected:true});assert.equal(queued[0].anchor.blockId,'p1');assert.equal(queued[0].phrase,'Hello world.');
  const block=items.find(x=>x.dataset.blockId==='p1');block.rect={top:28,bottom:128,height:100};get('articleScreen').scrollTop=300;
  const anchor=reader.captureAnchor();assert.equal(anchor.blockId,'p1');assert.equal(anchor.offset,0.2);assert.equal(anchor.ratio,0.5);
  reader.updateProgress();assert.equal(saved[0].id,'article1');assert.equal(get('articleProgress').textContent,'50%');
  reader.restoreAnchor({blockId:'missing',ratio:0.25});reader.onPageHide();assert.equal(saved.length,1);
  while(frames.length)frames.shift()();assert.equal(get('articleScreen').scrollTop,150);assert.equal(get('articleProgress').textContent,'25%');
  reader.onScroll();reader.onScroll();assert.equal(timers.size,1);for(const [id,fn] of timers){timers.delete(id);fn()}assert.equal(saved.length,2);
  reader.changePrefs({images:false},true);assert.ok(revoked.includes(created[0]));assert.equal(all(body).filter(x=>x.tagName==='IMG').length,0);assert.equal(JSON.parse(store.get('reader-article-display-v1')).images,false);
  while(frames.length)frames.shift()();
  state.prefs.images=true;state.active={...state.active,blocks:[{id:'private',type:'image',image:{caption:{en:'Private'},credit:'Fixture',rights:'Test',path:'photo.png'}}]};
  reader.render();const stale=all(body).find(x=>x.tagName==='IMG');assert.ok(resolvePrivate);
  const count=created.length;reader.finishReading();state.active=null;resolvePrivate({});await Promise.resolve();await Promise.resolve();
  assert.equal(created.length,count,'stale private image must not allocate an object URL');assert.equal(stale.src,undefined);assert.equal(errors.length,0);
  assert.equal(reader.captureAnchor(),null);
 }finally{for(const [key,desc] of originals){if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key]}}
 return 'Article reader controller: rendering, captions, translation callback, anchors, progress debounce, image cleanup and stale request guard passed';
}
