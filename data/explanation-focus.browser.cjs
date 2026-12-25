const {chromium}=require('playwright-core');const fs=require('fs');const http=require('http');const assert=require('assert/strict');
(async()=>{
const server=http.createServer((req,res)=>{const p=req.url.split('?')[0];if(!/^\/(pdf\.html|data\/[\w.-]+\.mjs)$/.test(p)){res.writeHead(404).end();return}try{let s=fs.readFileSync('.'+p,'utf8');if(p==='/pdf.html'){const at=s.lastIndexOf('</script>');s=s.slice(0,at)+'\nwindow.__testReader={inbox:()=>aiInbox,notes:()=>notes,applyResults,openArticleNote};\n'+s.slice(at)}res.setHeader('Content-Type',p.endsWith('.html')?'text/html':'text/javascript');res.end(s)}catch{res.writeHead(404).end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
await page.route('https://cdnjs.cloudflare.com/**',async r=>{const f=r.request().url().split('/').pop();if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(f))return r.abort();await r.fulfill({body:fs.readFileSync(require.resolve('pdfjs-dist/build/'+f)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})});
await page.route('https://api.github.com/**',r=>r.abort());
await page.goto('http://127.0.0.1:'+server.address().port+'/pdf.html');await page.waitForSelector('#libraryScreen:not([hidden])');
await page.click('#libraryArticles');await page.click('#articleImportToggle');assert.equal(await page.locator('#originalReaderForm').isVisible(),true);
await page.click('#originalDemo');await page.click('#originalSave');await page.waitForSelector('#articleReader:not([hidden])');await page.getByRole('button',{name:'Translate paragraph'}).first().click();
await page.waitForFunction(()=>window.__testReader.inbox().length===1);const row=await page.evaluate(()=>window.__testReader.inbox()[0]);assert.equal(row.focus,'translation');
await page.evaluate(id=>window.__testReader.applyResults([{id,en:{meaning:'A lesson'},vi:{meaning:'Bài học',context:'Bản dịch thử nghiệm.'}}]),row.id);
await page.getByRole('button',{name:'Show translation'}).first().click();assert.equal(await page.getByText('Bản dịch thử nghiệm.').isVisible(),true);assert.equal(await page.evaluate(()=>window.__testReader.inbox().length),0);
const item=await page.evaluate(()=>{const x=window.__testReader.notes();const b=Object.keys(x)[0];const k=Object.keys(x[b])[0];return {...x[b][k],book:b,noteKey:k}});
await page.evaluate(x=>window.__testReader.openArticleNote(x),item);await page.click('#queueAI');await page.selectOption('#improveFocus','vietnamese');await page.click('#improveApply');await page.waitForFunction(()=>window.__testReader.inbox().length===1);
const next=await page.evaluate(()=>window.__testReader.inbox()[0]);assert.equal(next.focus,'vietnamese');await page.evaluate(id=>window.__testReader.applyResults([{id,en:{meaning:'Improved'},vi:{meaning:'Bản nghĩa mới'}}]),next.id);
await page.evaluate(x=>window.__testReader.openArticleNote(x),item);await page.click('#queueAI');await page.selectOption('#improveFocus','vietnamese');assert.equal(await page.locator('#improveApply').innerText(),'View saved explanation');await page.click('#improveApply');assert.equal(await page.locator('#notePreview').innerText(),'Bản nghĩa mới');assert.equal(await page.evaluate(()=>window.__testReader.inbox().length),0);
await page.click('#improveOriginal');assert.equal(await page.locator('#notePreview').innerText(),'Bài học');assert.deepEqual(errors,[]);
const rss=await page.evaluate(async()=>{const {parseNewsFeed}=await import('/data/news-feed.mjs');return parseNewsFeed('<rss><channel><item><title>Example</title><link>https://example.org/article</link><pubDate>Wed, 23 Dec 2026 00:00:00 GMT</pubDate></item><item><title>Bad</title><link>javascript:alert(1)</link></item></channel></rss>','https://example.org/rss')});assert.equal(rss.length,1);
console.log('Mobile Chromium: original default, paragraph queue/import/display, focused variant save/reuse, original unchanged, RSS safety passed.');
}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
