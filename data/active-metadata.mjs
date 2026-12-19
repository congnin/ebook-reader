import { equalCloud, safeKey, uid, emptyCloud, writeStorageBatch } from './core.mjs?v=1';
import { METADATA_KEYS as K } from './repository.mjs?v=2';
import { readBackupRaw, inspectBackupRaw, allowedBackupKey } from './backup.mjs?v=1';
import { STORES, projectMetadata, verifyProjection, openMetadataDB } from './indexed-metadata.mjs?v=1';

export const ACTIVE_DB='reading-space-active-metadata-v1';
export const MODE_KEY='reader-metadata-mode-v1';
const clone=x=>JSON.parse(JSON.stringify(x));
const parse=(raw,key,fallback)=>raw[key]==null?fallback:JSON.parse(raw[key]);
export function decodeMetadata(raw){return {notes:parse(raw,K.notes,{}),inbox:parse(raw,K.inbox,[]),history:parse(raw,K.history,{}),cloud:parse(raw,K.cloud,emptyCloud())}}
export function patchMetadataRaw(raw,fields={},positions=[],extra={}){
 const next={...raw};
 for(const [name,value] of Object.entries(fields)){if(!Object.hasOwn(K,name))throw Error('Unknown metadata field');next[K[name]]=JSON.stringify(value)}
 for(const [id,page] of positions){if(!safeKey(id)||!Number.isSafeInteger(page)||page<1)throw Error('Invalid PDF position');next['pdf-position-'+id]=String(page)}
 for(const [key,value] of Object.entries(extra)){if(!allowedBackupKey(key)||Object.values(K).includes(key)||(value!==null&&typeof value!=='string'))throw Error('Invalid extra metadata key');if(key.startsWith('pdf-position-')&&value===null)delete next[key];else next[key]=value}
 projectMetadata(next);return next
}
function readAll(db){
 return new Promise((resolve,reject)=>{let tx;try{tx=db.transaction(STORES,'readonly')}catch(e){reject(e);return}
  const rows={};for(const name of STORES){const req=tx.objectStore(name).getAll();req.onsuccess=()=>{rows[name]=req.result}}
  tx.oncomplete=()=>resolve(rows);tx.onabort=()=>reject(tx.error||Error('Metadata read aborted'));tx.onerror=()=>{};
 })
}
function stateOf(rows){
 const raw=rows.metadata.find(x=>x.key==='legacyRaw')?.value,marker=rows.metadata.find(x=>x.key==='checkpoint')?.value;
 if(!marker&&!raw){if(STORES.some(n=>rows[n].length))throw Error('Incomplete active metadata database');return null}
 if(!raw||!marker||marker.schema_version!==1||!['active','rollback-pending','retired'].includes(marker.state)||!safeKey(marker.revision)||!marker.legacySource)throw Error('Invalid active metadata checkpoint');
 verifyProjection(raw,rows);inspectBackupRaw(marker.legacySource);
 if(!equalCloud(marker.counts,inspectBackupRaw(raw).counts))throw Error('Active metadata counts mismatch');
 return {raw,marker}
}
function rowsFor(raw,marker){const p=projectMetadata(raw);return {...p.stores,metadata:[...p.stores.metadata,{key:'checkpoint',value:marker}]}}
function sameRows(a,b){const sort=x=>[...x].sort((i,j)=>i.key<j.key?-1:i.key>j.key?1:0);return equalCloud(sort(a),sort(b))}
function nextMarker(raw,legacySource,state='active'){return {schema_version:1,state,revision:uid(),created_at:new Date().toISOString(),legacySource:clone(legacySource),counts:inspectBackupRaw(raw).counts}}
// Compare-and-swap is checked INSIDE the readwrite transaction, so another tab cannot overwrite a newer generation.
// Only changed records are put/deleted; all stores are verified before the transaction commits.
function writeState(db,previous,next,preflight=()=>{}){
 const expected=rowsFor(next.raw,next.marker),prior=previous?rowsFor(previous.raw,previous.marker):Object.fromEntries(STORES.map(n=>[n,[]]));
 return new Promise((resolve,reject)=>{
  let tx;try{tx=db.transaction(STORES,'readwrite')}catch(e){reject(e);return}
  let failure=null;const fail=e=>{failure=e;try{tx.abort()}catch{}};
  tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure||tx.error||Error('Metadata transaction aborted'));tx.onerror=()=>{};
  const marker=tx.objectStore('metadata').get('checkpoint');
  marker.onsuccess=()=>{try{
   if(!equalCloud(marker.result?.value,previous?.marker))throw Error('Metadata changed in another tab. Reload before editing.');
   preflight();
   for(const name of STORES){const store=tx.objectStore(name),old=new Map(prior[name].map(x=>[x.key,x])),rows=new Map(expected[name].map(x=>[x.key,x]));
    for(const key of old.keys())if(!rows.has(key))store.delete(key);
    for(const [key,row] of rows)if(!equalCloud(old.get(key),row))store.put(row);
    const req=store.getAll();req.onsuccess=()=>{try{if(!sameRows(expected[name],req.result))throw Error('Metadata transaction verification failed: '+name)}catch(e){fail(e)}}
   }
  }catch(e){fail(e)}}
 })
}
// Replace only allowlisted legacy keys, including removing position keys that no longer exist.
// The pending marker in IndexedDB survives an interrupted rollback; never delete the active database.
function replaceLegacy(storage,raw){
 const current=readBackupRaw(storage),keys=new Set([...Object.keys(current),...Object.keys(raw)]);
 const writes=[...keys].map(k=>[k,raw[k]??null]).filter(([k,v])=>storage.getItem(k)!==v);
 const adapter={getItem:k=>storage.getItem(k),removeItem:k=>{storage.removeItem(k);if(storage.getItem(k)!==null)throw Error('Legacy rollback readback failed')},setItem:(k,v)=>{if(v===null)storage.removeItem(k);else storage.setItem(k,v);if(storage.getItem(k)!==v)throw Error('Legacy write verification failed')}};
 writeStorageBatch(adapter,writes);
 if(!equalCloud(readBackupRaw(storage),raw))throw Error('Legacy snapshot verification failed')
}
export class ActiveMetadataRepository {
 constructor(storage,factory=globalThis.indexedDB,name=ACTIVE_DB){this.storage=storage;this.factory=factory;this.name=name;this.state=null;this.raw=null;this.mode='uninitialized';this.failed=false}
 async readState(){const db=await openMetadataDB(this.factory,this.name);try{const rows=await readAll(db),raw=rows.metadata.find(x=>x.key==='legacyRaw')?.value;if(raw&&typeof raw==='object'&&Object.entries(raw).every(([k,v])=>allowedBackupKey(k)&&(v===null||typeof v==='string')))this.recoveryRaw=clone(raw);return stateOf(rows)}finally{db.close()}}
 async write(previous,next,preflight){const db=await openMetadataDB(this.factory,this.name);try{await writeState(db,previous,next,preflight)}finally{db.close()}}
 async load(){
  if(this.mode!=='uninitialized')throw Error('Metadata already loaded');
  let saved=await this.readState();this.state=saved;
  const mode=this.storage.getItem(MODE_KEY);
  if(saved?.marker.state==='rollback-pending'){await this.finishRollback(saved);saved=this.state}
  if(saved?.marker.state==='active'){
   this.raw=clone(saved.raw);this.mode='indexeddb';
   if(!equalCloud(readBackupRaw(this.storage),saved.marker.legacySource))throw Error('Legacy metadata changed after migration. Export both copies before reconciling.');
   this.storage.setItem(MODE_KEY,'indexeddb');return decodeMetadata(this.raw)
  }
  if(!saved&&mode==='indexeddb')throw Error('Active IndexedDB metadata is missing; do not silently restore the old snapshot.');
  if(saved?.marker.state==='retired'||mode==='legacy'){
   this.mode='legacy';this.raw=readBackupRaw(this.storage);projectMetadata(this.raw);this.storage.setItem(MODE_KEY,'legacy');return decodeMetadata(this.raw)
  }
  // First launch: verified copy from the current legacy store; no legacy data is removed.
  const raw=readBackupRaw(this.storage);projectMetadata(raw);
  const next={raw,marker:nextMarker(raw,raw)};
  await this.write(null,next,()=>{if(!equalCloud(readBackupRaw(this.storage),raw))throw Error('Legacy source changed during migration. Reload.')});
  this.state=next;this.raw=clone(raw);this.mode='indexeddb';
  this.storage.setItem(MODE_KEY,'indexeddb');
  await this.assertCurrent();return decodeMetadata(this.raw)
 }
 snapshot(){if(!this.raw)throw Error('Metadata unavailable');return clone(this.raw)}
 recoverySnapshot(){return this.recoveryRaw?clone(this.recoveryRaw):this.raw?clone(this.raw):this.state?.raw?clone(this.state.raw):null}
 get(key){return this.raw?.[key]??null}
 position(id){return Number(this.get('pdf-position-'+id))||0}
 async assertCurrent(){
  if(this.failed||!this.raw)throw Error('Metadata unavailable. Reload or recover a backup.');
  const saved=await this.readState();
  if(!equalCloud(saved?.marker,this.state?.marker))throw Error('Metadata changed in another tab. Reload before editing or syncing.');
  if(this.mode==='indexeddb'&&!equalCloud(readBackupRaw(this.storage),this.state.marker.legacySource))throw Error('Legacy metadata changed after migration. Export both copies before reconciling.');
  if(this.mode==='legacy'&&!equalCloud(readBackupRaw(this.storage),this.raw))throw Error('Legacy metadata changed in another tab. Reload before editing.');
 }
 async replace(raw){
  if(this.failed||!this.raw)throw Error('Metadata unavailable. Reload first.');
  projectMetadata(raw);
  if(equalCloud(raw,this.raw)){await this.assertCurrent();return}
  if(this.mode==='legacy'){
   await this.assertCurrent();try{replaceLegacy(this.storage,raw)}catch(e){if(/rollback failed/i.test(e.message))this.failed=true;throw e}
   this.raw=clone(raw);return
  }
  const previous=this.state,next={raw:clone(raw),marker:nextMarker(raw,previous.marker.legacySource)};
  await this.write(previous,next,()=>{if(!equalCloud(readBackupRaw(this.storage),previous.marker.legacySource))throw Error('Legacy metadata changed after migration. Reload.')});
  this.state=next;this.raw=clone(raw);this.recoveryRaw=clone(raw)
 }
 async commit(fields={},positions=[],extra={}){await this.replace(patchMetadataRaw(this.raw,fields,positions,extra))}
 async restoreEmpty(raw,expected){
  await this.assertCurrent();
  if(!equalCloud(this.raw,expected))throw Error('Local metadata changed since preview');
  if(!inspectBackupRaw(this.raw).empty)throw Error('Restore requires an empty metadata store');
  if(inspectBackupRaw(raw).empty)throw Error('Backup has no learning metadata');
  this.storage.setItem('reader-cloud-auto-v1','0');
  await this.replace(raw)
 }
 async activate(){
  if(this.mode!=='legacy')throw Error('Already using IndexedDB');
  await this.assertCurrent();
  const raw=this.snapshot(),next={raw,marker:nextMarker(raw,raw)};
  await this.write(this.state,next,()=>{if(!equalCloud(readBackupRaw(this.storage),raw))throw Error('Legacy source changed during migration')});
  this.state=next;this.raw=clone(raw);this.mode='indexeddb';this.storage.setItem(MODE_KEY,'indexeddb')
 }
 async rollback(){
  if(this.mode!=='indexeddb')throw Error('Already using legacy storage');
  await this.assertCurrent();
  const next={raw:this.snapshot(),marker:nextMarker(this.raw,this.state.marker.legacySource,'rollback-pending')};
  await this.write(this.state,next,()=>{if(!equalCloud(readBackupRaw(this.storage),this.state.marker.legacySource))throw Error('Legacy source changed; rollback refused')});
  this.state=next;
  try{await this.finishRollback(next)}catch(e){this.failed=true;throw e}
 }
 async finishRollback(pending){
  this.storage.setItem('reader-cloud-auto-v1','0');
  const current=readBackupRaw(this.storage);
  if(!equalCloud(current,pending.marker.legacySource)&&!equalCloud(current,pending.raw))throw Error('Interrupted rollback or changed legacy data; export both copies before recovery.');
  replaceLegacy(this.storage,pending.raw);
  const retired={raw:pending.raw,marker:nextMarker(pending.raw,pending.raw,'retired')};
  await this.write(pending,retired,()=>{if(!equalCloud(readBackupRaw(this.storage),pending.raw))throw Error('Legacy data changed during rollback')});
  this.state=retired;this.raw=clone(retired.raw);this.mode='legacy';this.storage.setItem(MODE_KEY,'legacy')
 }
}
