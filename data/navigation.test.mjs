import assert from 'node:assert/strict';
import {NAV_MARK,planNavigation,createNavigation} from '../ui/navigation.mjs';
assert.deepEqual(planNavigation([],['pdf','note']),{back:0,push:[['pdf'],['pdf','note']]});
assert.deepEqual(planNavigation(['pdf','note'],['pdf','vocabulary']),{back:-1,push:[]});
assert.deepEqual(planNavigation(['pdf'],['pdf']),{back:0,push:[]});
assert.deepEqual(planNavigation(['pdf','note'],[]),{back:-2,push:[]});
const nodes=new Map(),tasks=[],events={},calls=[];
function get(id){if(!nodes.has(id))nodes.set(id,{id,hidden:true,open:false,style:{display:'none'},click(){calls.push(id)},close(){this.open=false;calls.push('close:'+id)}});return nodes.get(id)}
const document={getElementById:get,querySelectorAll:()=>[...nodes.values()].filter(n=>n.open&&n.id.endsWith('Dialog')),addEventListener(){}};
const window={addEventListener:(k,fn)=>events[k]=fn};
let entries=[],index=0;
const history={get state(){return entries[index]},replaceState(value){entries[index]=value},pushState(value){entries=entries.slice(0,index+1);entries.push(value);index++},go(delta){index+=delta;tasks.push(()=>events.popstate())}};
const state={document:{numPages:3},openingBook:false,rendering:false,articleActive:null,reviewBusy:false,syncCenterResolving:false};
const noop=()=>{};
const nav=createNavigation({document,window,history,MutationObserver:class{observe(){}},queueMicrotask:fn=>tasks.push(fn),state,hideNote:()=>{get('panel').style.display='none';calls.push('note')},hideSelectionMenu:noop,learningBack:noop,learningLayers:()=>[],toast:m=>calls.push(m),closeReview:noop,stopArticleTrim:()=>calls.push('stopTrim'),setArticleOptions:noop,closeFlow:noop,openLibraryExplicit:()=>{get('libraryScreen').hidden=false;calls.push('library')}});
function flush(){for(let i=0;tasks.length&&i<30;i++)tasks.shift()();assert.equal(tasks.length,0)}
assert.deepEqual(history.state[NAV_MARK],[]);
nav.schedule();nav.schedule();assert.equal(tasks.length,1);flush();assert.deepEqual(history.state[NAV_MARK],['pdf']);
get('panel').style.display='block';nav.reconcile();assert.deepEqual(history.state[NAV_MARK],['pdf','note']);
history.go(-1);flush();assert.equal(calls.at(-1),'note');assert.deepEqual(history.state[NAV_MARK],['pdf']);
get('articleScreen').hidden=false;get('originalReaderForm').hidden=false;nav.reconcile();assert.deepEqual(history.state[NAV_MARK],['pdf','articles','originalReaderForm']);
history.go(-1);flush();assert.equal(calls.at(-1),'stopTrim');assert.equal(get('originalReaderForm').hidden,true);
get('articleScreen').hidden=true;get('vocabScreen').hidden=false;nav.reconcile();flush();assert.deepEqual(history.state[NAV_MARK],['pdf','vocabulary']);assert.equal(calls.at(-1),'stopTrim','programmatic stack reconciliation does not trigger feature back');
get('vocabScreen').hidden=true;nav.reconcile();flush();assert.deepEqual(history.state[NAV_MARK],['pdf']);
state.openingBook=true;history.go(-1);flush();assert.match(calls.at(-1),/wait for the book/);assert.deepEqual(history.state[NAV_MARK],['pdf']);
state.openingBook=false;history.go(-1);flush();assert.equal(calls.at(-1),'library');assert.deepEqual(history.state[NAV_MARK],[]);
console.log('Navigation: history planning, coalescing, browser back, overlay trim, programmatic transitions and busy guard passed');
