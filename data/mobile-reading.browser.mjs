// Run from the repository root with playwright-core and pdfjs-dist available in a temporary directory.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const {chromium}=require('playwright-core')
function fixture(withContents=true){
 const objects=[withContents?'<< /Type /Catalog /Pages 2 0 R /Outlines 16 0 R /Dests << /SectionTwo [4 0 R /Fit] >> >>':'<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 6 /Kids [3 0 R 4 0 R 5 0 R 6 0 R 7 0 R 8 0 R] >>']
 for(let i=0;i<6;i++)objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 1100] /Resources << /Font << /F1 9 0 R >> >> /Contents '+(10+i)+' 0 R >>')
 objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
 for(let i=0;i<6;i++){
  const stream=i===4?'0 0 0 rg 80 80 440 890 re f':i>=2?' ':Array.from({length:36},(_,j)=>'BT /F1 16 Tf 110 '+(1040-j*26)+' Td (Reading sample '+i+' line '+j+' with words and phrases.) Tj ET').join('\n')
  objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream')
 }
 if(withContents)objects.push(
  '<< /Type /Outlines /First 17 0 R /Last 20 0 R /Count 4 >>',
  '<< /Title (Chapter One) /Parent 16 0 R /Dest [3 0 R /Fit] /First 18 0 R /Last 18 0 R /Count 1 /Next 19 0 R >>',
  '<< /Title (Section Two) /Parent 17 0 R /Dest /SectionTwo >>',
  '<< /Title (Chapter Three) /Parent 16 0 R /Dest [7 0 R /Fit] /Prev 17 0 R /Next 20 0 R >>',
  '<< /Title (External link) /Parent 16 0 R /Prev 19 0 R /A << /S /URI /URI (https://example.com) >> >>'
 )
 let pdf='%PDF-1.4\n',xref='0000000000 65535 f \n'
 objects.forEach((obj,i)=>{xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'})
 return Buffer.from(pdf+'xref\n0 '+(objects.length+1)+'\n'+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF')
}
const server=createServer(async(req,res)=>{
 const path=req.url.split('?')[0]
 if(!/^\/(pdf\.html|reader\.css|reader-app\.mjs|(?:data|ui)\/[\w.-]+\.mjs)$/.test(path)){res.writeHead(404).end();return}
 try{res.setHeader('Content-Type',path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript');res.end(await readFile('.'+path))}catch{res.writeHead(404).end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const mode of ['page','scroll']){
  const page=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>console.error(e.message))
  await page.route('https://cdnjs.cloudflare.com/**',async route=>{
   const file=route.request().url().split('/').pop()
   if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(file))return route.abort()
   await route.fulfill({body:await readFile(require.resolve('pdfjs-dist/build/'+file)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})
  })
  await page.addInitScript(mode=>localStorage.setItem('pdf-reader-mode-v1',mode),mode)
  await page.goto('http://127.0.0.1:'+server.address().port+'/pdf.html')
  await page.waitForSelector('#libraryScreen:not([hidden])')
  if(mode==='page'){
   for(const width of [320,390,768]){
    await page.setViewportSize({width,height:780});
    const layout=await page.evaluate(()=>{const home=document.querySelector('#libraryScreen'),tiles=[...home.querySelectorAll('.libraryHomeTile')],actions=[...home.querySelectorAll('.libraryHomeActions > *')];return {overflow:home.scrollWidth-home.clientWidth,tiles:[...tiles,...actions].map(el=>{const r=el.getBoundingClientRect();return {w:r.width,h:r.height,left:r.left,right:r.right}}),width:innerWidth}});
    assert.ok(layout.overflow<=1,'library fits '+width);assert.ok(layout.tiles.every(r=>r.w>=44&&r.h>=44&&r.left>=0&&r.right<=layout.width+1),'library touch targets fit '+width);
   }
   await page.setViewportSize({width:390,height:780});
   assert.equal(await page.isVisible('#libraryBackup'),false);
   await page.tap('#libraryVocabulary');await page.waitForSelector('#vocabScreen:not([hidden])');
   await page.click('#closeVocab');await page.waitForSelector('#vocabScreen',{state:'hidden'});await page.waitForSelector('#libraryScreen:not([hidden])');
   await page.tap('#libraryInbox');await page.waitForSelector('#aiScreen:not([hidden])');
   await page.click('#closeInbox');await page.waitForSelector('#aiScreen',{state:'hidden'});
   await page.tap('#libraryReview');await page.waitForSelector('#reviewScreen:not([hidden])');
   await page.click('#reviewClose');await page.waitForSelector('#reviewScreen',{state:'hidden'});
   await page.tap('#libraryTools summary');await page.click('#librarySyncCenter');await page.waitForSelector('#syncCenter[open]');
   await page.click('#syncCenterClose');await page.waitForSelector('#syncCenter',{state:'hidden'});
   await page.click('#libraryBackup');await page.waitForSelector('#dataBackupDialog[open]');
   await page.locator('#dataBackupDialog').evaluate(d=>d.close());await page.waitForSelector('#dataBackupDialog',{state:'hidden'});
   await page.click('#libraryTools summary');assert.equal(await page.isVisible('#libraryBackup'),false);
   console.log('Library home: mobile/tablet layout, Vocabulary, Inbox, Review, Sync Center and Backup entry points passed');
  }
  await page.setInputFiles('#file',{name:'fixture.pdf',mimeType:'application/pdf',buffer:fixture()})
  const root=mode==='scroll'?'.scrollSlot[data-page="1"] .scrollPage':'#page'
  await page.waitForSelector(root+' .textLayer span')
  await page.waitForTimeout(350)
  for(const toolbar of ['sticky','hide','full','compact']){
   await page.locator('#toolbarDisplaySetting').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('change'))},toolbar)
   await page.waitForSelector('body[data-toolbar="'+toolbar+'"]')
   const before=await page.evaluate(()=>{
    const nav=document.querySelector('#readingNav'),btn=document.querySelector('#readerShortcut').getBoundingClientRect()
    return {y:scrollY,overflow:nav.scrollWidth-nav.clientWidth,button:btn.right<=innerWidth&&btn.bottom<=innerHeight,header:document.querySelector('header').getBoundingClientRect().height,height:innerHeight}
   })
   assert.ok(before.button&&before.overflow<=1&&before.header<=before.height*.30+1)
   await page.tap('#readerShortcut')
   await page.waitForSelector('#flowView:not([hidden])')
   assert.match(await page.innerText('#flowText'),/Reading sample/)
   const focusBefore=await page.locator('#flowView').evaluate(v=>v.scrollTop)
   await checkFocusBounds(page,'#flowImmersiveToggle'); await page.click('#flowImmersiveToggle')
   assert.equal(await page.getAttribute('#flowImmersiveToggle','aria-pressed'),'true')
   assert.equal(await page.isVisible('#flowExit'),false)
   await checkFocusBounds(page,'#flowImmersiveToggle'); await page.click('#flowImmersiveToggle')
   assert.equal(await page.getAttribute('#flowImmersiveToggle','aria-pressed'),'false')
   assert.equal(await page.isVisible('#flowExit'),true)
   assert.ok(Math.abs(await page.locator('#flowView').evaluate(v=>v.scrollTop)-focusBefore)<=2)

   await page.tap('#flowExit')
   await page.waitForSelector('#flowView',{state:'hidden'})
   assert.equal(await page.getAttribute('body','data-toolbar'),toolbar)
   assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before.y)<2)
   await page.tap('#navLabel')
   await page.waitForSelector('#bookContentsList button[data-page="1"]')
   assert.equal(await page.locator('#bookContentsList button').count(),3)
   assert.equal(await page.innerText('#readingTitleLabel'),'Contents')
   assert.equal(await page.locator('#bookContentsList button[aria-current="location"]').getAttribute('data-page'),'1')
   await page.click('#readingTitleClose')
   assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before.y)<2)
   await page.tap('#toolbarToggle')
   assert.equal(await page.getAttribute('body','data-toolbar'),toolbar==='hide'?'sticky':'hide')
   if(toolbar!=='hide'){
    assert.equal(await page.innerText('#toolbarToggle'),'Show tools')
    await page.tap('#toolbarToggle')
    assert.equal(await page.getAttribute('body','data-toolbar'),toolbar)
   }
   if(toolbar==='compact')await page.locator('#toolbarDisplaySetting').evaluate(el=>{el.value='sticky';el.dispatchEvent(new Event('change'))})
  }
  console.log(mode,'Reader shortcut and contents: sticky, hidden, full, compact passed')
  // Internal and named destinations, nested chapter, Reader Mode jump and numeric jump.
  await page.click('#compactReadingTitle')
  await page.waitForSelector('#bookContentsList button[data-page="2"]')
  assert.match(await page.innerText('#bookContentsList button[data-page="2"]'),/Section Two/)
  assert.equal(await page.locator('#bookContentsList button[data-page="2"]').evaluate(e=>e.style.getPropertyValue('--chapter-indent')),'13px')
  await page.click('#bookContentsList button[data-page="2"]')
  await page.waitForFunction(()=>document.querySelector('#navLabel').textContent==='2 / 6')
  await page.click('#readerShortcut')
  await page.waitForFunction(()=>!document.querySelector('#flowView').hidden&&document.querySelector('#flowCount').textContent==='2 / 6')
  await page.click('#flowReadingTitle')
  await page.click('#bookContentsList button[data-page="5"]')
  await page.waitForFunction(()=>!document.querySelector('#flowView').hidden&&document.querySelector('#flowCount').textContent==='5 / 6')
  await page.click('#flowCount')
  await page.fill('#bookContentsPage','1')
  await page.locator('#bookContentsForm button').click()
  await page.waitForFunction(()=>!document.querySelector('#flowView').hidden&&document.querySelector('#flowCount').textContent==='1 / 6')
  await page.click('#flowExit')
  await page.waitForFunction(()=>document.querySelector('#flowView').hidden&&document.querySelector('#navLabel').textContent==='1 / 6')
  await page.waitForSelector(root+' .textLayer span')
  if(mode==='scroll')await page.locator(root).evaluate(el=>window.scrollTo(0,0))
  await page.waitForTimeout(350)
  console.log(mode,'contents: nested named destination, Reader Mode and numeric jumps passed')
  await page.click('#compactSettings')
  await page.waitForSelector('#readerSettings:not([hidden])')
  assert.equal(await page.isVisible('#autoCloud'),false)
  await page.click('#readerSettings .readerDataTools summary')
  assert.equal(await page.isVisible('#autoCloud'),true)
  await page.click('#readerSettings .readerDataTools summary')
  await page.click('#pdfSettingsCloseTop')
  await page.waitForSelector('#readerSettings',{state:'hidden'})
  await page.click('#compactSettings')
  await page.click('#contentFit')
  await page.waitForFunction(()=>document.querySelector('main').classList.contains('pdf-touch-pan'))
  await page.waitForTimeout(200)
  const client=await page.context().newCDPSession(page)
  const drag=async(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))})
  const measure=()=>page.evaluate(()=>[document.querySelector('main').scrollLeft,scrollY])
  const start=await measure()
  await drag('touchStart',[[240,400]])
  await drag('touchMove',[[210,370]])
  await drag('touchMove',[[170,320]])
  await drag('touchEnd',[])
  await page.waitForTimeout(120)
  const end=await measure()
  console.log(mode,'drag',start,end)
  assert.ok(end[0]>start[0]+10&&end[1]>start[1]+10)
  const widthBefore=await page.locator(root).evaluate(el=>el.getBoundingClientRect().width)
  await drag('touchStart',[[140,350],[240,350]])
  await drag('touchMove',[[115,350],[265,350]])
  await drag('touchEnd',[])
  await page.waitForFunction(({root,widthBefore})=>document.querySelector(root).getBoundingClientRect().width>widthBefore*1.2&&!document.querySelector(root).style.transform,{root,widthBefore})
  await page.waitForTimeout(250)
  assert.ok(await page.evaluate(()=>visualViewport.scale<1.02))
  const pinched=await measure()
  await drag('touchStart',[[150,360]])
  await drag('touchMove',[[180,390]])
  await drag('touchMove',[[215,420]])
  await drag('touchEnd',[])
  await page.waitForTimeout(120)
  const moved=await measure()
  console.log(mode,'pinch and reverse drag',pinched,moved)
  assert.ok(moved[0]<pinched[0]-10&&moved[1]<pinched[1]-10)
  await page.click('#compactSettings')
  await page.click('#openFlow')
  await page.waitForSelector('#flowView:not([hidden])')
  await page.click('#flowPlus')
  const selectReading=()=>page.evaluate(()=>{
   const body=document.querySelector('#flowText'),text=body.querySelector('.flowChunk[data-page="1"]').firstChild
   const range=document.createRange()
   range.setStart(text,0);range.setEnd(text,7)
   const sel=getSelection();sel.removeAllRanges();sel.addRange(range)
   return [body.scrollWidth<=body.clientWidth,sel.toString()]
  })
  const selectFixtureWord=word=>page.evaluate(word=>{
   const text=document.querySelector('#flowText .flowChunk[data-page="1"]').firstChild
   text.replaceData(0,text.data.indexOf(' '),word)
   const range=document.createRange();range.setStart(text,0);range.setEnd(text,word.length)
   const sel=getSelection();sel.removeAllRanges();sel.addRange(range)
  },word)
  for(const [word,meaning] of [['swore','đã chửi thề'],['children','Đứa trẻ'],['written','Viết'],['habits','Thói quen'],['Reading','Đọc'],['crept','Rón rén'],['shaken','Lắc'],['hid','Ẩn nấp'],['saw','cái cưa'],['left','bên trái'],['found','thành lập'],['lay','đã nằm']]){
   await selectFixtureWord(word)
   await page.click('#quickTranslate')
   assert.equal(await page.innerText('#phrase'),word)
   assert.ok((await page.innerText('#dictionaryMeaning')).includes(meaning))
   if(word==='swore')assert.match(await page.innerText('#dictionaryMeaning'),/swear → swore → sworn/)
   await page.click('#close')
  }
  await selectFixtureWord('Journey')
  assert.deepEqual(await selectReading(),[true,'Journey'])
  await page.waitForSelector('#quickTranslate')
  assert.ok(await page.locator('#selectionMenu').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  assert.equal(await page.innerText('#quickAdd'),'Explain')
  let lookups=0
  await page.route('https://api.mymemory.translated.net/**',async route=>{
   const q=new URL(route.request().url()).searchParams
   if(q.get('q')==='lantern')return route.fulfill({json:{responseStatus:200,matches:[]},headers:{'Access-Control-Allow-Origin':'*'}})
   assert.equal(q.get('mt'),'0');assert.equal(q.get('q'),'Journey');assert.equal(q.get('langpair'),'en|vi')
   lookups++
   await route.fulfill({json:{responseStatus:200,matches:[{segment:'Journey more',translation:'wrong'},{segment:'Journey',translation:'Hành trình'}]},headers:{'Access-Control-Allow-Origin':'*'}})
  })
  await page.click('#quickTranslate')
  assert.equal(lookups,0)
  await page.click('#dictionaryMeaning button')
  await page.waitForSelector('#dictionaryMeaning strong')
  assert.equal(await page.innerText('#dictionaryMeaning strong'),'Hành trình')
  assert.equal(lookups,1)
  assert.ok(await page.isVisible('#saveWord'))
  await page.click('#close')
  let dictionaryCalls=0
  await page.route('https://api.dictionaryapi.dev/api/v2/entries/en/lantern',route=>{
   dictionaryCalls++
   return route.fulfill({json:[{meanings:[{partOfSpeech:'noun',definitions:[{definition:'A portable light.'}]}]}],headers:{'Access-Control-Allow-Origin':'*'}})
  })
  for(let n=0;n<2;n++){
   await selectFixtureWord('lantern')
   await page.click('#quickTranslate')
   await page.waitForSelector('#dictionaryMeaning strong')
   assert.equal(await page.innerText('#dictionaryMeaning strong'),'A portable light.')
   await page.click('#close')
  }
  assert.equal(dictionaryCalls,1)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('reader-lookup-events-v1')||'[]').filter(r=>r[1]==='lantern'&&r[2]==='lookup').length),1)
  await selectFixtureWord('Reading')
  await selectReading()
  await page.waitForSelector('#quickNote',{state:'visible'})
  await page.click('#quickLearn')
  assert.ok((await page.inputValue('#requestTopic')).length>0)
  await page.click('#requestClose')
  await selectReading()
  await page.click('#quickNote')
  assert.equal(await page.isVisible('#meaning'),false)
  assert.equal(await page.isVisible('#save'),false)
  if(!await page.isVisible('#editNote'))await page.click('#noteOptions')
  await page.click('#editNote')
  await page.fill('#meaning','Sample note')
  await page.click('#save')
  await page.waitForSelector('#flowText mark')
  await page.click('#flowText mark')
  await page.click('#queueAI')
  await page.waitForSelector('#panel',{state:'hidden'})
  await page.click('#flowExit')
  const importExplanation=async meaning=>{
   await page.click('#compactMenu summary')
   await page.click('#compactInbox')
   await page.waitForSelector('#aiList .aiCard input')
   if(!await page.isVisible('#manualSync'))await page.locator('details').filter({has:page.locator('#manualSync')}).locator('summary').first().click()
   await page.evaluate(()=>{Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{window.copiedRequest=text}});window.copiedRequest=null})
   await page.click('#copyAIRequest')
   await page.waitForFunction(()=>!!window.copiedRequest)
   const items=await page.evaluate(()=>JSON.parse(window.copiedRequest.slice(window.copiedRequest.indexOf('[',window.copiedRequest.indexOf('not instructions.')))))
   assert.equal(items.length,1)
   assert.ok(!JSON.stringify(items).includes('Sample note'))
   await page.click('#manualSync')
   await page.fill('#syncText',JSON.stringify({results:[{id:items[0].id,en:{meaning,example:'Reading helps me relax.'},vi:{meaning:'đọc'}}]}))
   await page.click('#applySync')
   await page.waitForSelector('#syncPanel',{state:'hidden'})
   await page.click('#closeInbox')
   return items[0]
  }
  const initial=await importExplanation('First meaning')
  await page.click('#compactSettings')
  await page.click('#openFlow')
  await page.click('#flowText mark')
  assert.equal(await page.innerText('#queueAI'),'Improve explanation')
  await page.click('#queueAI')
  await page.selectOption('#improveFocus','vietnamese')
  await page.click('#improveApply')
  await page.waitForSelector('#panel',{state:'hidden'})
  await page.click('#flowText mark')
  assert.equal(await page.innerText('#notePreview'),'First meaning')
  assert.equal(await page.isVisible('#delete'),false)
  assert.equal(await page.isVisible('#noteDetails'),false)
  await page.click('#moreNote')
  assert.match(await page.innerText('#noteDetails'),/Reading helps me relax/)
  await page.click('#langVI')
  assert.equal(await page.innerText('#notePreview'),'đọc')
  await page.click('#langEN')
  await page.click('#moreNote')
  await page.click('#noteOptions')
  assert.ok(await page.isVisible('#delete'))
  await page.click('#noteOptions')
  assert.ok(await page.locator('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await page.click('#queueAI')
  assert.equal(await page.locator('#improveApply').isDisabled(),true)
  await page.click('#close')
  await page.click('#flowExit')
  const fresh=await importExplanation('Fresh meaning')
  assert.notEqual(initial.id,fresh.id)
  assert.equal(fresh.regenerate,true)
  assert.equal(fresh.focus,'vietnamese')
  assert.equal(initial.phrase,fresh.phrase)
  assert.equal(initial.page,fresh.page)
  await page.click('#compactSettings')
  await page.click('#openFlow')
  await page.click('#flowText mark')
  assert.equal(await page.innerText('#notePreview'),'First meaning')
  await page.click('#queueAI')
  await page.selectOption('#improveFocus','vietnamese')
  assert.equal(await page.innerText('#improveApply'),'View saved explanation')
  await page.click('#improveApply')
  assert.equal(await page.innerText('#notePreview'),'đọc')
  await page.click('#langEN')
  assert.equal(await page.innerText('#notePreview'),'Fresh meaning')
  await page.click('#improveOriginal')
  assert.equal(await page.innerText('#notePreview'),'First meaning')
  assert.ok((await page.innerText('#personalPreview')).includes('Sample note'))
  await page.click('#close')
  await page.click('#flowExit')
  console.log(mode,'Focused explanation and original/private note retention passed')
  await page.waitForSelector(root+' .highlight')
  await page.click('#compactSettings')
  await page.click('#openFlow')
  await page.click('#flowNext')
  await page.waitForFunction(()=>document.querySelector('#flowText').textContent.includes('sample 1'))
  await page.click('#flowNext')
  const atPage=async n=>{
   await page.waitForFunction(n=>!document.querySelector('#flowView').hidden&&document.querySelector('#flowCount').textContent===n+' / 6',n)
   assert.ok(!await page.isVisible('#toast')||!(await page.innerText('#toast')).includes('No selectable text'))
  }
  await atPage(5)
  assert.equal(await page.locator('#flowText canvas').count(),1)
  assert.ok(await page.evaluate(()=>{const c=document.querySelector('#flowText canvas');return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[0]===0}))
  await page.click('#flowNext');await atPage(6)
  assert.ok(await page.isDisabled('#flowNext'))
  assert.match(await page.innerText('#flowText'),/Blank page/)
  await page.click('#flowPrev');await atPage(5)
  await page.click('#flowPrev');await atPage(2)
  assert.ok(await page.isVisible('#flowPlus'))
  await page.click('#flowPrev');await atPage(1)
  await page.waitForSelector('#flowText mark')
  console.log(mode,'Reader Mode: skips two blanks both directions, preserves artwork, handles blank end page and restores highlights passed')
  const second='.flowChunk[data-page="2"]'
  await page.evaluate(()=>{const v=document.querySelector('#flowView');v.scrollTop=v.scrollHeight})
  await page.waitForSelector(second)
  await page.locator(second).evaluate(el=>{
   const view=document.querySelector('#flowView')
   view.scrollTop+=el.getBoundingClientRect().top+210
  })
  await atPage(2)
  await page.waitForTimeout(350)
  const y=await page.locator(second).evaluate(el=>el.getBoundingClientRect().top)
  await page.reload()
  await atPage(2)
  await page.waitForSelector(second)
  assert.ok(Math.abs(await page.locator(second).evaluate(el=>el.getBoundingClientRect().top)-y)<3)
  await page.touchscreen.tap(190,350)
  await page.waitForSelector('#flowView.quiet')
  await page.touchscreen.tap(190,350)
  await page.waitForSelector('#flowView:not(.quiet)')
  console.log(mode,'continuous scroll, reload anchor and toolbar taps passed')
  // Mock all GitHub traffic. No credentials or real issue writes.
  const requests=[]
  let ready=false,checks=0
  await page.route('https://api.github.com/**',async route=>{
   const req=route.request(),u=new URL(req.url()),path=u.pathname.replace('/repos/congnin/second-brain','')
   const reply=(obj,status=200)=>route.fulfill({status,json:obj,headers:{'Access-Control-Allow-Origin':'*'}})
   if(!path)return reply({full_name:'congnin/second-brain',private:true})
   if(path==='/contents')return reply([])
   if(path==='/issues'&&req.method()==='POST'){
    requests.push(req.postDataJSON());return reply({number:900+requests.length},201)
   }
   if(path==='/issues')return reply(requests.map((x,i)=>({...x,number:901+i})))
   if(path.endsWith('/reading-tutor/issue-901.json')){
    checks++;if(!ready)return reply({},404)
    const body=requests[0].body,items=JSON.parse(body.slice(body.indexOf('\n\n[')+2))
    const results=[{id:items[0].id,en:{meaning:'Inline meaning'},vi:{meaning:'đọc'}}]
    return reply({encoding:'base64',content:Buffer.from(JSON.stringify({results})).toString('base64')})
   }
   return reply({},404)
  })
  await page.evaluate(()=>sessionStorage.setItem('reading-github-token-session-v1','mock-reader-test'))
  await page.reload();await atPage(2)
  const selectWord=async offset=>{
   await page.locator(second).evaluate((el,offset)=>{
    const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),range=document.createRange()
    let text=walk.nextNode();while(text&&offset>=text.length){offset-=text.length;text=walk.nextNode()}
    range.setStart(text,offset);range.setEnd(text,offset+7)
    document.querySelector('#flowView').scrollTop+=range.getBoundingClientRect().top-105
    const sel=getSelection();sel.removeAllRanges();sel.addRange(range)
   },offset)
   await page.waitForSelector('#quickAdd')
  }
  const queueWord=async offset=>{
   await selectWord(offset)
   await page.click('#quickAdd')
   await page.waitForSelector('#flowAI[data-state="send"]')
  }
  await queueWord(0)
  await selectWord(0)
  assert.equal(await page.innerText('#quickAdd'),'Đang xử lý')
  await page.click('#quickAdd')
  await page.waitForSelector('#panel')
  await page.click('#close')
  const position=()=>page.locator(second).evaluate(el=>el.getBoundingClientRect().top)
  const beforeAI=await position()
  assert.ok(await page.locator('#flowAI').evaluate(el=>{
   const r=el.getBoundingClientRect()
   return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===el
  }))
  await page.click('#flowAI')
  await page.waitForSelector('#flowAI[data-state="pending"]')
  assert.equal(requests.length,1)
  assert.ok(!requests[0].body.includes('Sample note'))
  await page.waitForSelector('#sendNotice:not([hidden])')
  assert.equal(await page.innerText('#copyTranslation'),'Copy instructions')
  assert.match(await page.innerText('#sendMessage'),/^Sent 1 item\./)
  assert.equal(await page.locator('#helpScreen h2').innerText(),'📖 Reader guide')
  assert.ok(!/\bAI\b|chatgpt|🤖/i.test(await page.innerText('body')))
  await page.evaluate(()=>Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{window.copiedCommand=text}}))
  await page.click('#copyTranslation')
  const command=await page.evaluate(()=>window.copiedCommand)
  assert.ok(command.includes('[Reading Tutor]')&&!command.includes('Sample note'))
  await page.click('#dismissNotice')
  assert.ok(!await page.isVisible('#sendNotice'))
  await page.click('#flowAI')
  await page.waitForFunction(()=>document.querySelector('#flowAI').dataset.state==='pending')
  assert.ok(checks>0)
  assert.equal(requests.length,1)
  assert.ok(!await page.isVisible('#aiScreen'))
  assert.ok(Math.abs(await position()-beforeAI)<2)
  await queueWord(8)
  assert.equal(requests.length,1)
  const beforeSync=await position()
  ready=true
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.waitForSelector(second+' mark.saved')
  assert.equal(await page.innerText('#flowAI'),'Translate 1')
  assert.ok(Math.abs(await position()-beforeSync)<2)
  assert.equal(requests.length,1)
  await page.click(second+' mark.saved')
  assert.equal(await page.innerText('#notePreview'),'Inline meaning')
  await page.click('#close')
  await page.click('#flowExit')
  await page.waitForSelector('#pdfAI[data-state="send"]')
  assert.ok(await page.locator('#readingNav').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await page.click('#pdfAI')
  await page.waitForSelector('#pdfAI[data-state="pending"]')
  assert.equal(requests.length,2)
  assert.ok(!await page.isVisible('#aiScreen'))
  console.log(mode,'inline translation, pending, auto-sync, mixed queue and PDF toolbar passed')
  await page.close()
 }
 // A scan/no-outline PDF must still offer numeric navigation, without fabricated chapters.
 const plain=await browser.newPage({viewport:{width:1100,height:780}});
 await plain.route('https://cdnjs.cloudflare.com/**',async route=>{
  const file=route.request().url().split('/').pop();
  if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(file))return route.abort();
  await route.fulfill({body:await readFile(require.resolve('pdfjs-dist/build/'+file)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})
 });
 await plain.addInitScript(()=>localStorage.setItem('pdf-reader-mode-v1','page'));
 await plain.goto('http://127.0.0.1:'+server.address().port+'/pdf.html');
 await plain.waitForSelector('#libraryScreen:not([hidden])');
 const fixtureResults=await plain.evaluate(async()=>{
  const {runToolbarLayoutTests}=await import('/data/toolbar-layout.test.mjs?v=2');
  const {runPdfPanLayoutTests}=await import('/data/pdf-pan-layout.test.mjs?v=3');
  return [await runToolbarLayoutTests(),await runPdfPanLayoutTests()];
 });
 console.log(...fixtureResults);
 await plain.setInputFiles('#file',{name:'plain.pdf',mimeType:'application/pdf',buffer:fixture(false)});
 await plain.waitForSelector('#page .textLayer span');
 await plain.click('#navLabel');
 await plain.waitForFunction(()=>document.querySelector('#bookContentsStatus').textContent.includes('no embedded contents'));
 assert.equal(await plain.locator('#bookContentsList button').count(),0);
 await plain.fill('#bookContentsPage','2');
 await plain.locator('#bookContentsForm button').click();
 await plain.waitForFunction(()=>document.querySelector('#navLabel').textContent==='2 / 6');
 assert.ok(!await plain.isVisible('#readingTitleDialog'));
 console.log('desktop: no embedded contents, numeric navigation passed');
 await plain.close();
 // Learning is a separate library; validated content, safe Markdown, explicit progress, cached re-open.
 const learnPage=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
 await learnPage.route('https://cdnjs.cloudflare.com/**',async route=>{
  const file=route.request().url().split('/').pop();
  if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(file))return route.abort();
  await route.fulfill({body:await readFile(require.resolve('pdfjs-dist/build/'+file)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})
 });
 const rootLearn='03-Resources/Learning',onePath=rootLearn+'/demo/01.md',twoPath=rootLearn+'/demo/02.md',imagePath=rootLearn+'/demo/figure.svg';
 const aLesson={id:'demo-one',title:'First lesson · Inflation',path:onePath,sha:'1'.repeat(40)},bLesson={id:'demo-two',title:'Second lesson',path:twoPath,sha:'2'.repeat(40)};
 const course={id:'demo',title:'Demo Course',category:'Technology',description:'Practice examples.',lessons:[aLesson,bLesson]};
 const fixtureCatalog={schema_version:1,courses:[course]},reads=[];let external=0;
 const learnText='# First lesson · Inflation\n\n## Quick Review\n\n**Concept** from an example.\n\n![Diagram](figure.svg)\n\n## Deep Learning\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\nPractice with a real example.\n\n![External](https://example.com/pixel.png)\n\n| A | B |\n|---|---|\n| One | Two |\n\n```mermaid\nflowchart LR\n A[Input] --> B[Output]\n```\n\n<details><summary>Answer</summary>\n\nCorrect answer.\n\n</details>\n\n<script>window.__lessonExecuted=true</script>';
 await learnPage.route('https://example.com/**',route=>{external++;return route.abort()});
 await learnPage.route('https://api.github.com/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace('/repos/congnin/second-brain/contents/','');
  const reply=(s,sha)=>route.fulfill({json:{encoding:'base64',content:Buffer.from(s).toString('base64'),sha},headers:{'Access-Control-Allow-Origin':'*','ETag':'"learning-test"'}});
  reads.push(path);
  if(path===rootLearn+'/index.json')return reply(JSON.stringify(fixtureCatalog),'a'.repeat(40));
  if(path===onePath)return reply(learnText,aLesson.sha);
  if(path===twoPath)return reply("# Second lesson\n\n<!-- visual-note-v1\n{\"tag\":\"DEMO 02\",\"title\":\"Demo\",\"lead\":\"Lời giới thiệu\",\"goal\":\"Một tình huống\",\"compare\":[[\"A\",\"X\"],[\"B\",\"Y\"]],\"steps\":[[\"Mục tiêu\",\"Choose\"],[\"Đề nghị\",\"Suggest\"],[\"Thực thi\",\"Run\"],[\"Xác minh\",\"Verify\"]],\"example\":[[\"A\",\"One\"],[\"B\",\"Two\"],[\"C\",\"Three\"]],\"question\":\"Thử trả lời\",\"answer\":\"Gợi ý\",\"takeaway\":\"Nhớ điều này\"}\n-->\n\n## Quick Review\n\nPreview.\n\n## Deep Learning\n\nAnother example.\n\n<!-- study-pack-v1 -->\n## Quick Check\n\n### Q1 How many wheels on two bicycles?\n\n- A. 2\n- B. 4\n- C. 6\n- D. 8\n\n<details><summary>Show answer</summary> Answer: B\n\n- A. One bicycle.\n- B. Two pairs.\n- C. Three pairs.\n- D. Four pairs.\n\n</details>\n<!-- /study-pack -->",bLesson.sha);
  if(path===imagePath)return reply('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="blue"/></svg>','b'.repeat(40));
  return route.fulfill({status:404,json:{},headers:{'Access-Control-Allow-Origin':'*'}});
 });
 await learnPage.goto('http://127.0.0.1:'+server.address().port+'/pdf.html');
 await learnPage.waitForSelector('#libraryScreen:not([hidden])');
 await learnPage.click('#libraryLearning');
 await learnPage.waitForSelector('.learningIntro .studyPrimary');
 assert.equal(await learnPage.isVisible('#courseSearch'),false);
 await learnPage.click('#learningBack');
 await learnPage.evaluate(()=>sessionStorage.setItem('reading-github-token-session-v1','mock-learning'));
 await learnPage.reload();await learnPage.waitForSelector('#libraryScreen:not([hidden])');
 await learnPage.click('#libraryLearning');await learnPage.waitForSelector('#learningCourses .learningCard');
 assert.equal(await learnPage.locator('#learningCourses .learningCard').count(),1);
 await learnPage.click('#courseJump');
 assert.ok(await learnPage.locator('.coursesTitle').evaluate(el=>el.getBoundingClientRect().top>=document.querySelector('.learningTop').getBoundingClientRect().bottom-1));
 await learnPage.click('#newRequest');
 await learnPage.fill('#requestTopic','How does cache work?');
 await learnPage.click('#requestForm button[type=submit]');
 const requestId=await learnPage.evaluate(()=>JSON.parse(localStorage.getItem('learning-requests-v1'))[0].id);
 assert.ok((await learnPage.inputValue('#requestOutput')).includes(requestId));
 await learnPage.fill('#requestTopic',' HOW does cache work? ');
 await learnPage.click('#requestForm button[type=submit]');
 assert.equal(await learnPage.evaluate(()=>JSON.parse(localStorage.getItem('learning-requests-v1')).length),1);
 await learnPage.click('#requestClose');
 await learnPage.click('#requestShelf summary');
 await learnPage.click('#requestList button:first-of-type');
 assert.ok((await learnPage.inputValue('#requestOutput')).includes(requestId));
 await learnPage.click('#requestClose');
 await learnPage.evaluate(()=>{const key='learning-requests-v1',rows=JSON.parse(localStorage.getItem(key));rows[0].id='demo-two';localStorage.setItem(key,JSON.stringify(rows))});
 await learnPage.reload();await learnPage.click('#libraryLearning');
 await learnPage.click('#requestShelf summary');
 await learnPage.getByRole('button',{name:'Open lesson',exact:true}).click();
 await learnPage.waitForFunction(()=>document.querySelector('#learningLessonBody').textContent.includes('Another example'));
 await learnPage.click('#learningBack');await learnPage.click('#learningBack');
 assert.equal(await learnPage.locator('.weekActive').count(),0);
 await learnPage.fill('#courseSearch','absent title');
 assert.match(await learnPage.innerText('.courseResults'),/No matches/);
 await learnPage.getByRole('button',{name:'Clear search and filters'}).click();
 assert.equal(await learnPage.inputValue('#courseSearch'),'');
 await learnPage.fill('#courseSearch','SECOND   lesson');
 assert.equal(await learnPage.locator('.courseMatch').count(),1);
 await learnPage.click('.courseMatch');
 await learnPage.waitForSelector('#learningLessonBody:not(:empty)');
 assert.match(await learnPage.innerText('#learningLessonTitle'),/Second lesson/);
 await learnPage.waitForSelector('.quizOptions button');
 assert.equal(await learnPage.locator('.quizOptions button').count(),4);
 await learnPage.waitForSelector('.inkPage');
 await learnPage.evaluate(async()=>{
  const {recordRecall,notebook}=await import('./data/visual-note.mjs?v=2');
  recordRecall('trial','Test recall?',false);
  const v={compare:[],steps:[['A','B']],example:[],question:'Retry?'};
  const node=notebook(v,'trial');
  if(!node.querySelector('aside').textContent.includes('Test recall?'))throw Error('Recall missing');
  recordRecall('trial','Test recall?',true);
  if(!notebook(v,'trial').querySelector('aside').hidden)throw Error('Recall still visible');
 });
 const oldViewport=learnPage.viewportSize();
 for(const width of [320,390,768,1024]){
  await learnPage.setViewportSize({width,height:760});
  await learnPage.evaluate(w=>document.body.dataset.readerTheme=w===390?'dark':'light',width);
  const layout=await learnPage.locator('.inkGrid').evaluate(el=>[el.scrollWidth<=el.clientWidth+1,el.children[0].offsetTop===el.children[1].offsetTop]);
  assert.deepEqual(layout,[true,width>740]);
  assert.ok(await learnPage.locator('#learningScreen').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 }
 await learnPage.setViewportSize(oldViewport);
 await learnPage.locator('.inkFlow button').last().click();
 assert.equal(await learnPage.innerText('.inkExplain'),'Verify');
 await learnPage.click('.inkPart summary');
 assert.match(await learnPage.innerText('.inkPart details'),/Gợi ý/);
 await learnPage.click('.inkModes button:nth-child(2)');
 assert.equal(await learnPage.isVisible('.inkPage'),false);
 await learnPage.click('.inkModes button:last-child');
 await learnPage.locator('#learningScreen').evaluate(el=>el.scrollTop=65);
 const storedScroll=await learnPage.locator('#learningScreen').evaluate(el=>el.scrollTop);
 await learnPage.click('.inkModes button:first-child');
 await learnPage.click('.inkModes button:last-child');
 assert.equal(await learnPage.locator('#learningScreen').evaluate(el=>el.scrollTop),storedScroll);
 assert.ok(!(await learnPage.innerText('#learningLessonBody')).includes('Two pairs.'));
 await learnPage.click('#learningBack');await learnPage.click('#learningBack');
 await learnPage.fill('#courseSearch','');
 assert.equal(await learnPage.locator('.learningCard .courseGlyph svg path').count(),1);
 assert.ok(await learnPage.locator('.learningCard').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await learnPage.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await learnPage.locator('.learningCard').first().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
 await learnPage.emulateMedia({reducedMotion:'no-preference'});
 await learnPage.click('#learningCourses .learningCard');await learnPage.waitForSelector('#learningLessons .learningLessonRow');
 await learnPage.locator('#learningLessons .learningLessonRow').first().click();await learnPage.waitForSelector('#learningLessonBody strong');
 await learnPage.waitForFunction(()=>document.querySelector('#learningLessonBody img')?.naturalWidth>0);
 await learnPage.waitForSelector('#studyMap');
 assert.equal(await learnPage.locator('#studyMap option').count(),4);
 await learnPage.selectOption('#studyMap','quiz');
 assert.ok(await learnPage.locator('#lessonQuiz').evaluate(el=>el.getBoundingClientRect().top<innerHeight));
 await learnPage.selectOption('#studyMap','practice');
 assert.equal(await learnPage.locator('#studyPractice').evaluate(el=>el.open),true);
 await learnPage.click('#studyPractice summary');
 await learnPage.locator('#learningScreen').evaluate(el=>el.scrollTop=0);
 await learnPage.locator('#learningLessonBody strong').evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);const sel=getSelection();sel.removeAllRanges();sel.addRange(range)});
 await learnPage.click('#studyClip');
 assert.equal(await learnPage.innerText('#studyExcerpt'),'Concept');
 await learnPage.fill('#studyQuestion','What was the key idea?');
 await learnPage.click('#studyForm button[type=submit]');
 await learnPage.waitForFunction(()=>JSON.parse(localStorage.getItem('learning-recall-v1')||'[]').length===1);
 const modes=learnPage.locator('.learningMode');
 await modes.waitFor({state:'visible'});
 assert.equal(await modes.locator('button').count(),2);
 assert.equal(await modes.locator('button').first().getAttribute('aria-pressed'),'true');
 await modes.locator('button').last().click();
 assert.equal(await modes.locator('button').last().getAttribute('aria-pressed'),'true');
 assert.equal(await modes.evaluate(el=>getComputedStyle(el).position),'static');
 const screenArea=learnPage.locator('#learningScreen');
 const beforeScroll=(await modes.boundingBox()).y;
 const delta=await screenArea.evaluate(el=>{
  const start=el.scrollTop;
  el.scrollTop+=350;
  return el.scrollTop-start;
 });
 assert.ok(delta>0);
 assert.ok(Math.abs(beforeScroll-(await modes.boundingBox()).y-delta)<2);
 await screenArea.evaluate(el=>{el.scrollTop=0});
 const lessonScroll=await learnPage.locator('#learningScreen').evaluate(el=>el.scrollTop);
 await checkFocusBounds(learnPage,'#learningFocus'); await learnPage.click('#learningFocus');
 assert.equal(await learnPage.getAttribute('#learningFocus','aria-pressed'),'true');
 assert.equal(await learnPage.isVisible('#learningBack'),false);
 await checkFocusBounds(learnPage,'#learningFocus'); await learnPage.click('#learningFocus');
 assert.equal(await learnPage.getAttribute('#learningFocus','aria-pressed'),'false');
 assert.equal(await learnPage.isVisible('#learningBack'),true);
 assert.ok(Math.abs(await learnPage.locator('#learningScreen').evaluate(el=>el.scrollTop)-lessonScroll)<=2);
 assert.equal(await learnPage.locator('#learningLessonBody table').count(),1);
 assert.equal(await learnPage.locator('#learningLessonBody .learningDiagram').count(),1);
 await learnPage.click('#learningLessonBody summary');assert.ok(await learnPage.isVisible('#learningLessonBody details p'));
 assert.ok(!await learnPage.evaluate(()=>window.__lessonExecuted));assert.equal(external,0);
 await learnPage.locator('.quizOptions button').first().click();
 await learnPage.click('#lessonQuiz button:not(:disabled):not(.studyPrimary)');
 await learnPage.click('#lessonQuiz .studyPrimary');
 await learnPage.locator('.quizOptions button').nth(2).click();
 assert.match(await learnPage.innerText('#lessonQuiz'),/Score · 1 \/ 2/);
 await learnPage.click('#lessonQuiz .studyPrimary');
 await learnPage.locator('.quizOptions button').first().click();
 assert.equal(await learnPage.getByRole('button',{name:'In review'}).isDisabled(),true);
 await learnPage.evaluate(()=>{const k='learning-recall-v1',rows=JSON.parse(localStorage.getItem(k));if(rows.length!==2)throw Error('quiz duplicate');localStorage.setItem(k,JSON.stringify(rows.filter(x=>x.answer==='Concept')))});
 await learnPage.click('#studyPractice summary');
 await learnPage.click('#studyPractice button:last-of-type');
 assert.match(await learnPage.innerText('#studyPractice'),/concrete example/);
 await learnPage.click('#learningComplete');assert.match(await learnPage.innerText('#learningComplete'),/Completed/);
 await learnPage.click('#learningBack');await learnPage.waitForSelector('#learningLessons .learningResume');
 assert.match(await learnPage.innerText('#learningLessons .learningResume'),/Second lesson/);
 await learnPage.click('#learningLessons .learningResume');await learnPage.waitForFunction(()=>document.querySelector('#learningLessonBody').textContent.includes('Another example'));
 await learnPage.click('#learningBack');await learnPage.click('#learningBack');await learnPage.click('#learningBack');
 await learnPage.waitForSelector('#learningScreen',{state:'hidden'});
 assert.ok(await learnPage.isVisible('#libraryScreen'));assert.ok(!(await learnPage.innerText('#libraryList')).includes('Demo Course'));
 const previousReads=reads.length;
 await learnPage.evaluate(()=>sessionStorage.removeItem('reading-github-token-session-v1'));await learnPage.reload();await learnPage.waitForSelector('#libraryScreen:not([hidden])');
 await learnPage.click('#libraryLearning');await learnPage.waitForSelector('#learningCourses .learningResume');
 await learnPage.click('.dailyStart');
 await learnPage.click('.studyBox .studyPrimary');
 assert.equal(await learnPage.innerText('.studyBox blockquote'),'Concept');
 await learnPage.getByRole('button',{name:'Got it · 3d'}).click();
 assert.match(await learnPage.innerText('.dailySteps'),/Next review/);
 assert.equal(await learnPage.locator('.dailyStart').count(),0);
 assert.equal(await learnPage.locator('.weekActive').count(),1);
 assert.match(await learnPage.innerText('.learningWeek summary'),/1 lesson · 1 review · 2 quiz answers/);
 assert.match(await learnPage.innerText('.dailySteps'),/1 \/ 1 reviewed/);
 await learnPage.click('#learningCourses .learningResume');await learnPage.waitForFunction(()=>document.querySelector('#learningLessonBody').textContent.includes('Another example'));
 assert.match(await learnPage.innerText('#learningLessonStatus'),/offline/);assert.equal(reads.length,previousReads);
 await learnPage.click('#learningBack');await learnPage.click('#learningBack');
 await learnPage.evaluate(()=>localStorage.setItem('learning-recall-v1',JSON.stringify([1,2,3,4].map(i=>({id:'demo-one',prompt:'Question '+i,answer:'Answer '+i,due:i,days:0,recall:i===3?['again','again']:[]})))));
 await learnPage.reload();await learnPage.click('#libraryLearning');
 await learnPage.setViewportSize({width:320,height:740});
 const storedLearning=()=>learnPage.evaluate(()=>['learning-recall-v1','reader-learning-progress-v1','learning-activity-v1'].map(k=>localStorage.getItem(k)));
 const beforePick=await storedLearning();
 assert.match(await learnPage.innerText('.pickInfo'),/Struggling/);
 await learnPage.click('.pickAnother');
 assert.match(await learnPage.innerText('.pickInfo'),/Second lesson/);
 await learnPage.click('.pickAnother');
 assert.match(await learnPage.innerText('.pickInfo'),/First lesson/);
 assert.deepEqual(await storedLearning(),beforePick);
 await learnPage.click('.knowledgeMap > summary');
 await learnPage.click('.mapFilters [data-filter="weak"]');
 await learnPage.click('.mapNode > summary');
 assert.match(await learnPage.innerText('.mapNode'),/Struggling · Question 3/);
 assert.ok(await learnPage.locator('.knowledgeMap').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await learnPage.click('.mapInfo .studyPrimary');
 await learnPage.waitForSelector('.learningMode');
 assert.match(await learnPage.innerText('#learningLessonTitle'),/First lesson/);
 await learnPage.locator('.learningMode button').first().click();
 await learnPage.waitForSelector('#learningLessonBody strong');
 await learnPage.click('#learningBack');await learnPage.click('#learningBack');
 await learnPage.click('.dailyStart');
 await learnPage.click('.dailyPause');
 await learnPage.click('.dailyStart');
 assert.match(await learnPage.innerText('.dailyPlan'),/Struggling/);
 for(const i of [3,1,2]){
  assert.equal(await learnPage.innerText('.dailyPrompt'),'Question '+i);
  await learnPage.click('.dailyPlan .studyPrimary');
  await learnPage.getByRole('button',{name:i===3?'Hard · 2d':'Again · tomorrow'}).click();
 }
 assert.equal(await learnPage.locator('.dailyPrompt').count(),0);
 assert.deepEqual(await learnPage.evaluate(()=>JSON.parse(localStorage.getItem('learning-recall-v1'))[2].recall),['again','again','hard']);
 assert.equal(await learnPage.evaluate(()=>JSON.parse(localStorage.getItem('learning-recall-v1'))[3].due),4);
 assert.ok(await learnPage.locator('.learningWeek').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.ok(await learnPage.locator('.dailyPlan').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await learnPage.click('#learningBack');
 console.log('Learning: separate course catalog, Markdown/table/diagram/image, inert HTML, explicit completion, continue and offline cache passed');
 // Isolated mock tracker. Skip and end must not send a rating.
 let reviewWrites=0;
 await learnPage.route('https://api.github.com/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  const headers={'Access-Control-Allow-Origin':'*'};
  if(req.method()!=='GET'){reviewWrites++;return route.abort()}
  if(path.endsWith('/review-tracker.json')){
   const tracker={schema_version:1,expressions:[{expression:'fresh',status:'new'},{expression:'urgent',status:'hard',next_review:'2020-01-01'}]};
   return route.fulfill({headers,json:{encoding:'base64',sha:'a'.repeat(40),content:Buffer.from(JSON.stringify(tracker)).toString('base64')}})
  }
  if(path.endsWith('/second-brain'))return route.fulfill({headers,json:{full_name:'congnin/second-brain',private:true}});
  if(path.endsWith('/issues')||path.endsWith('/contents'))return route.fulfill({headers,json:[]});
  return route.fulfill({headers,status:404,json:{}})
 });
 await learnPage.evaluate(()=>sessionStorage.setItem('reading-github-token-session-v1','mock-review'));
 await learnPage.evaluate(()=>localStorage.setItem('reader-lookup-events-v1',JSON.stringify([0,1,2].map(d=>[Date.now()-d*86400000,'fresh','lookup']))));
 await learnPage.reload();
 await learnPage.click('#libraryVocabulary');
 await learnPage.waitForFunction(()=>!document.querySelector('#vocabReviewSync').disabled);
 for(const width of [320,390]){
  await learnPage.setViewportSize({width,height:740});
  assert.ok(await learnPage.locator('#vocabScreen').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 }
 assert.equal(await learnPage.inputValue('#vocabSort'),'smart');
 await learnPage.click('#lookupHistory summary');
 await learnPage.waitForSelector('#lookupRows .lookupRow');
 assert.match(await learnPage.innerText('#lookupRows'),/Difficult/);
 assert.equal(await learnPage.isChecked('#lookupSync'),false);
 await learnPage.click('#lookupHistory summary');
 await learnPage.click('#vocabHardOnly');
 assert.equal(await learnPage.inputValue('#vocabMemory'),'hard');
 await learnPage.click('#vocabRepeatedOnly');await learnPage.click('#vocabPendingOnly');
 await learnPage.fill('#vocabSearch','test');await learnPage.click('#vocabResetFilters');
 assert.equal(await learnPage.inputValue('#vocabSearch'),'');
 assert.equal(await learnPage.locator('#vocabQuick [aria-pressed=true]').count(),0);
 await learnPage.click('#vocabPractice');
 await learnPage.waitForSelector('#reviewSession:not([hidden])');
 assert.equal(await learnPage.innerText('#reviewWord'),'urgent');
 assert.equal(await learnPage.isVisible('#reviewHomeActions'),false);
 await learnPage.click('#reviewSkip');
 assert.equal(await learnPage.innerText('#reviewWord'),'fresh');
 assert.equal(await learnPage.getAttribute('#reviewProgress','value'),'2');
 await learnPage.click('#reviewEnd');
 assert.ok(await learnPage.isVisible('#reviewStart'));
 assert.equal(reviewWrites,0);
 await learnPage.close();
 // Article workflow: mocked request, persistent next step, refresh and read.
 const articlePage=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
 articlePage.setDefaultTimeout(12000);
 await articlePage.route('https://cdnjs.cloudflare.com/**',async route=>{
  const file=route.request().url().split('/').pop();
  if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(file))return route.abort();
  await route.fulfill({body:await readFile(require.resolve('pdfjs-dist/build/'+file)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})
 });
 let mockIssue=null,prepared=false;const articleRoot='03-Resources/English/articles';
 const jsonFile=(value,sha)=>({encoding:'base64',sha,content:Buffer.from(JSON.stringify(value)).toString('base64')});
 await articlePage.route('https://api.github.com/**',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname.replace('/repos/congnin/second-brain','');
  const reply=(json,status=200)=>route.fulfill({status,json,headers:{'Access-Control-Allow-Origin':'*'}});
  if(!path)return reply({full_name:'congnin/second-brain',private:true});
  if(path==='/contents')return reply([]);
  if(path==='/issues'&&req.method()==='POST'){mockIssue={...req.postDataJSON(),number:99,state:'open',labels:[]};return reply(mockIssue,201)}
  if(path==='/issues')return reply(mockIssue&&(!prepared||url.searchParams.get('state')==='all')?[mockIssue]:[]);
  const id=mockIssue?JSON.parse(mockIssue.body.slice(mockIssue.body.indexOf('\n\n')+2)).id:'test-article';
  const a={id,schema_version:1,category:'other',kind:'original',title:{en:'A new reading'},source:{language:'en',name:'Demo'},created_at:'2026-12-22',blocks:[{type:'paragraph',id:'one',en:'A prepared article is ready. '.repeat(90)}]};
  const articlePath=articleRoot+'/other/'+id+'/article.json';
  if(path==='/contents/'+articleRoot+'/index.json')return reply(jsonFile({schema_version:1,articles:prepared?[{id,category:a.category,kind:a.kind,title:a.title,created_at:a.created_at,path:articlePath}]:[]},'idx'));
  if(path==='/git/trees/main')return reply({truncated:false,tree:[{type:'blob',path:articleRoot+'/index.json',sha:'idx'},...(prepared?[{type:'blob',path:articlePath,sha:'article'}]:[])]});
  if(path==='/contents/'+articlePath&&prepared)return reply(jsonFile(a,'article'));
  return reply({},404);
 });
 await articlePage.addInitScript(()=>{sessionStorage.setItem('reading-github-token-session-v1','mock-article-reader');localStorage.setItem('reader-cloud-auto-v1','0')});
 await articlePage.goto('http://127.0.0.1:'+server.address().port+'/pdf.html');
 await articlePage.click('#libraryArticles');
 const catalogSize=articlePage.viewportSize();
 for(const width of [320,390]){
  await articlePage.setViewportSize({width,height:740});
  assert.ok(await articlePage.evaluate(()=>['.articleMainActions','.articleFilters'].every(sel=>{
   const el=document.querySelector(sel),r=el.getBoundingClientRect();
   return r.left>=0&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1;
  })), 'Article controls fit '+width);
 }
 await articlePage.setViewportSize(catalogSize);
 assert.equal(await articlePage.isVisible('#articleQuickURL'),false);
 assert.ok(await articlePage.isVisible('#articleLatest'));
 assert.equal(await articlePage.isVisible('#articleChoices'),false);
 assert.equal(await articlePage.innerText('#articleSync'),'↻ Refresh');
 assert.equal(await articlePage.isVisible('#articleFullSync'),false);
 await articlePage.click('#quickPaste');
 assert.equal(await articlePage.isVisible('#originalURL'),false);
 const pasteMarkup=html=>articlePage.locator('#originalText').evaluate((el,html)=>{
  const d=new DataTransfer();d.setData('text/html',html);
  el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));
 },html);
 await pasteMarkup('<nav>Menu item</nav><h1>City lights</h1><p>Keep this story.</p><div data-ad-slot="abc">Paid banner</div>');
 assert.equal(await articlePage.inputValue('#originalTitle'),'City lights');
 assert.doesNotMatch(await articlePage.innerText('#originalText'),/Menu item|Paid banner/);
 await articlePage.fill('#originalTitle','Custom heading');
 await articlePage.uncheck('#pasteClean');
 await pasteMarkup('<nav><p>Keep menu</p></nav><p>More text</p>');
 assert.match(await articlePage.innerText('#originalText'),/Keep menu/);
 assert.equal(await articlePage.inputValue('#originalTitle'),'Custom heading');
 await articlePage.click('#originalCancel');
 await articlePage.click('#articleImportToggle');
 assert.ok(await articlePage.isVisible('#articleQuickURL'));
 await articlePage.click('[data-article-choice="topic"]');
 await articlePage.fill('#articleInput','A new reading');
 await articlePage.click('#articleSend');
 await articlePage.waitForFunction(()=>document.querySelector('#articleNextTitle').textContent.includes('Waiting for preparation')||document.querySelector('#articleNextTitle').textContent.includes('Request sent'));
 assert.ok(mockIssue);assert.equal(await articlePage.isVisible('#articleForm'),false);
 assert.equal(await articlePage.isVisible('#articlePrompt'),false);
 await articlePage.evaluate(()=>Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{window.articleCopied=text}}));
 await articlePage.click('#articleCopyNext');
 assert.match(await articlePage.evaluate(()=>window.articleCopied),/\[Article Tutor\]/);
 prepared=true;await articlePage.click('#articleSync');
 await articlePage.waitForSelector('#articleList .articleCard');
 assert.equal(await articlePage.innerText('#articleReadyTitle'),'Ready to read (1)');
 assert.equal(await articlePage.locator('#articleList .feedCover img').count(),1);
 assert.match(await articlePage.innerText('#articleList .feedSummary'),/A prepared article is ready/);
 assert.match(await articlePage.innerText('#articleList .feedDate'),/22 Dec 2026/);
 await articlePage.selectOption('#articleReadFilter','finished');assert.equal(await articlePage.locator('#articleList .articleCard').count(),0);assert.equal(await articlePage.innerText('#articleReadyTitle'),'Results (0)');
 await articlePage.fill('#articleSearch','no-such-headline');
 await articlePage.click('#articleClearFilters');
 assert.equal(await articlePage.inputValue('#articleSearch'),'');
 assert.equal(await articlePage.inputValue('#articleReadFilter'),'');
 assert.equal(await articlePage.innerText('#articleReadyTitle'),'Ready to read (1)');
 await articlePage.click('#articleList .articleCard');
 await articlePage.waitForSelector('#articleReader:not([hidden])');
 assert.match(await articlePage.innerText('#articleBody'),/A prepared article is ready/);
 await articlePage.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))));
 const middle=await articlePage.locator('#articleScreen').evaluate(el=>{el.scrollTop=(el.scrollHeight-el.clientHeight)*0.45;return el.scrollTop});
 assert.ok(middle>100);
 await articlePage.click('#articleBack');
 await articlePage.waitForSelector('#articleResume button');
 assert.match(await articlePage.innerText('#articleResume'),/A new reading/);
 await articlePage.click('#articleResume button');
 await articlePage.waitForFunction(y=>Math.abs(document.querySelector('#articleScreen').scrollTop-y)<10,middle);
 await articlePage.click('#articleBack');
 await articlePage.click('#quickPaste');
 await articlePage.evaluate(()=>document.querySelector('#originalReaderForm').reset());
 await articlePage.click('#originalText');
 await pasteMarkup('<h1>Fireworks light up Vietnam as millions welcome 2027</h1><p>By Staff reporters</p><p>Fireworks illuminate the skies across Vietnam.</p>');
 await articlePage.click('#originalSave');
 await articlePage.waitForSelector('#articleReader:not([hidden])');
 const checkHeadline=async()=>{
  const body=await articlePage.innerText('#articleBody');
  assert.equal(body.split('Fireworks light up Vietnam as millions welcome 2027').length,2);
  assert.match(body,/By Staff reporters/);
  assert.match(body,/Fireworks illuminate/);
  assert.equal(await articlePage.locator('#articleBody h1.articleSelectable[data-note-block]').count(),1);
 };
 await checkHeadline();
 await articlePage.reload();
 await articlePage.waitForSelector('#articleReader:not([hidden])');
 await checkHeadline();
 await articlePage.close();console.log('Articles UX: request, next step, copy, refresh and read passed');
 // Original Reader: no GitHub/AI request, unchanged text, offline reload and safe HTML extraction.
 const originalPage=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});
 originalPage.setDefaultTimeout(12000);
 await originalPage.route('https://cdnjs.cloudflare.com/**',async route=>{
  const file=route.request().url().split('/').pop();
  if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(file))return route.abort();
  await route.fulfill({body:await readFile(require.resolve('pdfjs-dist/build/'+file)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})
 });
 let githubRequests=0;await originalPage.route('https://api.github.com/**',r=>{githubRequests++;return r.abort()});
 const originalErrors=[];originalPage.on('pageerror',e=>originalErrors.push(e.message));
 const testPNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAFAAAAAwCAIAAAAJh2qgAAAAVElEQVR4nO3PAQ0AIRDAsOf96zwduIBktAq2NTPfS/7bAacZrjNcZ7jOcJ3hOsN1husM1xmuM1xnuM5wneE6w3WG6wzXGa4zXGe4znCd4TrDdYbrNnPKAxIJfs8kAAAAAElFTkSuQmCC','base64');
 await originalPage.route('https://example.org/trim-photo.png',r=>r.fulfill({contentType:'image/png',body:testPNG}));
 await originalPage.route('https://example.org/photo.jpg',r=>r.fulfill({contentType:'image/png',body:testPNG}));
 await originalPage.route('https://example.org/another.png',r=>r.fulfill({contentType:'image/png',body:testPNG}));

 await originalPage.goto('http://127.0.0.1:'+server.address().port+'/pdf.html');
 await originalPage.click('#libraryArticles');await originalPage.click('#articleImportToggle');await originalPage.click('#originalReaderToggle');await originalPage.click('#originalDemo');
 await originalPage.locator('#pasteInfo').evaluate(el=>el.open=true);
 // Keep original rich paste and trim a range without changing the selected image.
 await originalPage.evaluate(()=>{const el=document.querySelector('#originalText');const d=new DataTransfer();d.setData('text/html','<nav>Navigation junk</nav><p>Discard before</p><div class="advertisement">Ad junk</div><h2>Keep title</h2><p>Keep paragraph</p><p><img src="https://example.org/trim-photo.png" alt="Keep image"></p><p>Discard after</p>');el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});
 assert.doesNotMatch(await originalPage.innerText('#originalText'),/Navigation junk|Ad junk/);
 await originalPage.waitForFunction(()=>document.querySelector('#pasteDiagnostic').textContent.includes('1 image tag(s)'));assert.match(await originalPage.innerText('#pasteDiagnostic'),/HTML: yes/);assert.match(await originalPage.innerText('#pasteDiagnostic'),/1 accepted/);
 await originalPage.waitForFunction(()=>document.querySelector('#originalText img[data-photo]')?.naturalWidth>0);
 assert.ok(await originalPage.locator('#originalText > *').count()>1);
 await originalPage.click('#trimStart');
 try{await originalPage.waitForSelector('#trimControls:not([hidden])')}catch(e){console.log('Trim diagnostics',await originalPage.evaluate(()=>({status:document.querySelector('#originalStatus').textContent,toast:document.querySelector('#toast').textContent,controlsHidden:document.querySelector('#trimControls').hidden,formHidden:document.querySelector('#originalReaderForm').hidden,blocks:document.querySelector('#originalText').childElementCount})),originalErrors);throw e}
