import {validFocus,saveFocusedResult} from './explanation-focus.mjs?v=1';
// Data contracts and pure transformations. No DOM, app state, GitHub requests or schema migration.
function resolveNoteKey(item,all={}){
 if(isArticleBook(item.book))return item.noteKey||articleNoteKey(item.anchor,item.phrase);
 const legacy=item.page+':'+item.phrase;
 if(item.noteKey)return item.noteKey;
 const first=item.rects?.[0];
 for(const [key,n] of Object.entries(all)){
  if(n?.page!==item.page||n.phrase!==item.phrase)continue;
  const r=n.rects?.[0];
  if(first&&r&&Math.abs(first.x-r.x)<.008&&Math.abs(first.y-r.y)<.008)return key;
  if(!first&&(key===legacy||n.context===item.context))return key;
  if(first&&!r&&key===legacy&&n.context===item.context)return key;
 }
 if(!first)return legacy;
 return legacy+'@'+Math.round(first.x*10000)+':'+Math.round(first.y*10000)
}
const normalizeWord=x=>String(x||'').normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g,' ').trim();

function hasBilingual(note){return !!(note?.en?.meaning&&note?.vi?.meaning)}

function validResult(result){return typeof result?.id==='string'&&((typeof result.en?.meaning==='string'&&result.en.meaning.trim()&&typeof result.vi?.meaning==='string'&&result.vi.meaning.trim())||(typeof result.meaning==='string'&&result.meaning.trim()))}
function decodeResultFile(file){if(!file||file.encoding!=='base64'||typeof file.content!=='string')throw Error('Unexpected result file encoding');const bytes=Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0));const parsed=JSON.parse(new TextDecoder().decode(bytes));if(!Array.isArray(parsed.results))throw Error('Expected results array');return parsed.results.filter(validResult)}

const emptyCloud=()=>({version:1,records:{},conflicts:{}});
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const safeKey=x=>typeof x==='string'&&x.length>0&&x.length<12000&&!['__proto__','prototype','constructor'].includes(x);
const canonical=x=>JSON.stringify(x,(_k,v)=>plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const equalCloud=(a,b)=>canonical(a)===canonical(b);
const idKey=(...parts)=>JSON.stringify(parts);
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);

function validateCloud(data){
 if(!plain(data)||data.version!==1||!plain(data.records)||!plain(data.conflicts))throw Error('Unsupported cloud state format');
 for(const [key,r] of Object.entries(data.records)){
  let p;try{p=JSON.parse(key)}catch{throw Error('Invalid cloud record key')}
  if(!Array.isArray(p)||!p.every(safeKey)||!['note','inbox','progress'].includes(p[0])||p.length!==(p[0]==='note'?3:2)||!plain(r)||!safeKey(r.rev)||!Number.isFinite(r.at)||r.at<0||!Array.isArray(r.ancestors)||r.ancestors.length>24||!r.ancestors.every(safeKey))throw Error('Invalid cloud record');
  if(r.value===null)continue;const v=r.value;
  if(!plain(v))throw Error('Invalid cloud value');
  if(p[0]==='note'&&isArticleBook(p[1])){if(!validArticleNoteAnchor(v.anchor)||!safeKey(v.phrase)||v.phrase.length!==v.anchor.end-v.anchor.start||typeof v.articleTitle!=='string'||p[2]!==articleNoteKey(v.anchor,v.phrase))throw Error('Invalid article note record');continue}
  if(p[0]==='note'&&((typeof v.phrase!=='string'||!v.phrase.length)||!Number.isInteger(v.page)||v.page<1||!Array.isArray(v.rects)||!v.rects.every(q=>plain(q)&&['x','y','w','h'].every(k=>Number.isFinite(q[k])))||!(p[2]===v.page+':'+v.phrase||p[2].startsWith(v.page+':'+v.phrase+'@'))))throw Error('Invalid note record');
  if(p[0]==='inbox'&&isArticleBook(v.book)){if(v.id!==p[1]||!validArticleNoteAnchor(v.anchor)||!safeKey(v.phrase)||v.phrase.length!==v.anchor.end-v.anchor.start||v.noteKey!==articleNoteKey(v.anchor,v.phrase)||typeof v.articleTitle!=='string')throw Error('Invalid article inbox record');continue}
  if(p[0]==='inbox'&&(v.id!==p[1]||!safeKey(v.book)||typeof v.phrase!=='string'||!v.phrase.length||!Number.isInteger(v.page)||v.page<1))throw Error('Invalid inbox record');
  if(p[0]==='progress'&&((v.trashAt!==undefined&&(!Number.isSafeInteger(v.trashAt)||v.trashAt<1||typeof v.trashed!=='boolean'))||(v.trashed!==undefined&&!v.trashAt)||(v.renamedAt!==undefined&&!Number.isFinite(v.renamedAt))||(v.sha256!==undefined&&!/^[a-f0-9]{64}$/.test(v.sha256))||(v.articlePdfDate!==undefined&&!/^\d{4}-\d{2}-\d{2}$/.test(v.articlePdfDate))||(v.cloudPdfAt!==undefined&&(!Number.isSafeInteger(v.cloudPdfAt)||v.cloudPdfAt<1||typeof v.cloudPdf!=='boolean'))||!Number.isInteger(v.page)||v.page<1||!Number.isInteger(v.total)||v.total<v.page||typeof v.name!=='string'||!Number.isFinite(v.progressAt)))throw Error('Invalid reading position');
 }
 return data
}

