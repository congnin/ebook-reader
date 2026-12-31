// Exercise the actual reader app orchestration with deterministic time/transport.
// No real GitHub, credentials, browser storage or assistant invocation.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import {eventScopes,SyncHint} from './realtime-provider.mjs';
import {TranslationSweep,translationPollInterval,translationFailure} from './translation-sync.mjs';
import {stageResults,decodeResultFile} from './core.mjs';
const source=readFileSync(new URL('../reader-app.mjs',import.meta.url),'utf8');
const slice=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j)};
function fixture(){
 let now=100000,seq=0,reads=[],writes=0,cloud=0,articles=0,safe=true;
 const timers=new Map(), files=new Map();
 const item=(n)=>({id:'request-'+n,issueNumber:n,book:'demo',noteKey:'1:word'+n,page:1,phrase:'word'+n,context:'Synthetic',createdAt:'2026-12-23T00:00:00Z'});
 let inbox=[item(1),item(2),{...item(3),issueNumber:undefined}],notes={};
 const ctx=vm.createContext({
  eventScopes,SyncHint,TranslationSweep,translationPollInterval,translationFailure,decodeResultFile,
  Date:{now:()=>now},setTimeout:(fn,ms)=>{timers.set(++seq,{fn,due:now+ms});return seq},clearTimeout:n=>timers.delete(n),
  realtimeActive:()=>true,realtimeHint:new SyncHint(),cloudRunning:false,cloudTimer:null,scheduleCloud:()=>cloud++,
  requestArticleRefresh:()=>articles++,realtimeProvider:{ready:true},
  githubToken:'synthetic',document:{hidden:false},navigator:{onLine:true},metadataSuspended:false,
  tutorBook:()=> 'demo',hasIssue:x=>Number.isSafeInteger(x.issueNumber)&&x.issueNumber>0,
  tutorQueue:book=>inbox.filter(x=>x.book===book),get aiInbox(){return inbox},
  paintTutor:()=>{},safeTutorUpdate:()=>safe,toast:()=>{},
  resultPath:n=>'results/'+n+'.json',
  ghRequest:async(path,options)=>{assert.equal(options.token,'synthetic');const n=Number(path.match(/(\d+)\.json$/)[1]);reads.push(n);const value=files.get(n);if(value instanceof Error)throw value;if(typeof value==='function')return value();return value??null},
  applyResults:async rows=>{writes++;const staged=stageResults(notes,inbox,rows);notes=staged.notes;inbox=staged.inbox;return staged.count}
 });
 const code=slice('function queueRealtimeHint(', 'function cloudStatus(')+
  slice('let tutorTimer,tutorTimerDue=', 'function tutorBook(')+
  slice('function cancelTutorTimer(', 'function safeTutorUpdate(')+
  slice('async function checkTutor(', 'let noticeTimer;');
 vm.runInContext(code,ctx);
 const call=code=>vm.runInContext(code,ctx);
 const tick=async(ms)=>{now+=ms;for(const [id,t] of [...timers])if(t.due<=now&&timers.delete(id))t.fn();for(let i=0;i<30;i++)await Promise.resolve()};
 const result=(n,id='request-'+n)=>({encoding:'base64',content:Buffer.from(JSON.stringify({results:[{id,en:{meaning:'Meaning '+n},vi:{meaning:'Nghĩa '+n}}]})).toString('base64')});
 return {call,tick,files,result,reads,timers,get inbox(){return inbox},get notes(){return notes},get writes(){return writes},get cloud(){return cloud},get articles(){return articles},setSafe:v=>safe=v};
}
test('only translation scope checks sent requests, coalesces, imports exact ID, leaves drafts untouched',async()=>{
 const f=fixture();
 f.call("queueRealtimeHint('invalidate',['metadata'])");await f.tick(800);
 assert.equal(f.cloud,1);assert.equal(f.reads.length,0);
 f.call("queueRealtimeHint('invalidate',['articles'])");assert.equal(f.articles,1);
 f.files.set(1,f.result(1));f.files.set(2,f.result(2,'unmatched'));
 f.call("queueRealtimeHint('invalidate',['translations']);queueRealtimeHint('invalidate',['translations'])");
 await f.tick(800);assert.deepEqual(f.reads,[1,2]);assert.equal(f.writes,1);
 assert.equal(f.notes.demo['1:word1'].en.meaning,'Meaning 1');
 assert.deepEqual(f.inbox.map(x=>x.id),['request-2','request-3']);
 assert.equal(f.cloud,1);assert.equal(f.articles,1);
 await f.tick(45000);assert.deepEqual(f.reads,[1,2]); // connected safety interval, not old short polling
});
test('unsafe selection defers network and in-flight notification survives current scan',async()=>{
 const f=fixture();f.setSafe(false);f.call("requestTutorRefresh()");await f.tick(800);assert.deepEqual(f.reads,[]);
 let release;f.files.set(1,()=>new Promise(resolve=>{release=resolve}));f.setSafe(true);await f.tick(5000);
 assert.deepEqual(f.reads,[1]);f.call("requestTutorRefresh()");release(null);await f.tick(0);
 assert.deepEqual(f.reads,[1,2]);f.files.set(1,f.result(1));await f.tick(1000);
 assert.deepEqual(f.reads,[1,2,1,2]);assert.equal(f.writes,1);
});
test('authorization failure pauses automatic retries, manual check recovers',async()=>{
 const f=fixture();f.files.set(1,Object.assign(Error('denied'),{status:401}));f.call("requestTutorRefresh()");await f.tick(800);
 f.call("requestTutorRefresh()");await f.tick(300000);assert.deepEqual(f.reads,[1]);
 f.files.set(1,f.result(1));await f.call("checkTutor(true)");assert.equal(f.writes,1);assert.equal(f.inbox.length,2);
});
