import assert from 'node:assert/strict';
import {createPdfReader} from '../ui/pdf-reader.mjs';
export async function runPdfReaderControllerTests(){
 const saved=new Map(), nodes=new Map(),storage=new Map(),events=[];
 function stub(id){if(!nodes.has(id))nodes.set(id,{hidden:false,style:{},children:[],clientWidth:420,replaceChildren(...children){this.children=children},append(child){this.children.push(child)},getBoundingClientRect(){return {width:20}},getContext(){return {}}});return nodes.get(id)}
 const document={getElementById:stub,querySelector:stub,createElement:()=>({style:{},getBoundingClientRect:()=>({width:20})})};
 let release,renderCount=0,fail=false;
 const page={getViewport:({scale})=>({width:400*scale,height:800*scale,transform:[scale,0,0,scale,0,0]}),
 render(){renderCount++;return {promise:fail?Promise.reject(Error('fixture render error')):renderCount===1?new Promise(r=>{release=r}):Promise.resolve()}},
 async getTextContent(){return {items:[{str:'',transform:[]},{str:'hello',transform:[2,0,0,10,7,20],fontName:'fixture',width:20}]}}};
 const state={doc:{numPages:3,getPage:async()=>page},pageNum:1,fileId:'sample',readingMode:'page',toolbarMode:'sticky',zoom:1,rendering:false,openingBook:false,cloudApplying:false,metadataSuspended:false,selectionDraft:null,history:()=>({page:1,progressAt:0}),position:()=>1};
 try{
  for(const [key,value] of Object.entries({document,devicePixelRatio:2,getComputedStyle:()=>({paddingLeft:'10',paddingRight:'10'}),localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}})){
   saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  }
  const reader=createPdfReader({state,pdfjsLib:{Util:{transform:(_a,b)=>b}},hideSelectionMenu:()=>events.push('hide'),recordReading:()=>events.push('record'),drawHighlights:()=>events.push('highlight'),updateNav:()=>events.push('nav'),syncPdfPanMode:()=>events.push('pan'),pdfToolbarOffset:()=>0,captureSelection:()=>null});
  await reader.render();assert.equal(renderCount,0,'library visible prevents rendering');
  stub('libraryScreen').hidden=true;
  const first=reader.render();assert.equal(state.rendering,true);
  await Promise.resolve();assert.equal(renderCount,1);
  state.zoom=1.5;await reader.render();assert.equal(renderCount,1,'busy render is queued');
  release();await first;
  assert.equal(renderCount,2);assert.equal(state.rendering,false);
  assert.equal(stub('canvas').width,1200);assert.equal(stub('canvas').height,2400);
  assert.equal(stub('page').style.width,'600px');assert.equal(stub('textLayer').children.length,1);
  const span=stub('textLayer').children[0];assert.equal(span.textContent,'hello');assert.equal(span.style.left,'7px');assert.equal(span.style.top,'10px');assert.equal(span.style.transform,'scaleX(1.5)');
  assert.equal(events.filter(x=>x==='record').length,2);assert.equal(events.at(-1),'pan');
  reader.setCurrentPage(2);assert.equal(state.pageNum,2);reader.setCurrentPage(4);assert.equal(state.pageNum,2);
  fail=true;await assert.rejects(reader.render(),/fixture render error/);assert.equal(state.rendering,false,'error releases shared activity guard');assert.equal(events.at(-1),'pan');
  fail=false;await reader.render();assert.equal(state.rendering,false);
  storage.set('reader-scroll-anchor-v1:sample',JSON.stringify({page:2,offset:0.4}));assert.equal(reader.rawScrollAnchor('sample').page,2);reader.forgetScrollAnchor('sample');assert.equal(reader.rawScrollAnchor('sample'),null);
  assert.equal(reader.currentScrollAnchor(),null);assert.deepEqual(reader.renderedRoots(),[]);assert.equal(reader.slot(1),undefined);reader.clearContinuous();
 }finally{for(const [key,desc] of saved){if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key]}}
 return 'PDF reader controller: page render, queued zoom, text layer, progress, error recovery and anchor storage passed';
}