function mergeCloudRecords(a,b,newRevision){
 const records={},conflicts={...a.conflicts,...b.conflicts};
 for(const key of new Set([...Object.keys(a.records),...Object.keys(b.records)])){
  const x=a.records[key],y=b.records[key];if(!x||!y){records[key]=x||y;continue}
  // Revisions identify immutable values. Ancestry may expand on merge, but value/time cannot change.
  if(x.rev===y.rev&&(!equalCloud(x.value,y.value)||x.at!==y.at))throw Error('Cloud revision collision. Export a backup before retrying.');
  if(JSON.parse(key)[0]==='progress'&&x.value&&y.value){
   const aHash=x.value.sha256,bHash=y.value.sha256;
   if(aHash&&bHash&&aHash!==bHash)throw Error('PDF fingerprint conflict: '+x.value.name);
   // Merge independent title changes without rolling back newer reading progress.
   const chosen=x.ancestors.includes(y.rev)?x:y.ancestors.includes(x.rev)?y:x.at>y.at||(x.at===y.at&&x.rev>y.rev)?x:y;
   const label=(x.value.renamedAt||0)>(y.value.renamedAt||0)?x.value:y.value;
   const value={...chosen.value};
   // A page turn on another device must not undo a move to Trash or a restore.
   const tx=x.value.trashAt||0,ty=y.value.trashAt||0;
   const visibility=tx===ty?(x.rev>y.rev?x:y):(tx>ty?x:y);
   if(visibility.value.trashAt){value.trashAt=visibility.value.trashAt;value.trashed=visibility.value.trashed}
   if(aHash||bHash)value.sha256=aHash||bHash;
   const articleDate=x.value.articlePdfDate||y.value.articlePdfDate;if(articleDate)value.articlePdfDate=articleDate;
   const pdfMeta=(x.value.cloudPdfAt||0)>(y.value.cloudPdfAt||0)?x.value:y.value;if(pdfMeta.cloudPdfAt){value.cloudPdfAt=pdfMeta.cloudPdfAt;value.cloudPdf=pdfMeta.cloudPdf}
   if(label.renamedAt){value.name=label.name;value.renamedAt=label.renamedAt}
   if(!equalCloud(value,chosen.value)){
    records[key]={...chosen,value,rev:newRevision(),ancestors:[...new Set([x.rev,y.rev,...chosen.ancestors])].slice(0,24)};continue
   }
  }
  if(x.rev===y.rev){records[key]=equalCloud(x.ancestors,y.ancestors)?x:{...x,ancestors:[...new Set([...x.ancestors,...y.ancestors])].sort().slice(0,24)};continue}
  if(x.ancestors.includes(y.rev)){records[key]=x;continue}
  if(y.ancestors.includes(x.rev)){records[key]=y;continue}
  // A concurrent page turn must not restore a deleted book. Explicit re-import descends from the deletion.
  const deleted=JSON.parse(key)[0]==='progress'&&(x.value===null)!==(y.value===null);
  const winner=deleted?(x.value===null?x:y):(x.at>y.at||(x.at===y.at&&x.rev>y.rev)?x:y),loser=winner===x?y:x;
  if(!equalCloud(x.value,y.value)&&JSON.parse(key)[0]==='note'){
   const conflictKey=idKey(key,...[x.rev,y.rev].sort());if(!Object.hasOwn(conflicts,conflictKey))conflicts[conflictKey]={recordKey:key,kept:winner,other:loser}
  }
  // A merged record acknowledges both branches; deterministic across devices.
  records[key]={...winner,ancestors:[...new Set([loser.rev,...winner.ancestors,...loser.ancestors])].slice(0,24)}
 }
 return {version:1,records,conflicts}
}
function encodeCloud(data){const bytes=new TextEncoder().encode(JSON.stringify(data));if(bytes.length>700000)throw Error('Cloud backup exceeds 700 KB. Export backup before further changes.');let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str)}
function decodeCloud(file){if(file?.encoding!=='base64'||typeof file.content!=='string')throw Error('Cannot decode cloud backup');return validateCloud(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))))}

