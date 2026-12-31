// Multi-device acceptance using two isolated Chromium processes, real IndexedDB
// and real WebSockets to a LOCAL synthetic event server. No live credentials,
// requests, repository writes, or assistant calls. The production Worker itself
// is exercised by backend/test/runtime.integration.mjs.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { issueTicket, verifyTicket, equalSecret, PROTOCOL } from '../backend/src/realtime-auth.mjs';
import { emptyCloud, validateCloud, idKey } from './core.mjs';
import { validateSyncSnapshot } from './cloud-sync.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright-core');
const {WebSocketServer,WebSocket}=require('ws');
const secret='synthetic_reader_secret_only_for_tests_123456';
const wrong='synthetic_wrong_secret_only_for_tests_123456';
const token='synthetic-not-a-real-github-token';
const cloudPath='/contents/01-Projects/My-Reading-Space/cloud-state-v1.json';
const articleRoot='03-Resources/English/articles';
const articleId='fixture-realtime';
const articlePath=articleRoot+'/other/'+articleId+'/article.json';
const article={schema_version:1,id:articleId,category:'other',kind:'original',
 title:{en:'Realtime fixture'},source:{language:'en',name:'Synthetic fixture'},
 created_at:'2026-12-23',
 blocks:[
  {type:'paragraph',id:'first',en:'Alpha is the first synthetic note.'},
  {type:'paragraph',id:'second',en:'Bravo is the second synthetic note.'},
  {type:'paragraph',id:'third',en:'Charlie is the third synthetic note.'},
  ...Array.from({length:20},(_,i)=>({type:'paragraph',id:'filler-'+i,en:'Reading sample '+i+'. A short synthetic paragraph to exercise scrolling and a stable reading position.'}))
 ]};
