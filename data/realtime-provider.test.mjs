import test from "node:test";
import assert from "node:assert/strict";
import {RealtimeProvider, SyncHint, reconnectDelay, pollInterval, readReaderSecret, saveReaderSecret, loadReaderCredential, storeReaderCredential, forgetReaderCredential, READER_LOCAL_KEY, READER_SECRET_KEY, EVENT_ORIGIN, EVENT_PROTOCOL} from "./realtime-provider.mjs";
const secret="local_reader_secret_abcdefghijklmnopqrstuvwxyz";
const ticket="v1.1800000000."+"a".repeat(32)+"."+"b".repeat(64);
function fake(status=200){
 let id=0;const timers=new Map(),states=[],hints=[],sockets=[],requests=[];
 const p=new RealtimeProvider({
  fetcher:async(url,options)=>{requests.push({url,options});return {status,ok:status===200,json:async()=>({ticket})}},
  socket:(url,protocols)=>{const s={url,protocols,protocol:EVENT_PROTOCOL,sent:[],send(m){this.sent.push(m)},close(){this.closed=true}};sockets.push(s);return s},
  setTimer:(fn,ms)=>{timers.set(++id,{fn,ms});return id},clearTimer:id=>timers.delete(id),random:()=>0,
  onStatus:s=>states.push(s),onHint:(s,scopes)=>hints.push([s,scopes])
 });
 const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
 const fire=ms=>{const row=[...timers].find(([,v])=>v.ms===ms);assert.ok(row,"missing timer "+ms);timers.delete(row[0]);row[1].fn()};
 const start=async()=>{p.configure({secret,active:true});await tick();return sockets.at(-1)};
 const message=(ws,type)=>ws.onmessage({data:JSON.stringify({type,v:1})});
 return {p,timers,states,hints,sockets,requests,tick,fire,start,message};
}
test("fallback and bounded backoff",()=>{assert.equal(pollInterval(false),90000);assert.equal(pollInterval(true),300000);assert.equal(reconnectDelay(1,()=>0),2000);assert.equal(reconnectDelay(20),300000)});
test("session credential only stored in session adapter",()=>{const m=new Map(),s={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};assert.equal(readReaderSecret(s),"");assert.ok(saveReaderSecret(s,secret));assert.equal(readReaderSecret(s),secret);saveReaderSecret(s,"");assert.equal(m.size,0)});
test("opt-in; no credentials or socket when inactive",async()=>{const f=fake();f.p.configure({secret,active:false});await f.tick();assert.equal(f.requests.length,0);assert.equal(f.p.state,"off")});
test("fixed endpoint, credential only in bearer, ticket only in subprotocol",async()=>{const f=fake(),ws=await f.start();assert.equal(f.requests[0].url,EVENT_ORIGIN+"/session");assert.equal(f.requests[0].options.headers.Authorization,"Bearer "+secret);assert.equal(f.requests[0].options.redirect,"error");assert.equal(ws.url,"wss://reading-space-api.congnc2406.workers.dev/ws");assert.deepEqual(ws.protocols,[EVENT_PROTOCOL,"ticket."+ticket]);assert.ok(!f.p.ready)});
test("ready requires handshake; catch up once; only generic valid hints",async()=>{const f=fake(),ws=await f.start();f.message(ws,"invalidate");assert.equal(f.hints.length,0);f.message(ws,"ready");f.message(ws,"ready");f.message(ws,"invalidate");ws.onmessage({data:'{"type":"invalidate","v":2}'});assert.deepEqual(f.hints,[["catchup",undefined],["invalidate",["metadata","translations","articles","learning"]]]);assert.ok(f.p.ready)});
test("heartbeat detects silent socket and reconnects",async()=>{const f=fake(),ws=await f.start();f.message(ws,"ready");f.fire(45000);assert.deepEqual(ws.sent,["ping"]);ws.onmessage({data:"pong"});f.fire(45000);f.fire(15000);assert.equal(f.p.state,"fallback");assert.ok(ws.closed);f.fire(2000);await f.tick();assert.equal(f.sockets.length,2);f.message(f.sockets[1],"ready");assert.deepEqual(f.hints,[["catchup",undefined],["catchup",undefined]])});
test("auth failures stop automatic attempts until explicit retry",async()=>{const f=fake(401);await f.start();assert.equal(f.p.state,"auth");assert.equal(f.timers.size,0);f.p.configure({secret,active:true});assert.equal(f.requests.length,1);f.p.configure({secret,active:true,retry:true});await f.tick();assert.equal(f.requests.length,2)});
test("503 uses polling while reconnect backs off",async()=>{const f=fake(503);await f.start();assert.equal(f.p.state,"fallback");f.fire(2000);await f.tick();assert.equal(f.requests.length,2);assert.ok([...f.timers.values()].some(v=>v.ms===4000))});
test("disable cancels fetch/socket/timers and stale callbacks",async()=>{const f=fake(),ws=await f.start();const late=ws.onmessage;f.p.configure({secret,active:false});late({data:'{"type":"ready","v":1}'});assert.equal(f.p.state,"off");assert.ok(ws.closed);assert.equal(f.timers.size,0);assert.equal(f.hints.length,0)});
test("no duplicate connection on repeated lifecycle checks",async()=>{const f=fake();await f.start();f.p.configure({secret,active:true});await f.tick();assert.equal(f.requests.length,1)});
test("notification arriving during an existing sync remains pending",()=>{const h=new SyncHint();h.mark();h.mark();assert.ok(h.consume());h.mark();assert.ok(h.pending);assert.ok(h.consume());assert.equal(h.consume(),false);h.mark();h.clear();assert.equal(h.pending,false)});