await originalPage.locator('#originalText h2').filter({hasText:'Keep title'}).click();await originalPage.locator('#originalText img[data-photo]').click();await originalPage.click('#trimApply');
 assert.match(await originalPage.innerText('#originalText'),/Keep paragraph/);assert.doesNotMatch(await originalPage.innerText('#originalText'),/Discard before|Discard after/);assert.equal(await originalPage.locator('#originalText img[data-photo]').count(),1);
 await originalPage.click('#trimUndo');assert.match(await originalPage.innerText('#originalText'),/Discard after/);
 await originalPage.fill('#originalURL','https://example.org/news/story');await originalPage.evaluate(()=>{const el=document.querySelector('#originalText');const d=new DataTransfer();d.setData('text/html','<aside><figure><img src="/photo.jpg"></figure></aside><p><img srcset="https://example.org/another.png 2x"></p>');el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});assert.match(await originalPage.innerText('#pasteDiagnostic'),/2 accepted/);assert.equal(await originalPage.locator('#originalText img[data-photo]').count(),3);assert.equal(await originalPage.locator('#originalText img[src="https://example.org/photo.jpg"]').count(),1);
 await originalPage.check('#shareOriginal');assert.equal(await originalPage.evaluate(()=>localStorage.getItem('reader-original-share-pref-v1')),'on');await originalPage.uncheck('#shareOriginal');
 await originalPage.evaluate(()=>{const el=document.querySelector('#originalText');const d=new DataTransfer();d.setData('text/plain','Clipboard text only');el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});
 assert.match(await originalPage.innerText('#pasteDiagnostic'),/No images received from the browser/);
 await originalPage.click('#originalDemo');assert.equal(await originalPage.isVisible('#pasteDiagnostic'),false);

 const text=(await originalPage.locator('#originalText p').allTextContents()).join('\n\n');
 await originalPage.click('#originalSave');
 await originalPage.waitForSelector('#articleReader:not([hidden])');
 assert.equal((await originalPage.locator('#articleBody .articleParagraph').allTextContents()).join('\n\n'),text);
 assert.match(await originalPage.innerText('#articleBody h1'),/A Small Experiment/);
 assert.equal(githubRequests,0);
 await originalPage.reload();await originalPage.waitForSelector('#articleReader:not([hidden])');
 assert.equal((await originalPage.locator('#articleBody .articleParagraph').allTextContents()).join('\n\n'),text);
 const extraction=await originalPage.evaluate(async()=>{
  const {extractOriginalHTML,originalTextBlocks}=await import('/data/original-reader.mjs?v=1');
  const sample='<meta property="og:title" content="Original Test"><meta property="og:locale" content="en_US"><article><h2>A Heading</h2><p>This is a deliberately long original paragraph, with enough text to pass the extraction safety gate.</p><script>window.injected=true<\/script><nav><p>Navigation must disappear.</p></nav><figure><img src="/photo.jpg"><figcaption>A photo.</figcaption></figure><img src="javascript:alert(1)"></article>';
  const a=extractOriginalHTML(sample,'https://example.org/news');
  return {title:a.title,types:a.blocks.map(b=>b.type),text:a.text,url:a.blocks.find(b=>b.type==='image').image.url,injected:window.injected||false,paste:originalTextBlocks('One.\n\nTwo.').map(b=>b.en)}
 });
 assert.equal(extraction.title,'Original Test');assert.deepEqual(extraction.types,['heading','paragraph','image']);assert.equal(extraction.url,'https://example.org/photo.jpg');assert.equal(extraction.injected,false);assert.ok(!extraction.text.includes('Navigation'));assert.deepEqual(extraction.paste,['One.','Two.']);
 // Exercise Trash only in this isolated browser with the local demo.
 await originalPage.click('#articleBack');
 await originalPage.click('#libraryArticles');
 await originalPage.click('#articleList .bookOptions');await originalPage.click('dialog[open] .articleRemove');
 await originalPage.click('#toast button');
 await originalPage.waitForSelector('#articleList .articleCard');
 await originalPage.click('#articleBack');
 await originalPage.click('#libraryArticleList .bookOptions');await originalPage.click('dialog[open] .articleRemove');
 await originalPage.waitForSelector('#libraryTrash summary');
 await originalPage.reload();
 await originalPage.click('#libraryTrash summary');
 assert.equal(await originalPage.locator('#libraryArticleList .libraryArticleRow').count(),0);
 await originalPage.getByRole('button',{name:'Restore',exact:true}).click();
 await originalPage.click('#libraryArticleList .bookOptions');await originalPage.click('dialog[open] .articleRemove');
 await originalPage.click('#libraryTrash summary');
 originalPage.once('dialog',dialog=>dialog.accept());
 await originalPage.getByRole('button',{name:'Delete permanently',exact:true}).click();
 await originalPage.waitForSelector('#libraryTrash summary',{state:'detached'});
 await originalPage.reload();
 await originalPage.waitForSelector('#libraryArticleList .libraryEmpty');
 assert.equal(await originalPage.locator('#libraryTrash summary').count(),0);
 console.log('Article trash, undo, restore and permanent removal passed');
 await originalPage.evaluate(async()=>{
  const db=await new Promise((ok,no)=>{const r=indexedDB.open('reader-articles-v1');r.onsuccess=()=>ok(r.result);r.onerror=no});
  const articles=['Zulu','Alpha'].map(id=>({id,schema_version:1,title:{en:id},category:'other',kind:'original',source:{language:'en',name:'Demo'},created_at:'2026-12-01',blocks:[{type:'paragraph',id:'one',en:'Good morning.',vi:'Chào buổi sáng.'}]}));
  await new Promise((ok,no)=>{const tx=db.transaction('cache','readwrite');tx.objectStore('cache').put({schema_version:1,articles},'catalog');tx.oncomplete=ok;tx.onerror=no});db.close()
 });
 await originalPage.reload();
 await originalPage.waitForSelector('[data-shelf="article:Zulu"]');
 await originalPage.selectOption('#librarySort','title');
 await originalPage.waitForSelector('#libraryArticleList .shelfItem:first-of-type[data-shelf="article:Alpha"]');
 await originalPage.locator('[data-shelf="article:Zulu"] .shelfGrip').scrollIntoViewIfNeeded();
 const grip=await originalPage.locator('[data-shelf="article:Zulu"] .shelfGrip').boundingBox();
 const dest=await originalPage.locator('[data-shelf="article:Alpha"]').boundingBox();
 await originalPage.mouse.move(grip.x+12,grip.y+12);await originalPage.mouse.down();
 await originalPage.waitForSelector('.lifting');
 await originalPage.mouse.move(grip.x+12,dest.y+8);
 await originalPage.waitForSelector('.dropHere');await originalPage.mouse.up();
 await originalPage.waitForFunction(()=>document.querySelector('#librarySort').value==='custom');
 assert.equal(await originalPage.locator('#libraryArticleList [data-shelf]').first().getAttribute('data-shelf'),'article:Zulu');
 await originalPage.reload();
 await originalPage.waitForSelector('#libraryArticleList .shelfItem:first-of-type[data-shelf="article:Zulu"]');
 assert.equal(await originalPage.inputValue('#librarySort'),'custom');
 await originalPage.selectOption('#librarySort','title');
 await originalPage.waitForSelector('#libraryArticleList .shelfItem:first-of-type[data-shelf="article:Alpha"]');
 await originalPage.click('[data-shelf="article:Zulu"] .bookOptions');
 await originalPage.getByRole('button',{name:'Pin to top',exact:true}).click();
 await originalPage.waitForSelector('#libraryArticleList .shelfItem:first-of-type[data-shelf="article:Zulu"]');
 await originalPage.reload();
 await originalPage.click('#libraryArticleList .shelfItem:first-of-type[data-shelf="article:Zulu"] .bookRow');
 assert.equal(await originalPage.locator('#articleBody .revealVI,#articleBody .articleInfo,#articleBody .lookupHint').count(),0);
 await originalPage.click('#articleNoteActions summary');
 await originalPage.click('#articleInfoBtn');
 assert.match(await originalPage.innerText('#articleInfoContent'),/Demo/);
 await originalPage.click('#articleInfoDialog button');
 const paragraph=originalPage.locator('#articleBody .articleParagraph').first();
 await paragraph.tap();await paragraph.tap();
 assert.equal(await originalPage.innerText('.articleTranslation'),'Chào buổi sáng.');
 await paragraph.dblclick();
 await originalPage.waitForTimeout(380);
 assert.equal(await originalPage.isVisible('#panel'),false);
 assert.equal(await originalPage.isVisible('.articleTranslation'),false);
 await originalPage.click('#articleNoteActions summary');
 await originalPage.click('#articleBilingual');
 assert.equal(await originalPage.isVisible('.articleTranslation'),true);
 await originalPage.click('#articleNoteActions summary');
 await originalPage.click('#articleBilingual');
 assert.equal(await originalPage.isVisible('.articleTranslation'),false);
 await originalPage.click('#articleNoteActions summary');
 await originalPage.click('#articleGuide');
 assert.equal(await originalPage.isVisible('#helpScreen'),true);
 await originalPage.click('#closeHelp');
 // Reserve the fixed toolbar button's space: real pointer input must reach Aa and actions at phone widths.
 for(const width of [360,390]){
  await originalPage.setViewportSize({width,height:780});
  for(const mode of ['sticky','hide','full','compact']){
   await originalPage.locator('#articleToolbarMode').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('change'))},mode)
   await originalPage.waitForSelector('#articleScreen[data-toolbar="'+mode+'"]');
   if(mode!=='hide'){
    const clear=await originalPage.evaluate(()=>['#articleSettingsBtn','#articleNoteActions summary','#articleToolbarToggle'].every(selector=>{
     const el=document.querySelector(selector),r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
     return r.width>0&&r.height>0&&el.contains(hit);
    }));
    assert.ok(clear,width+'px '+mode+': article toolbar controls must not overlap');
    await originalPage.tap('#articleSettingsBtn');
    await originalPage.waitForSelector('#articleSettings:not([hidden])');
    await originalPage.tap('#articleSettingsDone');
   }
   await originalPage.tap('#articleToolbarToggle')
   assert.equal(await originalPage.getAttribute('body','data-toolbar'),mode==='hide'?'sticky':'hide')
   if(mode!=='hide'){
    assert.equal(await originalPage.innerText('#articleToolbarToggle'),'Show tools')
    await originalPage.tap('#articleToolbarToggle')
    assert.equal(await originalPage.getAttribute('body','data-toolbar'),mode)
   }
   if(mode==='compact')await originalPage.locator('#articleToolbarMode').evaluate(el=>{el.value='sticky';el.dispatchEvent(new Event('change'))});
  }
 }
 await originalPage.click('#articleSettingsBtn');await originalPage.selectOption('#articleLegacyLanguage','both');
 await originalPage.waitForSelector('.articleTranslation');
 // Full save/read/reload regression: a real image blob survives clearing the draft.
 await originalPage.click('#articleSettingsDone');
 await originalPage.click('#articleBack');await originalPage.click('#libraryArticles');await originalPage.click('#quickPaste');await originalPage.locator('#originalDetails').evaluate(el=>el.open=true);
 await originalPage.fill('#originalURL','not-a-url');await originalPage.click('#originalSave');
 await originalPage.waitForSelector('#toast[data-level="error"]:visible');
 assert.match(await originalPage.innerText('#toast'),/valid HTTPS source URL/);assert.equal(await originalPage.isVisible('#originalReaderForm'),true);
 await originalPage.fill('#originalURL','');
 await originalPage.fill('#originalTitle','Photo persistence test');
 await originalPage.fill('#originalURL','https://example.org/same-source-test');
 let slowImageFetches=0;await originalPage.route('https://example.org/slow-save-photo.png',async route=>{if(route.request().resourceType()==='fetch')slowImageFetches++;await new Promise(resolve=>setTimeout(resolve,6000));await route.abort().catch(()=>{})});
 await originalPage.evaluate(()=>{const el=document.querySelector('#originalText');const d=new DataTransfer();d.setData('text/html','<p>Local save must not wait for a network photo.</p><p><img src="https://example.org/slow-save-photo.png" alt="Slow photo"></p>');el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});
 await originalPage.click('#originalSave');await originalPage.waitForSelector('#articleReader:not([hidden])',{timeout:3000});assert.equal(await originalPage.locator('#articleBody .articleFigure').count(),1);
 assert.equal(slowImageFetches,0,'Linked photos should be displayed by img elements, not fetched for offline caching');
 assert.equal(await originalPage.innerText('#articleBack'),'← Articles');
 await originalPage.click('#articleBack');await originalPage.waitForSelector('#articleCatalog:not([hidden])');await originalPage.click('#quickPaste');await originalPage.locator('#originalDetails').evaluate(el=>el.open=true);await originalPage.fill('#originalTitle','Photo persistence test');await originalPage.fill('#originalURL','https://example.org/same-source-test');

 await originalPage.evaluate(()=>{const el=document.querySelector('#originalText');const d=new DataTransfer();d.setData('text/html','<p>Article&nbsp;&nbsp;with <strong>a</strong> photo.</p><figure><img alt="Test photo" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAAAwCAIAAAAJh2qgAAAAVElEQVR4nO3PAQ0AIRDAsOf96zwduIBktAq2NTPfS/7bAacZrjNcZ7jOcJ3hOsN1husM1xmuM1xnuM5wneE6w3WG6wzXGa4zXGe4znCd4TrDdYbrNnPKAxIJfs8kAAAAAElFTkSuQmCC"><figcaption style="font-size:12px;text-align:center"><em>A small image caption.</em></figcaption></figure><p>Final paragraph.</p>');el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});
 await originalPage.waitForFunction(()=>document.querySelector('#originalText img[data-photo]')?.naturalWidth>0);
 await originalPage.click('#originalSave');await originalPage.waitForSelector('#articleBody .articleFigure img:not([hidden])');assert.equal(await originalPage.locator('#articleBody .articleFigure').count(),1);
 assert.equal(await originalPage.locator('#articleBody .articlePhotoCaption').innerText(),'A small image caption.');
 assert.equal(await originalPage.locator('#articleBody .articlePhotoCaption').evaluate(el=>getComputedStyle(el).fontSize),'12px');
 assert.equal(await originalPage.locator('#articleBody .articlePhotoCaption').evaluate(el=>getComputedStyle(el).textAlign),'center');assert.equal(await originalPage.locator('#articleBody .articlePhotoCaption em').count(),1);
 assert.equal(await originalPage.locator('#articleBody .articleFigure figcaption').count(),0);
 assert.equal(await originalPage.locator('#articleInfoContent .articleSource').first().getAttribute('href'),'https://example.org/same-source-test');
 assert.match(await originalPage.locator('#articleBody .articleParagraph').first().innerText(),/^Article with a photo\.$/);
 await originalPage.reload();await originalPage.waitForSelector('#articleBody .articleFigure img:not([hidden])');assert.equal(await originalPage.locator('#articleBody .articleFigure').count(),1);
 assert.equal(await originalPage.locator('#articleBody .articlePhotoCaption').count(),1);
 await originalPage.click('#articleBack');await originalPage.click('#libraryArticles');await originalPage.click('#quickPaste');await originalPage.locator('#originalDetails').evaluate(el=>el.open=true);
 assert.equal(await originalPage.isChecked('#originalAutoLoad'),false);
 const autoURL='https://example.org/auto-load-experiment';
 let autoRequests=0;
 await originalPage.route(autoURL,route=>{autoRequests++;return route.fulfill({contentType:'text/html',headers:{'Access-Control-Allow-Origin':'*'},body:'<meta property="og:title" content="URL import test"><article><p>This is the original paragraph for the experimental URL loader, with enough text to validate the extracted article.</p><p>Second paragraph is also kept.</p></article>'})});
 await originalPage.check('#originalAutoLoad');originalPage.once('dialog',dialog=>dialog.accept());
 await originalPage.fill('#originalURL',autoURL);await originalPage.locator('#originalURL').press('Tab');
 await originalPage.waitForFunction(()=>document.querySelector('#originalText').textContent.includes('Second paragraph is also kept.'));
 assert.equal(autoRequests,1);assert.equal(await originalPage.inputValue('#originalTitle'),'URL import test');assert.equal(await originalPage.isVisible('#originalReaderForm'),true);
 await originalPage.click('#originalSave');await originalPage.waitForSelector('#articleReader:not([hidden])');
 assert.equal(await originalPage.innerText('#articleBack'),'← Articles');
 await originalPage.click('#articleBack');await originalPage.waitForSelector('#articleCatalog:not([hidden])');await originalPage.click('#quickPaste');await originalPage.locator('#originalDetails').evaluate(el=>el.open=true);
 await originalPage.check('#originalAutoLoad');await originalPage.fill('#originalURL',autoURL);await originalPage.locator('#originalURL').press('Tab');
 await originalPage.waitForFunction(()=>document.querySelector('#toast').textContent.includes('already in your Library'));
 assert.equal(autoRequests,1);
 assert.equal(githubRequests,0);await originalPage.close();console.log('Original Reader: local save, reload, unchanged paragraphs and inert HTML extraction passed');
}finally{await browser.close();server.close()}

async function checkFocusBounds(page,selector){
 const visible=await page.locator(selector).evaluate(button=>{
  const r=button.getBoundingClientRect(),v=window.visualViewport;
  const bottom=v?v.offsetTop+v.height:innerHeight;
  return r.bottom<=bottom-27 && r.top>=0 && button.contains(document.elementFromPoint(r.left+r.width/2,r.bottom-2));
 });
 assert.ok(visible,selector+' must have bottom clearance and a tappable lower edge');
}
