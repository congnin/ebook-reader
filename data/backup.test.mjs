import { readBackupRaw, inspectBackupRaw, createMetadataBackup, verifyMetadataBackup, restoreEmptyMetadata } from './backup.mjs';
import { idKey, emptyCloud, equalCloud } from './core.mjs';
import { METADATA_KEYS as K } from './repository.mjs';
function assert(ok,msg){if(!ok)throw Error(msg)}
function rejects(fn,pattern){try{fn()}catch(e){assert(pattern.test(e.message),'unexpected error: '+e.message);return}throw Error('Expected failure')}
async function rejectsAsync(fn,pattern){try{await fn()}catch(e){assert(pattern.test(e.message),'unexpected error: '+e.message);return}throw Error('Expected failure')}
function memory(seed={}){const map=new Map(Object.entries(seed));let failKey=null;return {map,get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem(k,v){if(k===failKey){failKey=null;throw Error('quota')}map.set(k,v)},removeItem:k=>map.delete(k),failOnce:k=>{failKey=k}}}
const book='example.pdf-100',key='1:bright',note={phrase:'bright',page:1,rects:[],meaning:'full of light',pending:false},article='article:sample',anchor={blockId:'p1',language:'en',start:0,end:4},ak=JSON.stringify(['p1','en',0,4,'word']);
const an={phrase:'word',anchor,articleTitle:'Example',rects:[],pending:true};
const req={id:'original-id',book:article,noteKey:ak,phrase:'word',anchor,articleTitle:'Example',issueNumber:42};
const history={[book]:{name:'Example',page:3,total:10,progressAt:100,sha256:'a'.repeat(64)}};
const record=value=>({rev:'rev1',at:100,ancestors:[],value});
const cloud={version:1,records:{[idKey('note',book,key)]:record(note),[idKey('note',article,ak)]:record(an),[idKey('inbox',req.id)]:record(req),[idKey('progress',book)]:record(history[book]),[idKey('note',book,'2:deleted')]:record(null)},conflicts:{}};
const source=memory({[K.notes]:JSON.stringify({[book]:{[key]:note},[article]:{[ak]:an}}),[K.inbox]:JSON.stringify([req]),[K.history]:JSON.stringify(history),[K.cloud]:JSON.stringify(cloud),['pdf-position-'+book]:'3','pdf-last-book':book,'reader-article-positions-v1':JSON.stringify({sample:{blockId:'p1',offset:.2,ratio:.3,at:100}}),'reader-adaptive-draft-v1':JSON.stringify({id:'article-draft1',signature:'[]',topic:'auto',issueNumber:43}),'reading-github-token-local-v1':'secret-token','reader-cloud-device-v1':'private-device','unrelated-key':'do not copy'});
const before=JSON.stringify([...source.map]);
const raw=readBackupRaw(source),report=inspectBackupRaw(raw);
assert(report.counts.notes===2&&report.counts.inbox===1&&report.counts.tombstones===1&&report.counts.articlePositions===1&&!report.blockers.length,'integrity counts');
assert(!JSON.stringify(raw).includes('secret-token')&&!JSON.stringify(raw).includes('private-device')&&!Object.hasOwn(raw,'unrelated-key'),'credential/other-key exclusion');
assert(JSON.stringify([...source.map])===before,'export inspection read-only');
const {backup}=await createMetadataBackup(raw,'2026-12-19T00:00:00Z');
assert((await verifyMetadataBackup(backup)).counts.notes===2,'checksum roundtrip');
await rejectsAsync(()=>verifyMetadataBackup({...backup,raw:{...raw,[K.notes]:'{}'}}),/checksum/);
rejects(()=>inspectBackupRaw({...raw,'reading-github-token-local-v1':'secret'}),/Unexpected/);
rejects(()=>inspectBackupRaw({...raw,[K.inbox]:JSON.stringify([req,req])}),/Duplicate/);
rejects(()=>inspectBackupRaw({...raw,[K.notes]:'{broken'}),/Invalid JSON/);
const conflicting={...cloud,records:{...cloud.records,[idKey('note',book,key)]:record(null)}};
const tombstoneRaw={...raw,[K.cloud]:JSON.stringify(conflicting)};
assert(inspectBackupRaw(tombstoneRaw).blockers.some(x=>x.code==='TOMBSTONE_CONFLICT'),'local/tombstone conflict blocks');
const target=memory({'reading-github-token-local-v1':'keep-this','reader-cloud-auto-v1':'1'}),expected=readBackupRaw(target);
rejects(()=>restoreEmptyMetadata(target,tombstoneRaw,expected),/blockers/);
target.failOnce(K.inbox);
rejects(()=>restoreEmptyMetadata(target,raw,expected),/quota/);
assert(equalCloud(readBackupRaw(target),expected)&&target.getItem('reader-cloud-auto-v1')==='1','quota rollback');
restoreEmptyMetadata(target,raw,expected);
assert(equalCloud(readBackupRaw(target),raw)&&target.getItem('reading-github-token-local-v1')==='keep-this'&&target.getItem('reader-cloud-auto-v1')==='0','exact raw restore, keep credential, pause auto sync');
rejects(()=>restoreEmptyMetadata(target,raw,readBackupRaw(target)),/empty metadata/);
const stale=memory(),preview=readBackupRaw(stale);stale.setItem('pdf-position-other','1');
rejects(()=>restoreEmptyMetadata(stale,raw,preview),/changed after preview/);
const deleted=memory({[K.cloud]:JSON.stringify({version:1,records:{[idKey('note',book,key)]:record(null)},conflicts:{}})});
rejects(()=>restoreEmptyMetadata(deleted,raw,readBackupRaw(deleted)),/empty metadata/);
console.log('Backup regression tests passed');