let remote=emptyCloud(),version=1,uploads=0,sessionCalls=0,upgrades=0;
const issues=[],resultFiles=new Map(),reads=[],unexpected=[],errors=[];
const samples=[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,label,timeout=40000){
 const start=Date.now();let last;
 while(Date.now()-start<timeout){try{last=await fn();if(last)return last}catch(e){last=e.message}await sleep(100)}
 throw Error(label+' (last result: '+String(last)+')');
}
const jsonFile=(value,sha)=>({encoding:'base64',sha,content:Buffer.from(JSON.stringify(value)).toString('base64')});
const wss=new WebSocketServer({noServer:true,handleProtocols:protocols=>protocols.has(PROTOCOL)?PROTOCOL:false});
const sockets=new Set();
function publish(scopes){
 const message=JSON.stringify({v:1,type:'invalidate',scopes});
 for(const ws of sockets)if(ws.readyState===WebSocket.OPEN)ws.send(message);
}
wss.on('connection',ws=>{
 sockets.add(ws);
 ws.on('close',()=>sockets.delete(ws));
 ws.on('error',()=>{});
 ws.on('message',message=>{if(message.toString()==='ping')ws.send('pong');else ws.close(1008)});
 ws.send(JSON.stringify({v:1,type:'ready'}));
});
let origin;
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,origin).pathname;
  if(path==='/session'&&req.method==='POST'){
   sessionCalls++;console.log('local session auth attempt',sessionCalls);
   res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
   const supplied=(req.headers.authorization||'').replace(/^Bearer /,'');
   if(req.headers.origin&&req.headers.origin!==origin||!await equalSecret(secret,supplied)){
    res.writeHead(401).end('{}');return;
   }
   res.end(JSON.stringify({ticket:await issueTicket(secret),expiresIn:60}));return;
  }
  if(!/^\/(pdf\.html|reader\.css|reader-app\.mjs|(?:data|ui)\/[\w.-]+\.mjs)$/.test(path)){res.writeHead(404).end();return}
  let data=await readFile('.'+path);
  if(path==='/data/realtime-provider.mjs'){
   // Only the served test copy changes endpoint; same actual browser provider,
   // real handshake/subprotocol, HMAC tickets and actual reconnect callbacks.
   const source=data.toString();
   assert.ok(source.includes('https://reading-space-api.congnc2406.workers.dev'));
   data=source.replace('https://reading-space-api.congnc2406.workers.dev',origin)
    .replace('EVENT_ORIGIN.replace("https:","wss:")','EVENT_ORIGIN.replace("http:","ws:")');
  }
  res.setHeader('Content-Type',path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript');
  res.setHeader('Cache-Control','no-store');res.end(data);
 }catch(e){errors.push(e.message);res.writeHead(500).end()}
});
server.on('upgrade',async(req,socket,head)=>{
 try{
  const protocols=(req.headers['sec-websocket-protocol']||'').split(',').map(x=>x.trim());
  if(req.url!=='/ws'||req.headers.origin!==origin||protocols.length!==2||protocols[0]!==PROTOCOL||
     !protocols[1].startsWith('ticket.')||!await verifyTicket(secret,protocols[1].slice(7))){
   console.log('local socket handshake rejected',req.url,req.headers.origin===origin,protocols.length);socket.destroy();return;
  }
  upgrades++;console.log('local socket handshake accepted',upgrades);wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
 }catch{socket.destroy()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
origin='http://127.0.0.1:'+server.address().port;
const browsers=[],devices=[];
async function device(name,mobile){
 const browser=await chromium.launch({channel:'chrome',headless:true});browsers.push(browser);
 const context=await browser.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1280,height:900}});
 // Every non-local request is intercepted; even accidental provider/site calls
 // are blocked and fail the test, never sent to a real external service.
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin)return route.continue();
  if(url.hostname==='cdnjs.cloudflare.com'){
   const file=url.pathname.split('/').pop();
   if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(file)){unexpected.push('unexpected CDN asset');return route.abort()}
   return route.fulfill({body:await readFile(require.resolve('pdfjs-dist/build/'+file)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if(url.origin!=='https://api.github.com'){unexpected.push('unexpected external origin');return route.abort()}
  const prefix='/repos/congnin/second-brain';
  assert.ok(url.pathname.startsWith(prefix));
  const path=url.pathname.slice(prefix.length),method=req.method();
  const reply=(json,status=200,extra={})=>route.fulfill({status,...(status===304?{}:{json}),headers:{'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'ETag',...extra}});
  if(method==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, PUT, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, Accept, X-GitHub-Api-Version, If-None-Match'}});
  if(req.headers().authorization!==('Bearer '+token)){unexpected.push('non-synthetic GitHub credential');return reply({},401)}
  if(!path&&method==='GET')return reply({full_name:'congnin/second-brain',private:true});
  if(path==='/contents'&&method==='GET')return reply([]);
  if(path==='/issues'&&method==='GET')return reply(issues);
  if(path==='/issues'&&method==='POST'){
   const body=req.postDataJSON();assert.match(body.title,/^\[Reading Tutor\]/);
   const issue={...body,number:901+issues.length,state:'open',labels:[]};issues.push(issue);
   return reply(issue,201);
  }
  if(path===cloudPath){
   if(method==='GET'){
    reads.push({name,type:'metadata',at:Date.now()});
    const etag='"cloud-'+version+'"';
    if(req.headers()['if-none-match']===etag)return reply(null,304,{ETag:etag});
    return reply(jsonFile(remote,'cloud-'+version),200,{ETag:etag});
   }
   if(method==='PUT'){
    const body=req.postDataJSON();
    if(body.sha!=='cloud-'+version)return reply({},409);
    const next=validateSyncSnapshot(JSON.parse(Buffer.from(body.content,'base64').toString('utf8')));
    assert.ok(!JSON.stringify(next).includes(token)&&!JSON.stringify(next).includes(secret));
    remote=next;version++;uploads++;
    await reply({content:{sha:'cloud-'+version},commit:{sha:'mock-commit-'+version}});
    publish(['metadata']);return;
   }
  }
  if(path==='/contents/'+articleRoot+'/index.json'&&method==='GET'){
   reads.push({name,type:'articles',at:Date.now()});
   return reply(jsonFile({schema_version:1,articles:[{id:articleId,category:article.category,kind:article.kind,title:article.title,created_at:article.created_at,path:articlePath}]},'index-sha'));
  }
  if(path==='/git/trees/main'&&method==='GET')return reply({truncated:false,tree:[{type:'blob',path:articleRoot+'/index.json',sha:'index-sha'},{type:'blob',path:articlePath,sha:'article-sha'}]});
  if(path==='/contents/'+articlePath&&method==='GET')return reply(jsonFile(article,'article-sha'));
  const m=/^\/contents\/03-Resources\/English\/reading-tutor\/issue-(\d+)\.json$/.exec(path);
  if(m&&method==='GET'){
   const number=Number(m[1]);reads.push({name,type:'translations',number,at:Date.now()});
   const value=resultFiles.get(number);return value?reply(jsonFile(value,'result-'+number)):reply({},404);
  }
  unexpected.push('unexpected mock repo operation '+method+' '+path);return reply({},404);
 });
 await context.addInitScript(({token,secret})=>{
  if(!localStorage.getItem('fixture-initialized')){
   localStorage.setItem('fixture-initialized','1');
   localStorage.setItem('reading-github-token-local-v1',token);
   localStorage.setItem('reader-event-secret-local-v1',secret);
   localStorage.setItem('reader-cloud-auto-v1','1');
   localStorage.setItem('pdf-toolbar-display-v1','sticky');
  }
 },{token,secret});
 const page=await context.newPage();page.setDefaultTimeout(15000);
 page.on('pageerror',e=>{errors.push(name+': '+e.message);console.log('page error',name,e.stack||e.message)});
 page.on('requestfailed',r=>{const url=new URL(r.url());if(url.origin===origin)console.log(name,'local request failed',url.pathname,r.failure()?.errorText)});
 await page.goto(origin+'/pdf.html');
 await page.waitForSelector('#libraryScreen:not([hidden])');
 const d={name,context,page};devices.push(d);return d;
}
const status=d=>d.page.locator('#realtimeStatus').textContent();
async function connected(d){await until(async()=>/Realtime connected/.test(await status(d)),d.name+' realtime connected')}
async function openReading(d){
 const p=d.page;
 await p.click('#libraryArticles');
 await p.waitForSelector('#articleCatalog:not([hidden])');
 if(!await p.locator('#articleList .articleCard').count()){
  await p.click('#articleSync');
  await p.waitForSelector('#articleList .articleCard');
 }
 await p.click('#articleList .articleCard');
 await p.waitForSelector('#articleReader:not([hidden])');
 await p.waitForSelector('[data-note-block="first"]');
 await p.waitForFunction(()=>!document.querySelector('#articleSync').disabled);
}
const mark=(d,word)=>d.page.locator('.articleNoteMark').filter({hasText:new RegExp('^'+word+'$')});
async function pending(d,word){await until(async()=>await mark(d,word).count()===1&&/\bpending\b/.test(await mark(d,word).getAttribute('class')),d.name+' pending '+word)}
async function saved(d,word){await until(async()=>await mark(d,word).count()===1&&!/\bpending\b/.test(await mark(d,word).getAttribute('class')),d.name+' saved '+word)}
async function queue(d,block,word){
 const p=d.page,el=p.locator('[data-note-block="'+block+'"][data-note-lang="en"]');
 await p.waitForFunction(()=>!document.querySelector('#articleSync').disabled);
 await el.scrollIntoViewIfNeeded();
 await el.evaluate((e,word)=>{
  const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;
  while(n=walker.nextNode()){const start=n.data.indexOf(word);if(start!==-1){const range=document.createRange();range.setStart(n,start);range.setEnd(n,start+word.length);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);return}}
  throw Error('fixture word not found');
 },word);
 await p.waitForSelector('#quickAdd',{state:'visible'});
 await p.click('#quickAdd');await pending(d,word);
}
async function library(d){
 const p=d.page;
 for(let i=0;i<2;i++){if(await p.isVisible('#articleBack')&&await p.isVisible('#articleScreen'))await p.click('#articleBack');else break}
 await p.waitForSelector('#libraryScreen:not([hidden])');
}
async function center(d){
 await library(d);if(!await d.page.locator('#libraryTools').evaluate(e=>e.open))await d.page.click('#libraryTools summary');await d.page.click('#librarySyncCenter');
 await d.page.waitForSelector('#syncCenter[open]');
 await d.page.locator('#realtimeSettings summary').click();
}
async function closeCenter(d){await d.page.click('#syncCenterClose');await d.page.waitForSelector('#syncCenter',{state:'hidden'})}
// Read authoritative on-disk state without altering app data or browser storage.
async function disk(d){
 return d.page.evaluate(async()=>{
  return new Promise((resolve,reject)=>{
   const request=indexedDB.open('reading-space-active-metadata-v1',1);
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const db=request.result;
    try{
     const tx=db.transaction('metadata','readonly'),r=tx.objectStore('metadata').get('legacyRaw');
     r.onsuccess=()=>{const raw=r.result?.value;if(!raw){db.close();reject(Error('missing active database'));return}
      resolve({notes:JSON.parse(raw['pdf-notes-v1']||'{}'),inbox:JSON.parse(raw['reading-ai-inbox-v1']||'[]'),cloud:JSON.parse(raw['reader-cloud-replica-v1']||'{}'),positions:JSON.parse(raw['reader-article-positions-v1']||'{}')});db.close()};
     r.onerror=()=>{db.close();reject(r.error)};
    }catch(e){db.close();reject(e)}
   }
  })
 })
}
const noteKey=word=>JSON.stringify([word==='Alpha'?'first':word==='Bravo'?'second':'third','en',0,word.length,word]);
const book='article:'+articleId;
const cloudNote=word=>remote.records[idKey('note',book,noteKey(word))]?.value;
async function personal(d,value){
 await mark(d,'Alpha').click();
 await d.page.waitForSelector('#panel',{state:'visible'});
 if(!await d.page.isVisible('#editNote'))await d.page.click('#noteOptions');
 await d.page.click('#editNote');
 await d.page.fill('#meaning',value);await d.page.click('#save');
 await d.page.waitForSelector('#panel',{state:'hidden'});
 await until(async()=>(await disk(d)).notes[book]?.[noteKey('Alpha')]?.personalNote===value,d.name+' private local edit');
}
try{
 const a=await device('desktop',false),b=await device('mobile',true);
 await Promise.all([connected(a),connected(b)]);
 await until(()=>sockets.size===2,'two foreground sockets');
 await Promise.all([openReading(a),openReading(b)]);
 for(const d of [a,b])await until(async()=>/Cloud: Synced/.test(await d.page.locator('#cloudStatus').textContent()),d.name+' initial cloud sync');
 console.log('TC01 PASS: independent desktop/mobile profiles, real local WebSocket handshakes and cached article');

 // Add actual text selection on desktop, explicitly send one synthetic request.
 await queue(a,'first','Alpha');
 await a.page.waitForSelector('#articleAI[data-state="send"]:not([disabled])');await a.page.click('#articleAI');
 await until(()=>issues.length===1,'one explicit request');
 const request=JSON.parse(issues[0].body.slice(issues[0].body.indexOf('\n\n[')+2))[0];
 await until(()=>remote.records[idKey('inbox',request.id)]?.value?.issueNumber===901,'sent metadata uploaded');
 await pending(b,'Alpha');
 await until(async()=>(await disk(b)).inbox.some(x=>x.id===request.id&&x.issueNumber===901),'mobile received exact request ID');
 console.log('TC02 PASS: desktop selection, explicit send, cloud upload and mobile occurrence/ID received');

 // Keep a note dialog open on the desktop while a result arrives.
 await mark(a,'Alpha').click();await a.page.waitForSelector('#panel',{state:'visible'});
 const start=Date.now();
 resultFiles.set(901,{results:[{id:request.id,en:{meaning:'Synthetic meaning'},vi:{meaning:'Nghĩa giả lập'}}]});
 publish(['translations']);publish(['translations']);
 await saved(b,'Alpha');samples.push(Date.now()-start);
 assert.ok(await a.page.isVisible('#panel'));
 assert.ok(/\bpending\b/.test(await mark(a,'Alpha').getAttribute('class')));
 await a.page.click('#close');await saved(a,'Alpha');samples.push(Date.now()-start);
 assert.equal(issues.length,1);
 for(const d of [a,b]){const raw=await disk(d);assert.equal(raw.notes[book][noteKey('Alpha')].en.meaning,'Synthetic meaning');assert.ok(!raw.inbox.some(x=>x.id===request.id))}
 await until(()=>cloudNote('Alpha')?.en?.meaning==='Synthetic meaning','translated note uploaded');
 console.log('TC03 PASS: scoped result, duplicate notification, dialog deferral, unchanged request ID and no extra sends');

 // Two independent edits while one device has no network. No real issue sends.
 await b.context.setOffline(true);
 await until(async()=>/waiting for auto sync|Realtime off/.test(await status(b)), 'mobile transport disabled offline');
 await queue(b,'second','Bravo');
 assert.ok(!cloudNote('Bravo'));
 await queue(a,'third','Charlie');
 await until(()=>!!cloudNote('Charlie'),'desktop offline-peer edit uploaded');
 assert.equal(await mark(b,'Charlie').count(),0);
 await b.context.setOffline(false);await connected(b);
 await until(()=>!!cloudNote('Bravo'),'mobile offline note uploaded after reconnect');
 await pending(a,'Bravo');await pending(b,'Charlie');
 for(const d of [a,b])assert.equal(Object.keys((await disk(d)).notes[book]).length,3);
 assert.equal(issues.length,1);
 console.log('TC04 PASS: offline independent edits, reconnect catch-up and convergence without lost annotations');

 // Concurrent same-note edits from separate local databases. Both alternatives
 // must survive in the conflict backup even though only one is displayed.
 await until(async()=>{const ka=idKey('note',book,noteKey('Alpha')),r=remote.records[ka]?.rev;return !!r&&(await disk(a)).cloud.records[ka]?.rev===r&&(await disk(b)).cloud.records[ka]?.rev===r},'both devices share a common note revision');
 await Promise.all([a.context.setOffline(true),b.context.setOffline(true)]);
 await Promise.all([personal(a,'desktop alternative'),personal(b,'mobile alternative')]);
 await a.context.setOffline(false);await connected(a);
 await until(()=>cloudNote('Alpha')?.personalNote==='desktop alternative','desktop alternative uploaded');
 await b.context.setOffline(false);await connected(b);
 await until(()=>Object.values(remote.conflicts).some(c=>{
  const choices=[c.kept?.value?.personalNote,c.other?.value?.personalNote];
  return choices.includes('desktop alternative')&&choices.includes('mobile alternative');
 }),'both concurrent alternatives preserved');
 for(const d of [a,b])await until(async()=>Object.values((await disk(d)).cloud.conflicts).some(c=>[c.kept?.value?.personalNote,c.other?.value?.personalNote].includes('desktop alternative')&&[c.kept?.value?.personalNote,c.other?.value?.personalNote].includes('mobile alternative')),d.name+' conflict backup received');
 console.log('TC05 PASS: actual IndexedDB concurrent note edits retain both conflict alternatives');

 // Reload same profile, remembered credential, current article and local note.
 await b.page.reload();await connected(b);
 await b.page.waitForSelector('#articleReader:not([hidden])');
 await saved(b,'Alpha');await pending(b,'Bravo');await pending(b,'Charlie');
 assert.equal((await disk(b)).notes[book][noteKey('Alpha')].en.meaning,'Synthetic meaning');
 console.log('TC06 PASS: reload restores last reading, saved annotations and remembered realtime credential');

 // Wrong synthetic event credential stops retries, manual sync is still usable.
 await center(b);await b.page.click('#realtimeDisable');
 await until(async()=>/Realtime off/.test(await status(b)), 'realtime off');
 assert.equal(await b.page.evaluate(()=>localStorage.getItem('reader-event-secret-local-v1')),null);
 await b.page.fill('#realtimeSecret',wrong);await b.page.click('#realtimeEnable');
 await until(async()=>/Authorization failed/.test(await status(b)), 'auth pause');
 const authCalls=sessionCalls;await sleep(2500);assert.equal(sessionCalls,authCalls);
 await b.page.click('#syncCenterNow');
 await until(async()=>/Cloud: Synced/.test(await b.page.locator('#syncCenterStatus').textContent()),'manual sync with realtime unavailable');
 await b.page.fill('#realtimeSecret',secret);await b.page.click('#realtimeEnable');await connected(b);
 await closeCenter(b);assert.equal(issues.length,1);
 console.log('TC07 PASS: disable, forget, bad credential pause, manual fallback and recovery');

 validateCloud(remote);
 assert.ok(uploads>0);assert.equal(unexpected.length,0,unexpected.join('\n'));assert.equal(errors.length,0,errors.join('\n'));
 console.log('Simulated result notification latency (ms, no live network): '+JSON.stringify(samples));
 console.log('Phase 6.7 two-profile browser acceptance: 7/7 passed; no live service, physical device or production credential accessed.');
}catch(error){
 console.log('Diagnostic:',{sessionCalls,upgrades,sockets:sockets.size,uploads,reads:reads.length,errors,unexpected});
 for(const d of devices)console.log(d.name,await d.page.evaluate(()=>({status:document.querySelector('#realtimeStatus')?.textContent,cloud:document.querySelector('#cloudStatus')?.textContent,hidden:document.hidden,online:navigator.onLine,auto:localStorage.getItem('reader-cloud-auto-v1'),credential:!!localStorage.getItem('reader-event-secret-local-v1'),token:!!localStorage.getItem('reading-github-token-local-v1'),mode:localStorage.getItem('reader-metadata-mode-v1')})).catch(()=>null));
 throw error;
}finally{
 for(const browser of browsers)await browser.close().catch(()=>{});
 for(const ws of sockets)ws.terminate();
 await new Promise(resolve=>wss.close(()=>resolve()));
 await new Promise(resolve=>server.close(()=>resolve()));
}
