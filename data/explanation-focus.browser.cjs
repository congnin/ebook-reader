const {chromium}=require('playwright-core');const fs=require('fs');const http=require('http');const assert=require('assert/strict');
(async()=>{
const server=http.createServer((req,res)=>{const p=req.url.split('?')[0];if(!/^\/(pdf\.html|data\/[\w.-]+\.mjs)$/.test(p)){res.writeHead(404).end();return}try{let s=fs.readFileSync('.'+p,'utf8');if(p==='/pdf.html'){const at=s.lastIndexOf('</script>');s=s.slice(0,at)+'\nwindow.__testReader={inbox:()=>aiInbox,notes:()=>notes,articlePdfReady:()=>!openingBook&&Object.values(readingHistory).some(h=>h.articlePdfDate),applyResults,openArticleNote};\n'+s.slice(at)}res.setHeader('Content-Type',p.endsWith('.html')?'text/html':'text/javascript');res.end(s)}catch{res.writeHead(404).end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
await page.route('https://cdnjs.cloudflare.com/**',async r=>{const f=r.request().url().split('/').pop();if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(f))return r.abort();await r.fulfill({body:fs.readFileSync(require.resolve('pdfjs-dist/build/'+f)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})});
await page.route('https://api.github.com/**',r=>r.abort());
await page.goto('http://127.0.0.1:'+server.address().port+'/pdf.html');await page.waitForSelector('#libraryScreen:not([hidden])');
await page.click('#libraryArticles');await page.click('#articlePdfStorage');assert.equal(await page.locator('#pdfCloudCheck').isVisible(),true);assert.equal(await page.locator('#realtimeSettings').getAttribute('open'),null);await page.click('#syncCenterClose');await page.click('#articleImportToggle');assert.equal(await page.locator('#originalReaderForm').isVisible(),false);await page.click('#originalReaderToggle');assert.equal(await page.locator('#originalReaderForm').isVisible(),true);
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
await page.click('#close');await page.click('#articleBack');
assert.equal(await page.locator('#articleChoices').isVisible(),false);
let loads=0,apiPosts=0;
await page.route('https://api.github.com/**',r=>{if(r.request().method()==='POST')apiPosts++;return r.abort()});
const passage='This is an intentionally original and sufficiently long fixture paragraph for testing preserved English text in the reading interface.';
await page.route('https://example.org/permitted',r=>{loads++;return r.fulfill({contentType:'text/html',headers:{'Access-Control-Allow-Origin':'*'},body:'<meta property="og:title" content="Original fixture"><meta name="author" content="Example author"><meta property="article:published_time" content="2026-12-26"><article><p>'+passage+'</p><figure><img src="https://example.org/preview.png"><figcaption>Source caption</figcaption></figure></article>'})});
await page.route('https://example.org/preview.png',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=','base64')}));
await page.route('https://example.org/blocked',r=>r.fulfill({status:403,headers:{'Access-Control-Allow-Origin':'*'},body:'Forbidden'}));
await page.route('https://example.org/paywall',r=>r.fulfill({contentType:'text/html',headers:{'Access-Control-Allow-Origin':'*'},body:'<meta property="og:title" content="Restricted fixture"><script type="application/ld+json">{"isAccessibleForFree":false}</script><article><p>'+passage+'</p></article>'}));
page.on('dialog',d=>d.accept());
const read=async url=>{await page.fill('#articleQuickURL',url);await page.click('#articleQuickRead')};
await read('https://example.org/permitted');await page.waitForSelector('#articleReader:not([hidden])');assert.equal(await page.locator('#articleBody .articleParagraph').innerText(),passage);assert.equal(await page.locator('#articleBody figure').count(),1);assert.equal(loads,1);
await page.click('#articleBack');await read('https://example.org/permitted');await page.waitForSelector('#articleReader:not([hidden])');assert.equal(loads,1);await page.click('#articleBack');
for(const url of ['https://example.org/blocked','https://example.org/paywall']){await read(url);await page.waitForSelector('#articleQuickFallback:not([hidden])');assert.equal(await page.locator('#articleQuickSource').getAttribute('href'),url);assert.equal(await page.locator('#articleReader').isVisible(),false)}
assert.equal(apiPosts,0);assert.deepEqual(errors,[]);
// Article PDF uses the exact same reader and remains in the Article shelf.
const content='BT /F1 16 Tf 50 700 Td (An original PDF article for testing.) Tj ET';
const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream'];
let pdf='%PDF-1.4\n',xref='0000000000 65535 f \n';objs.forEach((obj,i)=>{xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'});const offset=pdf.length;pdf+='xref\n0 6\n'+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF';
const picker=page.waitForEvent('filechooser');await page.click('#articlePdfImport');await (await picker).setFiles({name:'Article fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf)});
await page.waitForSelector('#page .textLayer span');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Saved'));
await page.waitForFunction(()=>window.__testReader.articlePdfReady());await page.click(await page.locator('#compactLibrary').isVisible()?'#compactLibrary':'#libraryBtn');await page.waitForSelector('#libraryScreen:not([hidden])');await page.click('#libraryArticles');await page.waitForSelector('#articlePdfList button');assert.match(await page.locator('#articlePdfList button').first().innerText(),/Article fixture/);
console.log('Mobile Chromium: original default, paragraph queue/import/display, focused variant save/reuse, original unchanged, RSS safety, quick import, duplicate prevention, blocked and paywall fallback passed.');
}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