const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test("remembered secret survives a new tab session",()=>{
 const local=storage(),session=storage();
 assert.deepEqual(storeReaderCredential(local,session,secret,true),{ok:true,mode:"local"});
 assert.equal(session.getItem(READER_SECRET_KEY),null);
 assert.deepEqual(loadReaderCredential(local,storage()),{secret,mode:"local"});
});
test("switching storage modes preserves credential but removes previous copy",()=>{
 const local=storage(),session=storage();
 storeReaderCredential(local,session,secret,true);
 assert.deepEqual(storeReaderCredential(local,session,secret,false),{ok:true,mode:"session"});
 assert.equal(local.getItem(READER_LOCAL_KEY),null);
 assert.equal(loadReaderCredential(local,storage()).secret,"");
 assert.equal(loadReaderCredential(local,session).secret,secret);
 storeReaderCredential(local,session,secret,true);
 assert.equal(session.getItem(READER_SECRET_KEY),null);
});
test("rotation replaces prior saved secret and forget removes both keys",()=>{
 const local=storage(),session=storage(),replacement=secret+"new";
 storeReaderCredential(local,session,secret,true);
 storeReaderCredential(local,session,replacement,true);
 assert.equal(loadReaderCredential(local,storage()).secret,replacement);
 session.setItem(READER_SECRET_KEY,secret);
 assert.ok(forgetReaderCredential(local,session));
 assert.equal(loadReaderCredential(local,session).secret,"");
});
test("existing session-only credential takes precedence and is not silently persisted",()=>{
 const local=storage(),session=storage();
 local.setItem(READER_LOCAL_KEY,secret+"old");
 session.setItem(READER_SECRET_KEY,secret);
 assert.deepEqual(loadReaderCredential(local,session),{secret,mode:"session"});
});
test("local write failure falls back to session, failed deletion is reported",()=>{
 const local=storage(),session=storage();
 local.setItem=()=>{throw Error("quota")};
 assert.deepEqual(storeReaderCredential(local,session,secret,true),{ok:false,mode:"session"});
 local.removeItem=()=>{throw Error("denied")};
 assert.equal(forgetReaderCredential(local,session),false);
 assert.equal(session.getItem(READER_SECRET_KEY),null);
 assert.deepEqual(storeReaderCredential(local,session,secret,true),{ok:false,mode:"memory"});
});
test("authorization failure stays blocked across hide/show until retry or replacement",async()=>{
 const f=fake(401);await f.start();
 f.p.configure({secret,active:false});f.p.configure({secret,active:true});await f.tick();
 assert.equal(f.p.state,"auth");assert.equal(f.requests.length,1);
 f.p.configure({secret:secret+"new",active:true});await f.tick();assert.equal(f.requests.length,2);
});

test("scope routes only allowlisted categories and generic fallback stays compatible",async()=>{
 const f=fake(),ws=await f.start();f.message(ws,"ready");
 for(const scopes of [["translations"],["learning"],["articles","metadata","articles"],["private/path"],[]]){
  ws.onmessage({data:JSON.stringify({type:"invalidate",v:1,scopes})});
 }
 assert.deepEqual(f.hints,[
  ["catchup",undefined],["invalidate",["translations"]],["invalidate",["learning"]],["invalidate",["metadata","articles"]],
  ["invalidate",["metadata","translations","articles","learning"]],["invalidate",["metadata","translations","articles","learning"]]
 ]);
});

test("default timer adapters invoke host functions with the host receiver",async()=>{
 const set=globalThis.setTimeout,clear=globalThis.clearTimeout,ids=new Map();let next=0;
 try{
  // Browser timer functions are receiver-sensitive; Node's are not.
  globalThis.setTimeout=function(fn,ms){assert.equal(this,globalThis);ids.set(++next,{fn,ms});return next};
  globalThis.clearTimeout=function(id){assert.equal(this,globalThis);ids.delete(id)};
  const p=new RealtimeProvider({fetcher:async()=>({status:503,ok:false})});
  p.configure({secret,active:true});
  for(let i=0;i<8;i++)await Promise.resolve();
  assert.equal(p.state,"fallback");
  assert.equal(ids.size,1);
  p.configure({secret,active:false});
  assert.equal(ids.size,0);
 }finally{globalThis.setTimeout=set;globalThis.clearTimeout=clear}
});
