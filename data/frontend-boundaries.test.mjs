import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeToolbarMode,toolbarCycle,renderToolbar,renderReaderTheme,renderReaderSettings,pdfToolbarOffset,setReadingTitle,updateArticleViewport} from '../ui/reader-chrome.mjs';
import {ARTICLE_ROOT,validateArticleIndex,validateArticle,safeArticleURL,pasteSource,raster} from './article-validation.mjs';
const nodes=new Map();
function node(id){if(!nodes.has(id)){const attrs=new Map(),classes=new Set(),style=new Map();nodes.set(id,{dataset:{},attrs,classes,style:{setProperty:(k,v)=>style.set(k,v),getPropertyValue:k=>style.get(k)},classList:{toggle:(k,v)=>v?classes.add(k):classes.delete(k),contains:k=>classes.has(k)},setAttribute:(k,v)=>attrs.set(k,v),getBoundingClientRect:()=>({height:50,bottom:23})})}return nodes.get(id)}
const doc={body:node('body'),getElementById:node,querySelector:node};
for(const [input,expected] of [['min','sticky'],['max','full'],['sticky','sticky'],['hide','hide'],['compact','compact'],['full','full'],[null,'sticky'],['constructor','sticky']])assert.equal(normalizeToolbarMode(input),expected);
for(const mode of Object.keys(toolbarCycle)){renderToolbar(doc,mode);assert.equal(doc.body.dataset.toolbar,mode);assert.equal(node('articleToolbarMode').value,mode);assert.equal(node('toolbarToggle').title,node('articleToolbarToggle').attrs.get('aria-label'))
 for(const id of ['toolbarToggle','articleToolbarToggle']){
  assert.equal(node(id).textContent,mode==='hide'?'Show tools':'Focus');
  assert.equal(node(id).attrs.get('aria-pressed'),String(mode==='hide'));
 }
}
assert.equal(pdfToolbarOffset(doc,'hide'),0);assert.equal(pdfToolbarOffset(doc,'compact'),23);assert.equal(pdfToolbarOffset(doc,'sticky'),50);
renderReaderTheme(doc,'dark');assert.equal(doc.body.dataset.readerTheme,'dark');assert.equal(node('articleScreen').dataset.theme,'dark');
renderReaderSettings(doc,'scroll',{quickAdd:true,highlights:false,swipe:true,zoom:2},'sticky');assert.ok(doc.body.classes.has('scroll-reader'));assert.ok(node('swipeSetting').disabled);assert.ok(node('page').classes.has('zoomed'));assert.equal(node('toggleHighlights').attrs.get('aria-pressed'),'false');
renderReaderSettings(doc,'page',{quickAdd:false,highlights:true,swipe:false,zoom:1},'full');assert.ok(!doc.body.classes.has('scroll-reader'));assert.ok(!node('swipeSetting').disabled);assert.ok(!node('page').classes.has('zoomed'));
setReadingTitle(doc,'articleReadingTitle','  A title  ');assert.equal(node('articleReadingTitle').textContent,'A title');assert.equal(node('articleReadingTitle').attrs.get('aria-label'),'Currently reading: A title');setReadingTitle(doc,'articleReadingTitle','',false);assert.ok(node('articleReadingTitle').hidden);
node('articleScreen').classList.toggle('article-reading',true);updateArticleViewport(doc,{visualViewport:{scale:1,offsetTop:35.2}});assert.equal(node('articleScreen').style.getPropertyValue('--visible-article-top'),'36px');updateArticleViewport(doc,{visualViewport:{scale:2,offsetTop:42}});assert.equal(node('articleScreen').style.getPropertyValue('--visible-article-top'),'0px');
const a={id:'sample',schema_version:1,category:'other',kind:'original',title:{en:'Sample'},created_at:'2026-12-31',source:{name:'Test',language:'en'},blocks:[{id:'p1',type:'paragraph',en:'Sample text'}]};
const entry={...a,path:ARTICLE_ROOT+'/other/sample/article.json'};
assert.equal(validateArticle(a,entry),a);assert.deepEqual(validateArticleIndex({schema_version:1,articles:[entry]}),[entry]);assert.throws(()=>validateArticleIndex({schema_version:1,articles:[entry,entry]}));assert.throws(()=>validateArticle({...a,blocks:[...a.blocks,...a.blocks]},entry));assert.throws(()=>validateArticle({...a,source:{...a.source,url:'javascript:alert(1)'}},entry));
assert.equal(safeArticleURL('http://example.org'),null);assert.equal(pasteSource('https://127.0.0.1/a'),null);assert.equal(pasteSource('/photo.png','https://example.org/page'),'https://example.org/photo.png');assert.ok(raster(new Blob(['x'],{type:'image/png'})));
const html=readFileSync(new URL('../pdf.html',import.meta.url),'utf8');
assert.match(html,/<link rel="stylesheet" href="\.\/reader\.css\?v=27">/);assert.match(html,/<script type="module" src="\.\/reader-app\.mjs\?v=37"><\/script>/);
assert.ok(!html.includes('<style>'));assert.ok(!html.includes('<script type="module">'));
assert.ok(readFileSync(new URL('../reader.css',import.meta.url),'utf8').includes('#articleScreen.article-reading .articleTop{padding-inline:12px 84px}'));
console.log('Frontend boundaries: presentation, schema validation, URL policy and entry assets passed');