function isArticleBook(book){return typeof book==='string'&&/^article:[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}$/.test(book)}
function articleBook(id){return 'article:'+id}
function validArticleNoteAnchor(a){return !!a&&typeof a.blockId==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}$/.test(a.blockId)&&['en','vi'].includes(a.language)&&Number.isSafeInteger(a.start)&&Number.isSafeInteger(a.end)&&a.start>=0&&a.end>a.start&&a.end-a.start<=2000}
function articleNoteKey(a,phrase){return JSON.stringify([a.blockId,a.language,a.start,a.end,phrase])}

function stageResults(currentNotes,aiInbox,results){const notes={...currentNotes},copied=new Set(),applied=new Set();for(const result of results){if(!validResult(result))continue;const bilingual=hasBilingual(result);const item=aiInbox.find(x=>x.id===result.id);if(!item||applied.has(item.id))continue;
 if(validFocus(item.focus)&&(!bilingual||(item.focus==='translation'&&(typeof result.vi.context!=='string'||!result.vi.context.trim()))))continue;
 if(item.regenerate){
  const previous=notes[item.book]?.[item.noteKey];
  if(!previous||previous.phrase!==item.phrase||!bilingual||
   ![result.en.meaning,result.vi.meaning].every(x=>typeof x==='string'&&x.trim()))continue
 }
 if(!copied.has(item.book)){notes[item.book]={...notes[item.book]};copied.add(item.book)}const all=notes[item.book];const key=resolveNoteKey(item,all);const prev=all[key];if(item.regenerate&&validFocus(item.focus)){all[key]={...saveFocusedResult(prev,item.focus,result),updatedAt:new Date().toISOString()};applied.add(item.id);continue}all[key]={...prev,phrase:item.phrase,context:item.regenerate?prev.context:item.context,...(isArticleBook(item.book)?{anchor:item.anchor,articleTitle:item.articleTitle}:{page:item.page}),rects:prev?.rects||[],meaning:bilingual?result.en.meaning.trim():result.meaning.trim(),...(bilingual?{en:result.en,vi:result.vi,ipa:typeof result.ipa==='string'?result.ipa:(item.regenerate?prev.ipa||'':''),legacyLanguage:null,personalNote:prev?.personalNote||(!prev?.legacyLanguage&&!hasBilingual(prev)?prev?.meaning||'':'')} :{legacyLanguage:'vi'}),pending:false,createdAt:prev?.createdAt||item.createdAt||prev?.updatedAt||new Date().toISOString(),updatedAt:new Date().toISOString()};if(bilingual&&validFocus(item.focus))all[key]=saveFocusedResult(all[key],item.focus,result);applied.add(item.id)}return {notes,inbox:aiInbox.filter(x=>!applied.has(x.id)),count:applied.size}}

function writeStorageBatch(storage,writes){
 const previous=writes.map(([k])=>[k,storage.getItem(k)]);
 try{for(const [k,v] of writes)storage.setItem(k,v)}
 catch(error){const rollbackErrors=[];for(const [k,v] of previous){try{if(v===null)storage.removeItem(k);else storage.setItem(k,v)}catch(e){rollbackErrors.push(e)}}if(rollbackErrors.length)throw new Error('Storage write and rollback failed; stop editing and export a backup.',{cause:error});throw error}
}

export { resolveNoteKey, normalizeWord, hasBilingual, validResult, decodeResultFile, emptyCloud, plain, safeKey, canonical, equalCloud, idKey, uid, validateCloud, mergeCloudRecords, encodeCloud, decodeCloud, isArticleBook, articleBook, validArticleNoteAnchor, articleNoteKey, stageResults, writeStorageBatch };
