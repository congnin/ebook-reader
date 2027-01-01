const {chromium}=require('playwright-core');const fs=require('fs');const http=require('http');const assert=require('assert/strict');
(async()=>{
const server=http.createServer((req,res)=>{const p=req.url.split('?')[0];if(!/^\/(pdf\.html|reader\.css|reader-app\.mjs|(?:data|ui)\/[\w.-]+\.mjs)$/.test(p)){res.writeHead(404).end();return}try{let s=fs.readFileSync('.'+p,'utf8');if(p==='/reader-app.mjs'){s=s+'\nwindow.__testReader={checkPrivate:async()=>{githubToken="fixture";githubVerified=true;try{const a=structuredClone(articleActive);await publishOriginal(a);const rows=[];await pullOriginals(new Map([[privateDraftRoot+a.id+".json","fixture"]]),new Map(),rows,{});return rows[0]}finally{githubToken="";githubVerified=false}},inbox:()=>aiInbox,notes:()=>notes,articlePdfReady:()=>!openingBook&&Object.values(readingHistory).some(h=>h.articlePdfDate),applyResults,openArticleNote};\n'}res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.css')?'text/css; charset=utf-8':'text/javascript');res.end(s)}catch{res.writeHead(404).end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:390,height:780},isMobile:true,hasTouch:true});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
await page.route('https://cdnjs.cloudflare.com/**',async r=>{const f=r.request().url().split('/').pop();if(!['pdf.min.mjs','pdf.worker.min.mjs'].includes(f))return r.abort();await r.fulfill({body:fs.readFileSync(require.resolve('pdfjs-dist/build/'+f)),contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}})});
await page.route('https://api.github.com/**',r=>r.abort());
await page.goto('http://127.0.0.1:'+server.address().port+'/pdf.html');await page.waitForSelector('#libraryScreen:not([hidden])');
// A separate fresh reader keeps the article and vocabulary fixtures isolated.
const mobile=await browser.newPage({viewport:{width:375,height:740},isMobile:true,hasTouch:true});
mobile.setDefaultTimeout(6000);
mobile.on('pageerror',e=>errors.push(e.message));
await mobile.route('https://cdnjs.cloudflare.com/**',r=>r.fulfill({body:'export const GlobalWorkerOptions={}',contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}}));
const requests=[];
await mobile.route('https://api.dictionaryapi.dev/**',r=>{
 requests.push(r.request().url().split('/').pop());
 if(requests.at(-1)==='reader')return r.abort();
 return r.fulfill({json:[{meanings:[{definitions:[{definition:'Test definition'}]}]}],headers:{'Access-Control-Allow-Origin':'*'}})
});
await mobile.goto(page.url());
await mobile.tap('#libraryArticles');await mobile.tap('#quickPaste');
await mobile.fill('#originalText','An unfamiliar reader makes a discovery. '+('Reading is a useful habit. '.repeat(20)));
assert.equal(await mobile.isVisible('#originalPermission'),false);await mobile.tap('#originalSave');
const tapWord=async word=>{
 const point=await mobile.locator('.articleParagraph').first().evaluate((el,w)=>{
 const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
 while(walk.nextNode()){
 const n=walk.currentNode,i=n.data.indexOf(w);if(i<0)continue;
 const range=new Range();range.setStart(n,i);range.setEnd(n,i+w.length);
 const b=range.getClientRects()[0];return [b.x+b.width/2,b.y+b.height/2]
 }
 },word);
 await mobile.touchscreen.tap(...point);await mobile.waitForSelector('#panel');
 assert.equal(await mobile.innerText('#phrase'),word)
};
await mobile.waitForSelector('.articleParagraph');await mobile.waitForTimeout(300);
await tapWord('unfamiliar');assert.equal(await mobile.innerText('#lookupContext mark'),'unfamiliar');
await mobile.tap('#saveWord');await mobile.waitForSelector('.articleNoteMark');
await mobile.tap('.articleNoteMark');assert.match(await mobile.innerText('#notePreview'),/chưa quen/);
await mobile.tap('#close');await mobile.waitForTimeout(250);
await tapWord('reader');await mobile.waitForSelector('#dictionaryMeaning button');await mobile.tap('#close');await mobile.waitForTimeout(250);
for(let i=0;i<2;i++){
 await tapWord('discovery');await mobile.waitForSelector('#saveWord');assert.match(await mobile.innerText('#dictionaryMeaning'),/Test definition/);
 await mobile.tap('#close');await mobile.waitForTimeout(250)
}
assert.deepEqual(requests,['reader','discovery']);
assert.equal(await mobile.evaluate(()=>window.__testReader.inbox().length),0);
await mobile.reload();await mobile.waitForSelector('.articleNoteMark');
// Simulate browser chrome obscuring the top of the layout viewport.
const toolbarCheck=await mobile.evaluate(()=>{
 const root=document.querySelector('#articleScreen'),mode=root.dataset.toolbar,v=window.visualViewport;
 const top=id=>document.getElementById(id).getBoundingClientRect().top;
 const result=[];
 try{
  root.scrollTop=0;
  Object.defineProperty(v,'offsetTop',{configurable:true,value:36});
  v.dispatchEvent(new Event('scroll'));
  for(const key of ['sticky','full','compact','hide']){
   root.dataset.toolbar=key;
   result.push(top('articleToolbarToggle')>=36);
   if(key!=='hide')result.push(top('articleReadingTitle')>=36,top('articleBack')>=36);
   else result.push(!document.querySelector('.articleTop').getClientRects().length)
  }
  delete v.offsetTop;v.dispatchEvent(new Event('resize'));
  result.push(top('articleToolbarToggle')<36)
 }finally{delete v.offsetTop;root.dataset.toolbar=mode;v.dispatchEvent(new Event('resize'))}
 return result
});
assert.ok(toolbarCheck.every(Boolean),JSON.stringify(toolbarCheck));
console.log('Mobile article toolbar viewport inset passed');
await mobile.click('#articleBack');
if(!await mobile.isVisible('#quickPaste'))await mobile.click('#libraryArticles');
await mobile.click('#quickPaste');
const pngBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=','base64');
const photoURL='https://example.org/photo.png';let imageRequests=0,photoPrefetches=0;
await mobile.route(photoURL,r=>{if(r.request().resourceType()==='image')imageRequests++;else photoPrefetches++;return r.fulfill({body:pngBytes,contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'}})});
await mobile.locator('#originalText').evaluate(el=>{
 const data=new DataTransfer();
 data.setData('text/html','<h1>Title</h1><p><strong>Before</strong> <em>the</em> <a href="https://example.org/story">picture.</a></p><figure><img src="https://example.org/photo.png"><figcaption>Original photo</figcaption></figure><p>After the picture.</p>');
 el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
});
await mobile.waitForSelector('#originalText img[data-photo]');
assert.equal(await mobile.innerText('#originalText h1'),'Title');
assert.equal(await mobile.innerText('#originalText strong'),'Before');
assert.equal(await mobile.isVisible('#originalPermission'),false);await mobile.click('#originalSave');
await mobile.waitForSelector('.articleFigure img:not([hidden])');
assert.equal(await mobile.locator('.articleFigure img').getAttribute('src'),photoURL);
assert.ok(imageRequests>0);assert.equal(photoPrefetches,0);
const blockPhoto=r=>r.abort();
await mobile.route(photoURL,blockPhoto);
await mobile.reload();
await mobile.waitForFunction(()=>{const p=document.querySelector('.articleFigure .articleImageMissing');return p&&!p.hidden&&p.textContent.includes('Retry image')});
assert.equal(await mobile.isVisible('.articleFigure img'),false);
assert.equal(await mobile.locator('.articleFigure .articleImageMissing a').first().getAttribute('href'),photoURL);
assert.equal(await mobile.innerText('.articleParagraph strong'),'Before');
assert.equal(await mobile.innerText('.articleParagraph em'),'the');
assert.equal(await mobile.getAttribute('.articleParagraph a','href'),'https://example.org/story');
assert.equal(await mobile.innerText('#articleBody h1.articleSelectable'),'Title');
assert.equal(await mobile.locator('#articleBody .articleHeading').count(),0);
assert.deepEqual(await mobile.locator('.articleParagraph,.articleFigure').evaluateAll(nodes=>nodes.map(n=>n.matches('figure')?'photo':n.textContent.trim())),['Before the picture.','photo','Original photo','After the picture.']);
assert.equal(await mobile.locator('.articlePhotoCaption').innerText(),'Original photo');
assert.equal(await mobile.locator('.articleFigure figcaption').count(),0);
await mobile.unroute(photoURL,blockPhoto);
await mobile.getByRole('button',{name:'Retry image',exact:true}).click();
await mobile.waitForSelector('.articleFigure img:not([hidden])');
assert.equal(await mobile.locator('.articleFigure img').getAttribute('src'),photoURL);
assert.equal(photoPrefetches,0);
console.log('Linked image placement, captions, offline fallback and retry passed');
let transfer;
await mobile.route('https://api.github.com/**',r=>{
 if(r.request().method()==='PUT')transfer=r.request().postDataJSON().content;
 return r.fulfill({json:{encoding:'base64',content:transfer},headers:{'Access-Control-Allow-Origin':'*'}})
});
const imported=await mobile.evaluate(()=>window.__testReader.checkPrivate());
assert.equal(imported.blocks.find(b=>b.image).image.url,'https://example.org/photo.png');
assert.equal(imported.blocks.some(b=>b.image&&'localBlob' in b.image),false);
assert.equal(imported.blocks[1].runs[0].marks[0],'bold');
console.log('Mock private sync round trip preserved formatting and URLs without file bytes');
await mobile.close();
console.log('Article lookup, local save, reload, failed request and caching passed');
await page.click('#libraryArticles');
const openArticleOptions=async()=>{if(!await page.isVisible('#articleChoices'))await page.click('#articleImportToggle');await page.waitForSelector('#articleChoices:not([hidden])')};
assert.equal(await page.isVisible('#articleChoices'),false);await openArticleOptions();await page.click('#articlePdfStorage');assert.equal(await page.locator('#pdfCloudCheck').isVisible(),true);assert.equal(await page.locator('#realtimeSettings').getAttribute('open'),null);await page.click('#syncCenterClose');await openArticleOptions();assert.equal(await page.locator('#originalReaderForm').isVisible(),false);await page.click('#originalReaderToggle');assert.equal(await page.locator('#originalReaderForm').isVisible(),true);
await page.click('#originalDemo');await page.click('#originalSave');await page.waitForSelector('#articleReader:not([hidden])');await page.locator('.articleParagraph.paragraphToggle').first().dblclick();
assert.equal(await page.evaluate(()=>window.__testReader.inbox().length),0);
await page.getByRole('button',{name:'Request translation'}).first().click();
await page.waitForFunction(()=>window.__testReader.inbox().length===1);const row=await page.evaluate(()=>window.__testReader.inbox()[0]);assert.equal(row.focus,'translation');
await page.evaluate(id=>window.__testReader.applyResults([{id,en:{meaning:'A lesson'},vi:{meaning:'Bài học',context:'Bản dịch thử nghiệm.'}}]),row.id);
await page.locator('.articleParagraph.paragraphToggle').first().dblclick();assert.equal(await page.getByText('Bản dịch thử nghiệm.').isVisible(),true);assert.equal(await page.evaluate(()=>window.__testReader.inbox().length),0);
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
const read=async url=>{await openArticleOptions();await page.fill('#articleQuickURL',url);await page.click('#articleQuickRead')};
await read('https://example.org/permitted');await page.waitForSelector('#articleReader:not([hidden])');assert.equal(await page.locator('#articleBody .articleParagraph').innerText(),passage);assert.equal(await page.locator('#articleBody figure').count(),1);assert.equal(loads,1);
await page.click('#articleBack');await read('https://example.org/permitted');await page.waitForSelector('#articleReader:not([hidden])');assert.equal(loads,1);await page.click('#articleBack');
for(const url of ['https://example.org/blocked','https://example.org/paywall']){await read(url);await page.waitForSelector('#articleQuickFallback:not([hidden])');assert.equal(await page.locator('#articleQuickSource').getAttribute('href'),url);assert.equal(await page.locator('#articleReader').isVisible(),false)}
assert.equal(apiPosts,0);assert.deepEqual(errors,[]);
// Article PDF uses the exact same reader and remains in the Article shelf.
const content='BT /F1 16 Tf 50 700 Td (An original PDF article for testing.) Tj ET';
const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream'];
let pdf='%PDF-1.4\n',xref='0000000000 65535 f \n';objs.forEach((obj,i)=>{xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'});const offset=pdf.length;pdf+='xref\n0 6\n'+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF';
await openArticleOptions();const picker=page.waitForEvent('filechooser');await page.click('#articlePdfImport');await (await picker).setFiles({name:'Article fixture.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf)});
await page.waitForSelector('#page .textLayer span');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Saved'));
await page.waitForFunction(()=>window.__testReader.articlePdfReady());await page.click(await page.locator('#compactLibrary').isVisible()?'#compactLibrary':'#libraryBtn');await page.waitForSelector('#libraryScreen:not([hidden])');await page.click('#libraryArticles');await page.waitForSelector('#articlePdfList button');assert.match(await page.locator('#articlePdfList button').first().innerText(),/Article fixture/);
console.log('Mobile Chromium: original default, paragraph queue/import/display, focused variant save/reuse, original unchanged, RSS safety, quick import, duplicate prevention, blocked and paywall fallback passed.');
}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