const app=readFileSync(new URL('../reader-app.mjs',import.meta.url),'utf8');
assert.match(app,/import \{createArticleEditor\} from '\.\/ui\/article-editor\.mjs\?v=2'/);
assert.ok(!app.includes('new Editor('));
assert.ok(!app.includes('editor.state.doc'));

assert.match(app,/import \{createPdfReader\} from '\.\/ui\/pdf-reader\.mjs\?v=1'/);
assert.ok(!app.includes('function renderContinuous('));
assert.ok(!app.includes('function ensureScrollPage('));
assert.ok(!app.includes('let scrollToken='));

assert.match(app,/import \{createArticleReader,restoreRich\} from '\.\/ui\/article-reader\.mjs\?v=4'/);
assert.ok(!app.includes('function loadArticleImage('));
assert.ok(!app.includes('let articleImageErrorToken='));
assert.ok(!app.includes('function articleViewportTop('));

assert.match(app,/import \{createVocabulary\} from '\.\/ui\/vocabulary\.mjs\?v=4'/);
assert.ok(!app.includes('function buildVocabGroups('));
assert.ok(!app.includes('function collectVocabDeletion('));
assert.ok(!app.includes('const vocabChapterCache='));
assert.ok(!app.includes('let vocabTracker='));

assert.match(app,/from '\.\/data\/app-state\.mjs\?v=1'/);
for(const view of ['pdf','article','vocabulary'])assert.ok(app.includes('state:controllerState.'+view));
assert.ok(app.includes('initializeLearningState(initialMetadata)'));
assert.equal([...app.matchAll(/commitLearningMetadata\(metadataRepository,/g)].length,4);
assert.ok(!/\b(?:notes|aiInbox|readingHistory|cloudState|pageNum|fileId|openingBook|rendering|articleActive|articleMode|selectionDraft|githubBusy|cloudApplying|cloudRunning|metadataSuspended|reviewBusy)\s*=(?!=|>)/.test(app));

assert.match(app,/import \{createNavigation\} from '\.\/ui\/navigation\.mjs\?v=1'/);
assert.match(app,/from '\.\/ui\/dom\.mjs\?v=1'/);
assert.ok(!app.includes('function navBackAction('));
assert.ok(!app.includes('new MutationObserver(navSchedule)'));
assert.ok(!readFileSync(new URL('../ui/vocabulary.mjs',import.meta.url),'utf8').includes('export function addVocabText'));

for(const id of ['libraryVocabulary','libraryLearning','libraryReview','libraryInbox','libraryTools','librarySyncCenter','libraryBackup','shelfResume'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id+' unique');
assert.ok(html.indexOf('id="shelfResume"')<html.indexOf('id="libraryTabs"'),'continue reading precedes shelf filters');
assert.ok(app.includes("$('libraryVocabulary').onclick=showVocabulary"));

assert.ok(html.indexOf('id="quickModeSetting"')<html.indexOf('id="autoCloud"'));
assert.match(html,/<details class="readerDataTools"><summary>Data &amp; sync<\/summary>/);
