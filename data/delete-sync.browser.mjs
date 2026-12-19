// Run from the repository root with playwright-core and pdfjs-dist available in a temporary directory.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {chromium}=require('playwright-core')
function fixture(){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 3 /Kids [3 0 R 4 0 R 5 0 R] >>']
 for(let i=0;i<3;i++)objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 1100] /Resources << /Font << /F1 6 0 R >> >> /Contents '+(7+i)+' 0 R >>')
 objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
 for(let i=0;i<3;i++){
  const stream=i===2?' ':Array.from({length:36},(_,j)=>'BT /F1 16 Tf 110 '+(1040-j*26)+' Td (Reading sample '+i+' line '+j+' with words and phrases.) Tj ET').join('\n')
  objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream')
 }
 let pdf='%PDF-1.4\n',xref='0000000000 65535 f \n'
 objects.forEach((obj,i)=>{xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'})
 return Buffer.from(pdf+'xref\n0 '+(objects.length+1)+'\n'+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF')
}
const server=createServer(async(req,res)=>{
 const path=req.url.split('?')[0]
 if(!/^\/(pdf\.html|data\/[\w.-]+\.mjs)$/.test(path)){res.writeHead(404).end();return}
 try{res.setHeader('Content-Type',path.endsWith('.html')?'text/html; charset=utf-8':'text/javascript');res.end(await readFile('.'+path))}catch{res.writeHead(404).end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const browser=await chromium.launch({channel:'chrome',headless:true})

const url='http://127.0.0.1:'+server.address().port+'/pdf.html'
let remote=null,writes=0,reads=0
async function device(mobile,empty=false){
 const page=await browser.newPage({viewport:mobile?{width:390,height:780}:{width:1180,height:820},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'})
 page.setDefaultTimeout(12000)
 page.on('pageerror',e=>console.error('APP ERROR',e.message))
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),path=u.pathname
  if(u.origin===new URL(url).origin)return route.continue()
  if(u.hostname==='cdnjs.cloudflare.com'){
   const file=path.split('/').pop()
   if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(file))return route.abort()
   return route.fulfill({body:await readFile(require.resolve('pdfjs-dist/build/'+file)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})
  }
  if(u.hostname!=='api.github.com'||!path.startsWith('/repos/congnin/second-brain'))return route.abort()
  const send=(json,status=200)=>route.fulfill({status,json,headers:{'access-control-allow-origin':'*'}})
  if(path.endsWith('/second-brain'))return send({full_name:'congnin/second-brain',private:true})
  if(path.endsWith('/issues')||path.endsWith('/contents'))return send([])
  if(!path.endsWith('/cloud-state-v1.json'))return send({},404)
  if(req.method()==='GET'){reads++;return remote?send(remote):send({},404)}
  if(req.method()!=='PUT')return route.abort()
  const body=req.postDataJSON()
  if(body.sha!==remote?.sha)return send({},409)
  remote={sha:String(++writes),content:body.content,encoding:'base64'}
  return send({content:{sha:remote.sha}})
 })
 await page.addInitScript(empty=>{
  localStorage.setItem('pdf-reader-mode-v1','page')
  localStorage.setItem('pdf-toolbar-display-v1','sticky')
  if(!empty)sessionStorage.setItem('reading-github-token-session-v1','fixture-only')
 },empty)
 await page.goto(url)
 await page.waitForSelector('#libraryScreen:not([hidden])')
 if(!empty)await openPdf(page)
 return page
}
async function openPdf(p){
 await p.setInputFiles('#file',{name:'fixture.pdf',mimeType:'application/pdf',buffer:fixture()})
 await ready(p)
}
async function ready(p){
 await p.waitForSelector('#page .textLayer span')
 await p.waitForFunction(()=>document.getElementById('status').textContent.includes('Saved'))
 await p.waitForTimeout(250)
}
async function add(p,word){
 await p.evaluate(word=>{
  const span=[...document.querySelectorAll('#page .textLayer span')].find(el=>el.textContent.includes(word))
  const start=span.textContent.indexOf(word),range=document.createRange()
  range.setStart(span.firstChild,start);range.setEnd(span.firstChild,start+word.length)
  const selection=getSelection();selection.removeAllRanges();selection.addRange(range)
 },word)
 await p.click('#quickAdd')
 await p.waitForSelector('#selectionMenu',{state:'hidden'})
 await p.waitForSelector('#page .highlight[title$="'+word+'"]',{state:'attached'})
}
async function sync(p,allowConflict=false){
 await p.click('#compactMenu summary')
 await p.click('[data-proxy="openSyncCenter"]')
 const count=reads
 await p.click('#syncCenterNow')
 try{
  await p.waitForFunction(allow=>(document.querySelector('#cloudBtn').dataset.state==='ok'||(allow&&document.querySelector('#syncCenterConflicts button')&&document.querySelector('#syncCenterStatus').textContent.includes('more local changes pending')))&&!document.querySelector('#syncCenterNow').disabled,allowConflict)
  assert.ok(reads>count)
 }catch(e){console.log('SYNC',await p.innerText('#syncCenterStatus'));throw e}
 await p.click('#syncCenterClose')
}
const state=()=>JSON.parse(Buffer.from(remote.content,'base64').toString())
function live(kind){
 return Object.entries(state().records).filter(([k,r])=>JSON.parse(k)[0]===kind&&r.value).map(([,r])=>r.value.phrase).sort()
}
async function verify(p,words){
 const expected=words.slice().sort()
 const actual=await p.locator('#page .highlight').evaluateAll(els=>els.map(x=>x.title.split(': ').at(-1)).sort())
 assert.deepEqual(actual,expected)
 await p.click('#compactMenu summary');await p.click('#compactInbox')
 await p.waitForSelector('#aiScreen:not([hidden])')
 assert.deepEqual((await p.locator('#aiList .aiRow strong').allTextContents()).sort(),expected)
 await p.click('#closeInbox')
}
try{
 const a=await device(true),b=await device(false)
 await add(a,'Reading');await add(a,'sample')
 await sync(a);await sync(b)
 for(const p of [a,b])await verify(p,['Reading','sample'])
 const keep=Object.values(state().records).filter(r=>r.value?.phrase==='sample')
 await a.click('#page .highlight[title$="Reading"]');await a.click('#delete')
 await a.waitForSelector('#toast button');await a.waitForSelector('#toast button',{state:'hidden'})
 await verify(a,['sample']);await verify(b,['Reading','sample'])
 await sync(a);await sync(b)
 for(const p of [a,b]){await verify(p,['sample']);await p.reload();await ready(p)}
 for(const p of [b,a]){await sync(p);await verify(p,['sample'])}
 for(const kind of ['note','inbox']){
  assert.deepEqual(live(kind),['sample'])
  assert.equal(Object.entries(state().records).filter(([k,r])=>JSON.parse(k)[0]===kind&&r.value===null).length,1)
 }
 assert.deepEqual(Object.values(state().records).filter(r=>r.value?.phrase==='sample'),keep)
 console.log('PASS TC05 deleted note + highlight + inbox, unchanged control, stale peer, reload, reverse sync')
 const baseline=writes
 for(const p of [a,b,a])await sync(p)
 assert.equal(writes,baseline);await verify(a,['sample']);await verify(b,['sample'])
 console.log('PASS TC09 three no-op syncs, zero extra uploads')
 await a.context().setOffline(true)
 await a.click('#compactMenu summary');await a.click('[data-proxy="openSyncCenter"]')
 await a.check('#syncCenterAuto');await a.click('#syncCenterClose')
 const words=['sample','line','words','phrases']
 for(const word of words.slice(1))await add(a,word)
 await verify(a,words);await verify(b,['sample']);assert.equal(writes,baseline)
 console.log('PASS TC06 three offline notes retained locally')
 await a.context().setOffline(false)
 await a.waitForFunction(()=>document.querySelector('#cloudBtn').dataset.state==='ok'&&document.querySelector('#cloudStatus').textContent.includes('Synced'),null,{timeout:30000})
 assert.ok(writes>baseline);await sync(b);await verify(b,words)
 assert.deepEqual(live('note'),words.slice().sort());assert.deepEqual(live('inbox'),words.slice().sort())
 console.log('PASS TC07 auto retry after reconnect, no manual sync on sender')
 await b.click('#compactSettings');await b.click('#cloudBackup');await b.click('#dataBackupCheck')
 const download=b.waitForEvent('download');await b.click('#dataBackupExport')
 const bytes=await readFile(await (await download).path())
 const backup=JSON.parse(bytes.toString());assert.ok(backup.raw)
 console.log('PASS TC10 backup JSON exported',bytes.length)
 await b.click('#dataBackupClose')
 if(await b.isVisible('#closeSettings'))await b.click('#closeSettings')
 const c=await device(false,true)
 await c.click('#libraryBackup')
 await c.setInputFiles('#dataBackupFile',{name:'backup.json',mimeType:'application/json',buffer:bytes})
 await c.waitForSelector('#dataBackupRestore:enabled')
 assert.match(await c.innerText('#dataBackupPreview'),/Checksum verified/)
 c.once('dialog',d=>d.accept())
 await Promise.all([c.waitForNavigation(),c.click('#dataBackupRestore')])
 await c.waitForSelector('#libraryScreen:not([hidden])')
 await openPdf(c);await verify(c,words)
 console.log('PASS TC11 verified checksum, restored into empty browser, re-linked PDF, all highlights and inbox intact')
 await a.click('#compactMenu summary');await a.click('[data-proxy="openSyncCenter"]')
 await a.uncheck('#syncCenterAuto');await a.click('#syncCenterClose')
 for(const [p,value] of [[a,'Version A'],[b,'Version B']]){
  await p.click('#page .highlight[title$="sample"]')
  await p.click('#noteOptions');await p.click('#editNote')
  await p.fill('#meaning',value);await p.click('#save')
  await p.waitForSelector('#panel',{state:'hidden'})
 }
 await sync(a);await sync(b,true)
 await b.click('#compactMenu summary');await b.click('[data-proxy="openSyncCenter"]')
 const versions=await b.innerText('#syncCenterConflicts')
 assert.ok(versions.includes('Version A')&&versions.includes('Version B'))
 b.once('dialog',d=>d.accept())
 await b.getByRole('button',{name:'Keep current'}).click()
 await b.waitForSelector('#syncCenterConflicts button',{state:'detached'})
 await b.click('#syncCenterClose')
 await sync(b);await sync(a)
 const chosen=[]
 for(const p of [a,b]){
  await p.click('#compactMenu summary');await p.click('[data-proxy="openSyncCenter"]')
  const archive=await p.textContent('#syncCenterArchive')
  assert.ok(archive.includes('Version A')&&archive.includes('Version B'))
  assert.equal(await p.locator('#syncCenterConflicts button').count(),0)
  await p.click('#syncCenterClose')
  await p.click('#page .highlight[title$="sample"]')
  chosen.push(await p.innerText('#notePreview'));await p.click('#close')
 }
 assert.equal(chosen[0],chosen[1]);assert.ok(['Version A','Version B'].includes(chosen[0]))
 console.log('PASS TC08 concurrent edits resolved on both devices and originals archived')
 const client=await a.context().newCDPSession(a)
 const touch=(type,x)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:310,id:0}]:[]})
 await touch('touchStart',300);await touch('touchMove',210);await touch('touchMove',90);await touch('touchEnd')
 await a.waitForFunction(()=>document.querySelector('#navLabel').textContent.startsWith('2 /'))
 console.log('PASS TC12 swipe to next page')
 await a.click('#compactSettings')
 await a.selectOption('#readingModeSetting','scroll')
 await a.click('#closeSettings')
 await a.waitForSelector('.scrollSlot[data-page="2"] canvas')
 await a.locator('.scrollSlot[data-page="2"]').evaluate(el=>el.scrollIntoView({block:'center'}))
 await a.waitForFunction(()=>document.querySelector('#navLabel').textContent.startsWith('2 /'))
 const getTop=()=>a.locator('.scrollSlot[data-page="2"]').evaluate(e=>e.getBoundingClientRect().top)
 const before=await getTop()
 for(let i=0;i<8;i++){
  await a.click('#toolbarToggle')
  assert.ok(Math.abs(await getTop()-before)<2)
 }
 console.log('PASS TC12 scroll and eight toolbar switches with same reading position')
}finally{await browser.close();server.close()}
