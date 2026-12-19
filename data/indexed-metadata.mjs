import { canonical, equalCloud, normalizeWord, idKey } from './core.mjs?v=1';
import { METADATA_KEYS as K } from './repository.mjs?v=2';
import { readBackupRaw, inspectBackupRaw } from './backup.mjs?v=1';

// Separate from the existing PDF and article cache databases.
// A verified migration checkpoint is NOT the active application store.
export const METADATA_DB='reading-space-metadata-v1';
export const METADATA_VERSION=1;
export const STORES=Object.freeze(['documents','annotations','aiRequests','readingProgress','syncRecords','syncConflicts','metadata']);
export function projectMetadata(raw){
 const report=inspectBackupRaw(raw);
 if(report.blockers.length)throw Error('Resolve integrity blockers before migration');
 const parse=(key,fallback)=>raw[key]==null?fallback:JSON.parse(raw[key]);
 const notes=parse(K.notes,{}),inbox=parse(K.inbox,[]),history=parse(K.history,{}),cloud=parse(K.cloud,{version:1,records:{},conflicts:{}}),articlePositions=parse('reader-article-positions-v1',{});
 const stores=Object.fromEntries(STORES.map(s=>[s,[]]));
 for(const [book,value] of Object.entries(history))stores.documents.push({key:book,value});
 for(const [book,items] of Object.entries(notes))for(const [key,value] of Object.entries(items))stores.annotations.push({key:idKey(book,key),book,noteKey:key,expression:normalizeWord(value.phrase),value});
 // Legacy missing IDs are intentionally not assigned during migration.
 inbox.forEach((value,ordinal)=>stores.aiRequests.push({key:idKey('inbox-ordinal',String(ordinal)),ordinal,...(value.id?{requestId:value.id}:{}),book:value.book,value}));
 for(const [key,value] of Object.entries(raw))if(key.startsWith('pdf-position-'))stores.readingProgress.push({key:idKey('pdf',key.slice(13)),source:'pdf',value});
 for(const [id,value] of Object.entries(articlePositions))stores.readingProgress.push({key:idKey('article',id),source:'article',value});
 for(const [key,value] of Object.entries(cloud.records))stores.syncRecords.push({key,kind:JSON.parse(key)[0],deleted:value.value===null,value});
 for(const [key,value] of Object.entries(cloud.conflicts))stores.syncConflicts.push({key,value});
 // Preserve the exact old serialized values, including empty groups, order and unknown compatible fields.
 stores.metadata.push({key:'legacyRaw',value:raw});
 return {stores,report}
}
function sorted(rows){return [...rows].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)}
function assertRows(expected,actual,name){if(!equalCloud(sorted(expected),sorted(actual)))throw Error('IndexedDB verification mismatch: '+name)}
export function verifyProjection(raw,stores){
 const expected=projectMetadata(raw).stores;
 for(const name of STORES)assertRows(expected[name],name==='metadata'?stores[name].filter(r=>r.key!=='checkpoint'):stores[name],name);
 return true
}
export function openMetadataDB(factory=globalThis.indexedDB,name=METADATA_DB){
 if(!factory)return Promise.reject(Error('IndexedDB unavailable'));
 return new Promise((resolve,reject)=>{
  const request=factory.open(name,METADATA_VERSION);let abandoned=false;
  request.onupgradeneeded=()=>{
   if(abandoned){request.transaction.abort();return}
   const db=request.result;
   for(const store of STORES){const s=db.createObjectStore(store,{keyPath:'key'});
    if(store==='annotations'){s.createIndex('byBook','book');s.createIndex('byExpression','expression')}
    if(store==='aiRequests'){s.createIndex('byRequestId','requestId',{unique:true});s.createIndex('byBook','book')}
    if(store==='readingProgress')s.createIndex('bySource','source');
    if(store==='syncRecords')s.createIndex('byKind','kind');
   }
  };
  request.onblocked=()=>{abandoned=true;reject(Error('Database upgrade blocked. Close other reader tabs and retry.'))};
  request.onerror=()=>reject(request.error||Error('Cannot open metadata database'));
  request.onsuccess=()=>{const db=request.result;if(abandoned){db.close();return}db.onversionchange=()=>db.close();resolve(db)}
 })
}
function readStores(db){
 return new Promise((resolve,reject)=>{
  let tx;try{tx=db.transaction(STORES,'readonly')}catch(e){reject(e);return}
  const result={};for(const name of STORES){const req=tx.objectStore(name).getAll();req.onsuccess=()=>{result[name]=req.result}}
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error||Error('Metadata read aborted'));tx.onerror=()=>{};
 })
}
function writeCheckpoint(db,projection,checkpoint){
 return new Promise((resolve,reject)=>{
  let tx;try{tx=db.transaction(STORES,'readwrite')}catch(e){reject(e);return}
  let failure=null;const results={};const expected={...projection.stores,metadata:[...projection.stores.metadata,{key:'checkpoint',value:checkpoint}]};
  tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure||tx.error||Error('Migration transaction aborted'));tx.onerror=()=>{};
  try{
   for(const name of STORES){const store=tx.objectStore(name);store.clear();for(const row of expected[name])store.put(row);const req=store.getAll();
    req.onsuccess=()=>{try{results[name]=req.result;assertRows(expected[name],req.result,name)}catch(e){failure=e;tx.abort()}}
   }
  }catch(e){failure=e;tx.abort()}
 })
}
export async function readMigrationCheckpoint(factory=globalThis.indexedDB,name=METADATA_DB){
 const db=await openMetadataDB(factory,name);
 try{const stores=await readStores(db),marker=stores.metadata.find(x=>x.key==='checkpoint'),raw=stores.metadata.find(x=>x.key==='legacyRaw')?.value;
  if(!marker&&!raw){if(STORES.some(n=>stores[n].length))throw Error('Incomplete migration checkpoint');return null}
  if(!marker||!raw||marker.value?.schema_version!==1||marker.value?.state!=='staged')throw Error('Invalid migration checkpoint');
  verifyProjection(raw,stores);const report=inspectBackupRaw(raw);
  if(!equalCloud(marker.value.counts,report.counts))throw Error('Checkpoint counts mismatch');
  return {checkpoint:marker.value,raw,report}
 }finally{db.close()}
}
export async function stageMetadataMigration(storage,factory=globalThis.indexedDB,name=METADATA_DB,now=new Date().toISOString()){
 const raw=readBackupRaw(storage),projection=projectMetadata(raw);
 const checkpoint={schema_version:1,state:'staged',created_at:now,counts:projection.report.counts};
 const db=await openMetadataDB(factory,name);
 try{
  if(!equalCloud(readBackupRaw(storage),raw))throw Error('Source changed before migration. Retry.');
  await writeCheckpoint(db,projection,checkpoint);
 }finally{db.close()}
 const saved=await readMigrationCheckpoint(factory,name);
 if(!saved||!equalCloud(saved.raw,raw))throw Error('Migration checkpoint changed before readback. Retry.');
 return {...saved,sourceUnchanged:equalCloud(readBackupRaw(storage),raw)}
}
