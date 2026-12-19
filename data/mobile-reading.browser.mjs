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
  await page.setInputFiles('#file',{name:'fixture.pdf',mimeType:'application/pdf',buffer:fixture()})
  const root=mode==='scroll'?'.scrollSlot[data-page="1"] .scrollPage':'#page'
  await page.waitForSelector(root+' .textLayer span')
  await page.waitForTimeout(350)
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
  const selected=await page.evaluate(()=>{
   const body=document.querySelector('#flowText'),text=body.firstChild
   const range=document.createRange()
   range.setStart(text,0);range.setEnd(text,7)
   const sel=getSelection();sel.removeAllRanges();sel.addRange(range)
   return [body.scrollWidth<=body.clientWidth,sel.toString()]
  })
  assert.deepEqual(selected,[true,'Reading'])
  await page.waitForSelector('#quickNote',{state:'visible'})
  await page.click('#quickNote')
  await page.fill('#meaning','Sample note')
  await page.click('#save')
  await page.waitForSelector('#flowText mark')
  await page.click('#flowExit')
  await page.waitForSelector(root+' .highlight')
  await page.click('#compactSettings')
  await page.click('#openFlow')
  await page.click('#flowNext')
  await page.waitForFunction(()=>document.querySelector('#flowText').textContent.includes('sample 1'))
  await page.click('#flowNext')
  await page.waitForSelector('#flowView[hidden]',{state:'attached'})
  console.log(mode,'Reader Mode, note mapping, page turn and empty page fallback passed')
  await page.close()
 }
}finally{await browser.close();server.close()}
