import { projectMetadata, verifyProjection, openMetadataDB, stageMetadataMigration, readMigrationCheckpoint } from './indexed-metadata.mjs';
import { readBackupRaw } from './backup.mjs';
import { idKey, equalCloud } from './core.mjs';
function assert(ok,message){if(!ok)throw Error(message)}
function rejects(fn,pattern){try{fn()}catch(e){assert(pattern.test(e.message),e.message);return}throw Error('Expected rejection')}
function memory(seed){const map=new Map(Object.entries(seed));return {get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}}
function fixture(){
 const book='sample.pdf-100',note={phrase:'Bright',page:1,rects:[],meaning:'light'},article='article:sample',anchor={blockId:'p1',language:'en',start:0,end:4},key=JSON.stringify(['p1','en',0,4,'word']),an={phrase:'word',anchor,articleTitle:'Sample',rects:[],pending:true};
 const req={id:'original-id',book:article,noteKey:key,phrase:'word',anchor,articleTitle:'Sample',issueNumber:12};
 const rec=value=>({rev:'r1',at:0,ancestors:[],value});
 return memory({'pdf-notes-v1':JSON.stringify({[book]:{'1:Bright':note},[article]:{[key]:an}}),'reading-ai-inbox-v1':JSON.stringify([req,{book,phrase:'legacy',page:2}]),'pdf-reading-history-v1':JSON.stringify({[book]:{name:'Sample',page:3,total:10,progressAt:100}}),['pdf-position-'+book]:'3','reader-article-positions-v1':JSON.stringify({sample:{blockId:'p1',offset:.1,ratio:.2,at:100}}),'reader-cloud-replica-v1':JSON.stringify({version:1,records:{[idKey('note',book,'2:deleted')]:rec(null)},conflicts:{}}),'reading-github-token-local-v1':'do-not-copy'})
}
export function runProjectionTests(){
 const storage=fixture(),raw=readBackupRaw(storage),p=projectMetadata(raw);
 assert(p.stores.annotations.length===2&&p.stores.aiRequests.length===2,'entity counts');
 assert(p.stores.annotations.some(x=>x.expression==='bright'),'normalized index');
 assert(p.stores.aiRequests[0].requestId==='original-id'&&p.stores.aiRequests[0].value.issueNumber===12,'original request identity');
 assert(!Object.hasOwn(p.stores.aiRequests[1].value,'id'),'legacy IDs unchanged');
 assert(p.stores.syncRecords[0].deleted,'tombstone retained');
 assert(p.stores.readingProgress.some(x=>x.key===idKey('pdf','sample.pdf-100')),'PDF position retained');
 assert(!JSON.stringify(p.stores).includes('do-not-copy'),'token excluded');
 assert(verifyProjection(raw,p.stores),'exact verification');
 const altered={...p.stores,annotations:p.stores.annotations.slice(1)};
 rejects(()=>verifyProjection(raw,altered),/verification mismatch/);
 assert(equalCloud(raw,readBackupRaw(storage)),'read-only projection');
 return 'Projection tests passed'
}
export async function runIndexedDBTests(factory=globalThis.indexedDB){
 runProjectionTests();if(!factory)throw Error('IndexedDB required for transaction tests');
 // Always use an isolated synthetic database, never live application metadata.
 const name='reading-space-test-'+Date.now()+'-'+Math.random().toString(36).slice(2),storage=fixture(),original=readBackupRaw(storage);
 try{
  assert(await readMigrationCheckpoint(factory,name)===null,'new DB empty');
  const result=await stageMetadataMigration(storage,factory,name);
  assert(result.sourceUnchanged&&equalCloud(result.raw,original),'first migration exact readback');
  assert(equalCloud((await readMigrationCheckpoint(factory,name)).raw,original),'reopen retained checkpoint');
  const db=await openMetadataDB(factory,name);
  try{
   await new Promise((resolve,reject)=>{const tx=db.transaction(['annotations'],'readwrite');tx.onabort=()=>resolve();tx.oncomplete=()=>reject(Error('Expected abort'));tx.objectStore('annotations').clear();tx.abort()});
  }finally{db.close()}
  assert(equalCloud((await readMigrationCheckpoint(factory,name)).raw,original),'aborted transaction retained previous copy');
  storage.setItem('pdf-position-sample.pdf-100','4');
  const updated=await stageMetadataMigration(storage,factory,name);
  assert(updated.sourceUnchanged&&updated.raw['pdf-position-sample.pdf-100']==='4','refresh checkpoint');
  assert(storage.getItem('reading-github-token-local-v1')==='do-not-copy','source untouched');
  return 'Projection and real IndexedDB transaction tests passed'
 }finally{await new Promise((resolve,reject)=>{const r=factory.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Test cleanup blocked'))})}
}
